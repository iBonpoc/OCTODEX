/**
 * The photo of the house under the drawing on the client's page /p/ (#5555 PR 4, docs/specs/46-doc-photos.md §5.2). Pure: no Deno, no network — the Deno entry
 * (index.ts) passes the real clients; vitest passes fakes (apps/mobile/test/portalPhotoFn.test.ts).
 *
 * POST {token, page} from the client's browser (no sign-in, verify_jwt = false) → the bytes of a JPEG.
 * - The /p/ token is the only key; `page` says which page of the document it has. The file is found IN THE DATABASE (public.portal_photo_open) — no id, no path from
 *   the request; a request with anything else in it is refused.
 * - The picture itself, not a signed address: an address would name the company and the file, work for anyone it is passed to, and outlive a revoked link. A POST, so
 *   the token is in no address either (logs, history); nobody keeps the answer (no-store).
 * - «No photo» is one answer (404) whatever the reason — unknown, revoked, past its day, no photo, removed: a stranger learns nothing. The page then draws on white.
 * - `x-file` — the id the document names: the page lays the picture only under the drawing it was cut for (another version may have been sent meanwhile).
 * - CORS for our site only (never «*») is a browser courtesy, not protection. The token, the path and the file never appear in a log.
 */
export type Opened = { path: string; file: string } | { wait: number };
export interface PhotoDeps {
  /** public.portal_photo_open(token, page) as service_role; throws when the database fails */
  open: (token: string, page: string) => Promise<Opened | null>;
  /** the object of the private bucket «files»; null — it is not there */
  read: (path: string) => Promise<Uint8Array | null>;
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

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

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
    const bytes = await deps.read(o.path);
    // the row says it is stored; what lies there is looked at, not believed
    if (!bytes || bytes.length > PHOTO_MAX || !isJpeg(bytes)) {
      deps.log?.(`portal-photo: ${!bytes ? "no object" : bytes.length > PHOTO_MAX ? "too big" : "not a jpeg"}`);
      return json(404, "no_photo");
    }
    return { status: 200, body: bytes, headers: { ...c, "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "x-file": o.file } };
  } catch {
    deps.log?.("portal-photo: failed");
    return json(500, "failed");
  }
}
