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
/** an address lives 15 minutes (security-check #1080: a signed address is a pass for whoever holds it — short, renewed) */
export const SIGN_SECONDS = 15 * 60;
/** an address is asked anew this long before its end */
export const RENEW_BEFORE_MS = 2 * 60_000;
/** no object / no answer: asked again after this, doubled at each miss up to MISS_RETRY_MAX_MS (1, 2, 4 min) */
export const MISS_RETRY_MS = 60_000;
export const MISS_RETRY_MAX_MS = 4 * 60_000;
/** a timer may fire a little before its time (code review #1080): what is due this close is due */
const EARLY_MS = 1000;
/** the most names in one request (a long grid goes in parts) */
export const SIGN_BATCH = 100;

/** the object of a photo in the bucket «files» — the same name uploadPhoto writes (test/photoUrl.test.ts keeps them one) */
export const photoKey = (companyId: string, fileId: string) => `${companyId}/${fileId}.jpg`;

type Signed = { path: string | null; signedUrl: string | null; error: string | null };
export type SignFn = (paths: string[], seconds: number) => Promise<Signed[]>;
/** a miss: how many in a row, when to ask again, and whether the row already said «the file is in the cloud» when asked */
type Entry = { url: string; renewAt: number; endsAt: number } | { miss: number; retryAt: number; sure?: boolean };

/** The addresses of one person (pure but for the clock and the sign function given). */
export class SignedPhotos {
  private entries = new Map<string, Entry>();
  private asked = new Set<string>();
  private waiting = new Set<string>();
  /** the keys asked while the row said «the file is in the cloud» (a miss then is not «not sent yet») */
  private sureNow = new Set<string>();
  private flushing = false;
  private listeners = new Set<() => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  /** grows with clear(): an answer to a request made before it is dropped */
  private gen = 0;

  constructor(
    private sign: SignFn,
    private now: () => number = Date.now,
    private later: (f: () => void, ms: number) => ReturnType<typeof setTimeout> = (f, ms) => setTimeout(f, ms), // never the bare setTimeout: called as a method, the browser throws «Illegal invocation»
  ) {}

  /**
   * the address to load now, or undefined (asks for it when there is none or it is near its end). `sure` — the row says the
   * file is in the cloud (#1080): a miss recorded before that (the file was on its way) is asked again at once, not in minutes
   */
  url(key: string, sure = false): string | undefined {
    const e = this.entries.get(key);
    const t = this.now();
    if (e && "url" in e) {
      if (t >= e.renewAt) this.want(key);
      return t < e.endsAt ? e.url : undefined;
    }
    if (!e || t >= e.retryAt || (sure && !e.sure)) this.want(key, sure);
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
    this.asked.clear();
    this.sureNow.clear();
    this.gen++;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  private want(key: string, sure = false): void {
    if (sure) this.sureNow.add(key);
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
    const gen = this.gen;
    // «in the cloud» as the row said WHEN asked (code review: a «yes» that came while the request was on its way is not this answer's)
    const sureAsked = new Set(keys.filter((k) => this.sureNow.has(k)));
    for (const k of sureAsked) this.sureNow.delete(k);
    const at = this.now();
    let got: Signed[] = [];
    try {
      got = await this.sign(keys, SIGN_SECONDS);
    } catch {
      got = []; // no network / no answer: every one is a miss, asked again in a minute
    }
    if (gen !== this.gen) return; // forgotten meanwhile (sign-out): nothing of it is kept
    const byPath = new Map(got.filter((g) => g.path).map((g) => [g.path as string, g]));
    let wait = 0;
    for (const k of keys) {
      this.asked.delete(k);
      const g = byPath.get(k);
      const old = this.entries.get(k);
      if (g?.signedUrl && !g.error) {
        this.entries.set(k, { url: g.signedUrl, renewAt: at + SIGN_SECONDS * 1000 - RENEW_BEFORE_MS, endsAt: at + SIGN_SECONDS * 1000 });
        // an open screen that does not move is woken at the renewal (code review #1080), not left to the end of the address
        wait = wait ? Math.min(wait, SIGN_SECONDS * 1000 - RENEW_BEFORE_MS) : SIGN_SECONDS * 1000 - RENEW_BEFORE_MS;
      } else if (old && "url" in old && this.now() < old.endsAt) {
        // a renewal that failed keeps the address while it lives; asked again in a minute
        this.entries.set(k, { ...old, renewAt: this.now() + MISS_RETRY_MS });
        wait = wait ? Math.min(wait, MISS_RETRY_MS) : MISS_RETRY_MS;
      } else {
        // a photo not sent yet, or one this person may not read: asked again later and later (1, 2, 4 min)
        const miss = old && "miss" in old ? old.miss + 1 : 1;
        const ms = Math.min(MISS_RETRY_MS * 2 ** (miss - 1), MISS_RETRY_MAX_MS);
        this.entries.set(k, { miss, retryAt: this.now() + ms, ...(sureAsked.has(k) ? { sure: true } : {}) });
        wait = wait ? Math.min(wait, ms) : ms;
      }
    }
    this.tell();
    if (wait) {
      const t = this.later(() => {
        this.timers.delete(t);
        this.due();
        this.tell();
      }, wait);
      this.timers.add(t);
    }
  }

  /** what is due now (or within EARLY_MS) is asked at the next read — a timer that fired early does not leave a tile empty */
  private due(): void {
    const soon = this.now() + EARLY_MS;
    for (const [k, e] of this.entries) {
      if ("miss" in e && e.retryAt <= soon) this.entries.set(k, { ...e, retryAt: 0 });
      else if ("url" in e && e.renewAt <= soon) this.entries.set(k, { ...e, renewAt: 0 });
    }
  }

  private tell(): void {
    for (const f of this.listeners) f();
  }
}

/** what a photo needs to be shown: its id, the live address of its copy on this phone (liveUri), whether the cloud refused it,
 *  whether the cloud has its file (Photo.inCloud; none — not known) */
export type ShownPhoto = { id: string; uri?: string; upload?: { failed: string }; inCloud?: boolean };

/** the photo's own copy, else the cloud's taken file (nothing for a refused or preparing one, nor one whose file has not come:
 *  no object — #1080, not asked every few minutes) */
export function needsCloud(p: ShownPhoto): boolean {
  return !p.uri && !p.upload && p.inCloud !== false;
}

/**
 * The addresses of the person signed in, in the company open (one set: every screen shares the requests). Another person
 * or another company — the old addresses are forgotten; sign-out forgets them too (forgetSignedPhotos, cloud/auth.tsx).
 */
let shared: { who: string; photos: SignedPhotos } | null = null;
export function signedPhotosOf(userId: string, companyId: string, sign: SignFn): SignedPhotos {
  const who = `${userId}|${companyId}`;
  if (shared?.who !== who) {
    shared?.photos.clear();
    shared = { who, photos: new SignedPhotos(sign) };
  }
  return shared.photos;
}

/** sign-out: no address of this person stays in memory */
export function forgetSignedPhotos(): void {
  shared?.photos.clear();
  shared = null;
}
