/**
 * #1080 (docs/specs/86) — the pure part of cloud/photoUrl.ts (no React, no Supabase: unit-tested): a photo another device took is shown from the cloud. The files row of a photo reaches every phone
 * that may see it, but its picture lives in the private bucket «files»: the screen loads it by a signed address, made for
 * the person on this phone (Storage checks files_bucket_read → app.can_read_file_object — a tech gets only his own and his
 * visit's photos). A photo still on this phone is shown from its own copy (features/photoUri.liveUri) — never signed.
 *
 * - The object's name is `${companyId}/${fileId}.jpg` — the name uploadPhoto (cloud/ops.ts) writes; the row's storage_key
 *   is not needed (and is not read: the policy finds the row by the id in the NAME, never by storage_key).
 * - Addresses asked in one tick go in one `createSignedUrls` (a grid of 30 photos — one request, not 30).
 * - An address lives an hour; it is asked anew 5 minutes before its end (the old one keeps showing meanwhile).
 * - No object yet (the other phone has not sent it) or no answer — the picture sign; asked again in a minute.
 * Demo (no cloud company) — nothing is asked: the seed's photos are only on this phone.
 */
export const SIGN_SECONDS = 3600;
/** an address is asked anew this long before its end */
export const RENEW_BEFORE_MS = 5 * 60_000;
/** no object / no answer: asked again after this */
export const MISS_RETRY_MS = 60_000;
/** the most names in one request (a long grid goes in parts) */
export const SIGN_BATCH = 100;

/** the object of a photo in the bucket «files» — the same name uploadPhoto writes (test/photoUrl.test.ts keeps them one) */
export const photoKey = (companyId: string, fileId: string) => `${companyId}/${fileId}.jpg`;

type Signed = { path: string | null; signedUrl: string | null; error: string | null };
export type SignFn = (paths: string[], seconds: number) => Promise<Signed[]>;
type Entry = { url: string; renewAt: number; endsAt: number } | { miss: true; retryAt: number };

/** The addresses of one person (pure but for the clock and the sign function given). */
export class SignedPhotos {
  private entries = new Map<string, Entry>();
  private asked = new Set<string>();
  private waiting = new Set<string>();
  private flushing = false;
  private listeners = new Set<() => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private sign: SignFn,
    private now: () => number = Date.now,
    private later: (f: () => void, ms: number) => ReturnType<typeof setTimeout> = (f, ms) => setTimeout(f, ms), // never the bare setTimeout: called as a method, the browser throws «Illegal invocation»
  ) {}

  /** the address to load now, or undefined (asks for it when there is none or it is near its end) */
  url(key: string): string | undefined {
    const e = this.entries.get(key);
    const t = this.now();
    if (e && "url" in e) {
      if (t >= e.renewAt) this.want(key);
      return t < e.endsAt ? e.url : undefined;
    }
    if (!e || t >= e.retryAt) this.want(key);
    return undefined;
  }

  /** called when an address came or a miss ended — the screens read again */
  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  /** forget everything (another person signed in) */
  clear(): void {
    this.entries.clear();
    this.waiting.clear();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  private want(key: string): void {
    if (this.asked.has(key) || this.waiting.has(key)) return;
    this.waiting.add(key);
    if (this.flushing) return;
    this.flushing = true;
    // every address asked in this tick (a whole grid renders at once) goes in one request
    void Promise.resolve().then(() => this.flush());
  }

  private async flush(): Promise<void> {
    this.flushing = false;
    const keys = [...this.waiting];
    this.waiting.clear();
    for (let i = 0; i < keys.length; i += SIGN_BATCH) void this.ask(keys.slice(i, i + SIGN_BATCH));
  }

  private async ask(keys: string[]): Promise<void> {
    for (const k of keys) this.asked.add(k);
    const at = this.now();
    let got: Signed[] = [];
    try {
      got = await this.sign(keys, SIGN_SECONDS);
    } catch {
      got = []; // no network / no answer: every one is a miss, asked again in a minute
    }
    const byPath = new Map(got.filter((g) => g.path).map((g) => [g.path as string, g]));
    let missed = false;
    for (const k of keys) {
      this.asked.delete(k);
      const g = byPath.get(k);
      const old = this.entries.get(k);
      if (g?.signedUrl && !g.error) {
        this.entries.set(k, { url: g.signedUrl, renewAt: at + SIGN_SECONDS * 1000 - RENEW_BEFORE_MS, endsAt: at + SIGN_SECONDS * 1000 });
      } else if (old && "url" in old && this.now() < old.endsAt) {
        // a renewal that failed keeps the address while it lives; asked again in a minute
        this.entries.set(k, { ...old, renewAt: this.now() + MISS_RETRY_MS });
      } else {
        this.entries.set(k, { miss: true, retryAt: this.now() + MISS_RETRY_MS });
        missed = true;
      }
    }
    this.tell();
    if (missed) {
      const t = this.later(() => {
        this.timers.delete(t);
        this.tell();
      }, MISS_RETRY_MS);
      this.timers.add(t);
    }
  }

  private tell(): void {
    for (const f of this.listeners) f();
  }
}

/** what a photo needs to be shown: its id, the live address of its copy on this phone (liveUri), whether the cloud refused it */
export type ShownPhoto = { id: string; uri?: string; upload?: { failed: string } };

/** the photo's own copy, else the cloud's taken file (nothing for a refused or preparing one: it has no object) */
export function needsCloud(p: ShownPhoto): boolean {
  return !p.uri && !p.upload;
}
