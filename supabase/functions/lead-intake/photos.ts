/**
 * The photos of a service's request, copied to us after the request is answered (#5633, docs/specs/94-service-lead-data.md §4.3). Pure: no Deno, no
 * network of its own — index.ts passes the clients, vitest passes fakes (apps/mobile/test/leadPhotosFn.test.ts).
 *
 * The links come from outside, so the server opens only what it knows (SSRF): https, port 443, no name and password, a host of `PHOTO_HOST`, and the same
 * for each address it is sent on to (two at most, read by us, never by fetch). Nothing of ours goes with the request. What comes is counted as it
 * comes — `content-length` is not believed; the kind is told by the first bytes — neither the name nor `content-type` is. The object's name is ours.
 * The queue is the database's (public.lead_photos): one photo at a time, each try has its number, a late worker changes nothing.
 * The log says numbers, reasons and the name of a refused host; never an address and never the text of an error (it quotes the address).
 */
export interface Claimed { id: string; try: number; url: string }
export type Reason = "host" | "type" | "big" | "gone" | "http" | "timeout" | "store";
export interface PhotoDeps {
  /** public.intake_photo_claim: the next one to copy, this event's first; null — nothing waits */
  claim: (eventId: string | null) => Promise<Claimed | null>;
  /** public.intake_photo_path: where it will lie; null — this try is not the last one any more */
  path: (id: string, attempt: number, mime: string, size: number) => Promise<string | null>;
  upload: (path: string, bytes: Uint8Array, mime: string) => Promise<boolean>;
  /** public.intake_photo_stored; false — nobody needs the object; null — another try is at it, the object may be its own */
  stored: (id: string, attempt: number) => Promise<boolean | null>;
  failed: (id: string, attempt: number, reason: Reason, again: boolean) => Promise<void>;
  remove: (path: string) => Promise<void>;
  fetch: (url: string, init: { redirect: "manual"; signal: AbortSignal }) => Promise<Response>;
  timeout: (ms: number) => AbortSignal;
  now: () => number;
  log?: (msg: string) => void;
}

/** the places the photos may be taken from. A new one — only after it is known whose it is (the log names the refused ones) */
export const PHOTO_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*thumbtack\.com$/;
export const PHOTO_MAX = 10 * 1024 * 1024;
export const PHOTO_MS = 10_000;
export const HOPS = 2;
/** one call's work: what is left waits for the schedule */
export const RUN_MS = 60_000;
export const RUN_BYTES = 40 * 1024 * 1024;

/** an address we open, or null */
export function photoUrl(raw: string, base?: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw, base);
  } catch {
    return null;
  }
  return u.protocol === "https:" && u.port === "" && !u.username && !u.password && PHOTO_HOST.test(u.hostname) ? u : null;
}

/** what it is by its first bytes; null — not a photo we keep */
export function kindOf(b: Uint8Array): string | null {
  const says = (at: number, word: string) => [...word].every((ch, i) => b[at + i] === ch.charCodeAt(0));
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && says(1, "PNG\r\n\u001a\n")) return "image/png";
  if (says(0, "RIFF") && says(8, "WEBP")) return "image/webp";
  if (says(4, "ftyp") && ["heic", "heix", "heim", "heis"].some((x) => says(8, x))) return "image/heic";
  return null;
}

class Refused extends Error {
  constructor(readonly reason: Reason, readonly again: boolean) { super(reason); }
}

async function download(raw: string, d: PhotoDeps): Promise<Uint8Array> {
  const signal = d.timeout(PHOTO_MS); // for the whole way, the turns and the body too
  let url = photoUrl(raw);
  for (let hop = 0; ; hop++) {
    if (!url) throw new Refused("host", false);
    const r = await d.fetch(url.href, { redirect: "manual", signal });
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel().catch(() => {});
      const to = r.headers.get("location");
      if (!to || hop >= HOPS) throw new Refused("http", false);
      const next = photoUrl(to, url.href);
      if (!next) d.log?.(`intake: photo sent on to a host not allowed: ${hostName(to, url.href)}`);
      url = next;
      continue;
    }
    if (!r.ok || !r.body) {
      await r.body?.cancel().catch(() => {});
      throw new Refused([401, 403, 404, 410].includes(r.status) ? "gone" : "http", true);
    }
    const reader = r.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > PHOTO_MAX) {
        await reader.cancel().catch(() => {});
        throw new Refused("big", false);
      }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
}
/** the name of a host for the log, and only a name */
function hostName(raw: string, base?: string): string {
  try {
    const h = new URL(raw, base).hostname;
    return /^[a-z0-9.-]{1,80}$/.test(h) ? h : "?";
  } catch {
    return "?";
  }
}

/** copies what waits, this event's photos first, until nothing waits or the time or the bytes of one call are over. Never throws */
export async function copyPhotos(eventId: string | null, d: PhotoDeps): Promise<{ done: number; failed: number }> {
  const start = d.now();
  const sum = { done: 0, failed: 0 };
  let bytes = 0;
  const why: string[] = [];
  try {
    // a photo may take its whole time: no new one is begun that would not fit
    while (d.now() - start < RUN_MS - PHOTO_MS && bytes < RUN_BYTES - PHOTO_MAX) {
      const p = await d.claim(eventId);
      if (!p) break;
      let reason: Reason = "timeout", again = true;
      try {
        if (!photoUrl(p.url)) d.log?.(`intake: photo host not allowed: ${hostName(p.url)}`);
        const body = await download(p.url, d);
        bytes += body.length;
        reason = "store";
        const mime = kindOf(body);
        if (!mime) throw new Refused("type", false);
        const path = await d.path(p.id, p.try, mime, body.length);
        if (!path) continue; // another worker has it
        if (!(await d.upload(path, body, mime))) throw new Refused("store", true);
        const kept = await d.stored(p.id, p.try);
        if (kept) sum.done++;
        else if (kept === false) await d.remove(path);
        continue;
      } catch (e) {
        if (e instanceof Refused) ({ reason, again } = e);
      }
      sum.failed++;
      why.push(reason);
      await d.failed(p.id, p.try, reason, again);
    }
  } catch {
    d.log?.("intake: photos stopped: the database did not answer");
  }
  if (sum.done || sum.failed) d.log?.(`intake: photos copied:${sum.done} failed:${sum.failed}${why.length ? ` ${[...new Set(why)].join(",")}` : ""}`);
  return sum;
}
