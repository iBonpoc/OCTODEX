/**
 * The photo of the house under the drawing on the client's page /p/ (#5555 PR 4, docs/specs/46-doc-photos.md §5.2). Pure: no Deno, no network — the Deno entry
 * (index.ts) passes the real clients; vitest passes fakes (apps/mobile/test/portalPhotoFn.test.ts).
 *
 * POST {token, page} from the client's browser (no sign-in, verify_jwt = false) → the bytes of a JPEG.
 * - The /p/ token is the only key; `page` says which page of the document it has. The file is found IN THE DATABASE (public.portal_photo_open) — no id, no path from
 *   the request; a request with anything else in it is refused.
 * - The picture itself, not a signed address: an address would name the company and the file, work for anyone it is passed to, and outlive a revoked link. A POST, so
 *   the token is in no address either (logs, history); nobody keeps the answer (no-store).
 * - Only the picture leaves: what a camera writes beside it (EXIF with the place and the time, comments, a second picture after the end) is cut off (cleanJpeg).
 * - «No photo» is one answer (404) whatever the reason — unknown, revoked, past its day, no photo, removed: a stranger learns nothing. The page then draws on white.
 * - `x-file` — the id the document names: the page lays the picture only under the drawing it was cut for (another version may have been sent meanwhile).
 * - CORS for our site only (never «*») is a browser courtesy, not protection. The token, the path and the file never appear in a log.
 */
export type Opened = { path: string; file: string } | { wait: number };
export interface PhotoDeps {
  /** public.portal_photo_open(token, page) as service_role; throws when the database fails */
  open: (token: string, page: string) => Promise<Opened | null>;
  /** the object of the private bucket «files»; null — it is not there; "big" — more than `max`, not read to the end */
  read: (path: string, max: number) => Promise<Uint8Array | "big" | null>;
  log?: (msg: string) => void;
}
export interface Req { method: string; header: (name: string) => string | null; text: () => Promise<string> }
export interface Res { status: number; body: string | Uint8Array | null; headers: Record<string, string> }

/** the client's page stands only here (as stripe-pay; a function imports no other function's file) */
export const ALLOWED_ORIGINS: readonly string[] = ["https://gorix.expo.app"];
/** a copy is at most 1600 px on its long side — under 1 MB; more than this is not one */
export const PHOTO_MAX = 4 * 1024 * 1024;
const BODY_MAX = 1024;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

export function cors(origin: string | null): Record<string, string> | null {
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Expose-Headers": "x-file, Retry-After",
    Vary: "Origin",
  };
}

export function parseBody(raw: string): { token: string; page: string } | null {
  if (raw.length > BODY_MAX) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw || "null");
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "token" && k !== "page")) return null;
  if (typeof o.token !== "string" || !TOKEN.test(o.token)) return null;
  if (typeof o.page !== "string" || !o.page || o.page.length > 128 || o.page.includes("\u0000")) return null;
  return { token: o.token, page: o.page };
}

/** a stream to its end or to `max` bytes, whichever is first */
export async function readUpTo(s: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array | "big"> {
  const r = s.getReader(), parts: Uint8Array[] = [];
  for (let n = 0; ; ) {
    const { done, value } = await r.read();
    if (done) return join(parts);
    if ((n += value.length) > max) {
      await r.cancel().catch(() => {});
      return "big";
    }
    parts.push(value);
  }
}
function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** how the picture is turned, from an EXIF block (2–8); 1 — not turned, not said or not readable (a browser takes it so too) */
function turnOf(s: Uint8Array): number {
  const d = new DataView(s.buffer, s.byteOffset + 10, s.length - 10); // after FF E1, the length and «Exif\0\0»
  try {
    const order = d.getUint16(0), le = order === 0x4949;
    if ((!le && order !== 0x4d4d) || d.getUint16(2, le) !== 42) return 1;
    const ifd = d.getUint32(4, le), n = d.getUint16(ifd, le);
    for (let i = 0; i < n; i++) {
      const at = ifd + 2 + i * 12;
      if (d.getUint16(at, le) !== 0x0112) continue;
      const v = d.getUint16(at + 8, le);
      return d.getUint16(at + 2, le) === 3 && v >= 1 && v <= 8 ? v : 1;
    }
  } catch { /* past the end of the block */ }
  return 1;
}
/** an EXIF block that says the turn and nothing else */
const turnBlock = (v: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);

/**
 * The same picture without what a camera or an editor wrote beside it; null — not a whole JPEG. The compressed picture is not touched. By a list of what a picture needs, not of
 * what is known to be bad: the tables, the frame and the scans, JFIF without its small picture, the colour profile and Adobe's colour mark. EXIF, XMP, IPTC, comments, every
 * other block and everything after the end go. The turn is kept (a block with it alone): without it a photo of a phone would lie on its side under the drawing.
 */
export function cleanJpeg(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const says = (at: number, end: number, word: string) => at + word.length <= end && [...word].every((ch, k) => b[at + k] === ch.charCodeAt(0));
  let jfif: Uint8Array | undefined, turn = 0, frame = false, scan = false;
  const rest: Uint8Array[] = [];
  for (let i = 2; ; ) {
    if (b[i] !== 0xff) return null;
    while (b[i + 1] === 0xff) i++; // filling
    const m = b[i + 1];
    if (m === undefined) return null;
    if (m === 0xd9) { // the end
      if (!frame || !scan) return null;
      return join([b.subarray(0, 2), ...(jfif ? [jfif] : []), ...(turn > 1 ? [turnBlock(turn)] : []), ...rest, new Uint8Array([0xff, 0xd9])]);
    }
    const len = i + 4 <= b.length ? (b[i + 2]! << 8) | b[i + 3]! : 0, end = i + 2 + len;
    if (len < 2 || end > b.length) return null;
    const body = i + 4, seg = b.subarray(i, end);
    if (m === 0xe0) { if (!jfif && len === 16 && says(body, end, "JFIF\0")) jfif = seg; }
    else if (m === 0xe1) { if (!turn && says(body, end, "Exif\0\0")) turn = turnOf(seg); }
    else if (m === 0xe2) { if (says(body, end, "ICC_PROFILE\0")) rest.push(seg); }
    else if (m === 0xee) { if (says(body, end, "Adobe")) rest.push(seg); }
    else if ((m > 0xe2 && m <= 0xef) || m === 0xfe) { /* left out */ }
    else if (m === 0xda) {
      if (!frame) return null;
      scan = true;
      // the scan: up to a mark that is neither a written-out FF nor a restart
      let j = end;
      while (j < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && b[j + 1] !== 0xff && !(b[j + 1]! >= 0xd0 && b[j + 1]! <= 0xd7))) j++;
      if (j + 1 >= b.length) return null; // cut short
      rest.push(b.subarray(i, j));
      i = j;
      continue;
    }
    else if (m === 0xdb || m === 0xdd || (m >= 0xc0 && m <= 0xcf)) { // the tables and the frame
      if (m !== 0xc4 && m !== 0xc8 && m !== 0xcc && m >= 0xc0 && m <= 0xcf) frame = true;
      rest.push(seg);
    }
    else return null;
    i = end;
  }
}

export async function handlePhoto(req: Req, deps: PhotoDeps): Promise<Res> {
  const c = cors(req.header("origin"));
  const json = (status: number, error: string, more: Record<string, string> = {}): Res => ({
    status, body: JSON.stringify({ error }), headers: { ...(c ?? {}), "Content-Type": "application/json", "Cache-Control": "no-store", ...more },
  });
  if (!c) return json(403, "origin");
  if (req.method === "OPTIONS") return { status: 204, body: null, headers: { ...c } };
  if (req.method !== "POST") return json(405, "method not allowed");
  const body = parseBody(await req.text().catch(() => ""));
  if (!body) return json(400, "bad request");
  try {
    const o = await deps.open(body.token, body.page);
    if (!o) return json(404, "no_photo");
    if ("wait" in o) return json(429, "rate_limited", { "Retry-After": String(Math.min(600, Math.max(1, Math.ceil(o.wait)))) });
    const bytes = await deps.read(o.path, PHOTO_MAX);
    // the row says it is stored; what lies there is looked at, not believed
    const clean = bytes && bytes !== "big" ? cleanJpeg(bytes) : null;
    if (!clean) {
      deps.log?.(`portal-photo: ${!bytes ? "no object" : bytes === "big" ? "too big" : "not a whole jpeg"}`);
      return json(404, "no_photo");
    }
    return { status: 200, body: clean, headers: { ...c, "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "x-file": o.file } };
  } catch {
    deps.log?.("portal-photo: failed");
    return json(500, "failed");
  }
}
