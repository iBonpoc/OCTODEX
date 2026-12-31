/**
 * unit:portalPhotoFn (#5555 PR 4) — the edge function «portal-photo» with a fake database and storage: only our site; the token and the page go to the database as they
 * came, nothing else is taken from the request; whatever the reason, «no photo» is one answer; only a JPEG of a sane size leaves; nothing keeps it; no token, path or
 * file in a log or an error. What the database lets through — T831. And the page's side (src/cloud/portalPhoto.ts): only the photo cut for this very drawing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALLOWED_ORIGINS, handlePhoto, parseBody, PHOTO_MAX, type Opened, type PhotoDeps } from "../../../supabase/functions/portal-photo/handler";
import { base64, fetchPagePhoto, pagePhotos } from "../src/cloud/portalPhoto";
import type { DocAttachPage } from "../src/features/docPages";

const SITE = ALLOWED_ORIGINS[0]!, TOKEN = "tok_photo_0123456789abcdef", FILE = "0b9a2c1e-5555-4000-8000-00000000abcd", PATH = `ca000000-0000-0000-0000-000000000000/${FILE}.jpg`;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const req = (o: { method?: string; origin?: string | null; body?: unknown } = {}) => ({
  method: o.method ?? "POST", header: (n: string) => (n.toLowerCase() === "origin" ? (o.origin === undefined ? SITE : o.origin) : null),
  text: async () => (typeof o.body === "string" ? o.body : JSON.stringify(o.body ?? { token: TOKEN, page: "m:1" })),
});
const kit = (opened: Opened | null | Error = { path: PATH, file: FILE }, bytes: Uint8Array | null | Error = JPEG) => {
  const asked: string[][] = [], read: string[] = [], logs: string[] = [];
  const deps: PhotoDeps = {
    open: async (t, p) => { asked.push([t, p]); if (opened instanceof Error) throw opened; return opened; },
    read: async (p) => { read.push(p); if (bytes instanceof Error) throw bytes; return bytes; },
    log: (m) => logs.push(m),
  };
  return { deps, asked, read, logs };
};

describe("portal-photo: the function", () => {
  it("gives the bytes of the file the database named, kept by nobody", async () => {
    const k = kit(), r = await handlePhoto(req(), k.deps);
    expect([r.status, r.body]).toEqual([200, JPEG]);
    expect(r.headers).toMatchObject({ "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "x-file": FILE, "Access-Control-Allow-Origin": SITE, Vary: "Origin" });
    expect([k.asked, k.read, k.logs]).toEqual([[[TOKEN, "m:1"]], [PATH], []]);
    expect(JSON.stringify(r.headers)).not.toContain("ca000000"); // neither the company nor the path
  });
  it("another site, no Origin — refused, the database is not asked; GET — no address of a photo to pass on", async () => {
    for (const origin of ["https://evil.example", "https://gorix.expo.app.evil.example", "http://gorix.expo.app", "https://octodex.expo.app", null]) {
      const k = kit(), r = await handlePhoto(req({ origin }), k.deps);
      expect([r.status, r.headers["Access-Control-Allow-Origin"], k.asked.length], String(origin)).toEqual([403, undefined, 0]);
    }
    const k = kit();
    expect((await handlePhoto(req({ method: "GET" }), k.deps)).status).toBe(405);
    expect((await handlePhoto(req({ method: "OPTIONS" }), k.deps)).status).toBe(204);
    expect(k.asked).toEqual([]);
  });
  it("a file's id, a path or anything else in the request — refused whole", async () => {
    for (const body of [{ token: TOKEN, page: "m:1", file: FILE }, { token: TOKEN, page: "m:1", path: PATH }, { token: TOKEN }, { page: "m:1" }, { token: "short", page: "m:1" }, { token: `${TOKEN}/..`, page: "m:1" }, { token: TOKEN, page: "" }, { token: TOKEN, page: "x".repeat(129) }, { token: TOKEN, page: "a\u0000" }, { token: TOKEN, page: 1 }, [TOKEN], "", "{", `"${"x".repeat(2000)}"`]) {
      const k = kit(), r = await handlePhoto(req({ body }), k.deps);
      expect([r.status, k.asked.length], JSON.stringify(body).slice(0, 60)).toEqual([400, 0]);
    }
    expect(parseBody(JSON.stringify({ token: TOKEN, page: "gutters:m1:b" }))).toEqual({ token: TOKEN, page: "gutters:m1:b" });
  });
  it("no photo, no object, not a JPEG, too big — one and the same answer", async () => {
    const big = new Uint8Array(PHOTO_MAX + 1); big.set(JPEG);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]), html = new TextEncoder().encode("<script>alert(1)</script>");
    const answers = await Promise.all([kit(null), kit(undefined, null), kit(undefined, png), kit(undefined, html), kit(undefined, big), kit(undefined, new Uint8Array())].map((k) => handlePhoto(req(), k.deps)));
    for (const a of answers) expect(a).toEqual(answers[0]);
    expect(answers[0]).toMatchObject({ status: 404, body: '{"error":"no_photo"}' });
  });
  it("too often — wait; the database or the storage failing — a short word, nothing of it said or logged", async () => {
    const w = await handlePhoto(req(), kit({ wait: 41.2 }).deps);
    expect([w.status, w.headers["Retry-After"]]).toEqual([429, "42"]);
    for (const k of [kit(new Error(`db ${TOKEN} ${PATH}`)), kit(undefined, new Error(PATH)), kit(undefined, null)]) {
      const r = await handlePhoto(req(), k.deps), said = JSON.stringify([r, k.logs]);
      expect(r.status).toBe(k.read.length && r.status === 404 ? 404 : 500);
      expect(k.logs).toHaveLength(1);
      for (const s of [TOKEN, PATH, FILE]) expect(said).not.toContain(s);
    }
  });
});

describe("the client's page: src/cloud/portalPhoto.ts", () => {
  const page = { id: "m:1", photo: { file: FILE } } as DocAttachPage;
  const answer = (o: { status?: number; type?: string; file?: string } = {}) => vi.fn(async (_u: string, _i: RequestInit) => new Response(JPEG, { status: o.status ?? 200, headers: { "content-type": o.type ?? "image/jpeg", "x-file": o.file ?? FILE } }));
  afterEach(() => vi.unstubAllGlobals());
  it("asks by its token and page, never by the file; gets a picture held in the page", async () => {
    const f = answer(); vi.stubGlobal("fetch", f);
    expect(await fetchPagePhoto(TOKEN, page)).toBe(`data:image/jpeg;base64,${Buffer.from(JPEG).toString("base64")}`);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toMatch(/\/functions\/v1\/portal-photo$/); // no token in the address
    expect(JSON.parse(init.body as string)).toEqual({ token: TOKEN, page: "m:1" });
  });
  it("a photo of another drawing, another kind of answer, no answer — none", async () => {
    for (const f of [answer({ file: "0b9a2c1e-5555-4000-8000-00000000ffff" }), answer({ type: "text/html" }), answer({ status: 404 }), answer({ status: 429 }), vi.fn(async () => { throw new TypeError("Failed to fetch"); })]) {
      vi.stubGlobal("fetch", f);
      expect(await fetchPagePhoto(TOKEN, page)).toBeUndefined();
    }
    const f = answer(); vi.stubGlobal("fetch", f);
    expect(await fetchPagePhoto(TOKEN, { id: "m:1" })).toBeUndefined();
    expect(f).not.toHaveBeenCalled();
  });
  it("asked once while it is there; one that did not come — again at the next opening; another file — anew", async () => {
    let src: string | undefined;
    const get = vi.fn(async () => src), of = pagePhotos(TOKEN, get);
    expect(await of(page)).toBeUndefined();
    src = "data:x";
    expect([await of(page), await of(page)]).toEqual(["data:x", "data:x"]);
    expect(get).toHaveBeenCalledTimes(2);
    await of({ ...page, photo: { ...page.photo!, file: "f2" } });
    expect(get).toHaveBeenCalledTimes(3);
  });
  it("a whole photo turns into text without loss", () => {
    const b = Uint8Array.from({ length: 200_003 }, (_, i) => (i * 31) % 256);
    expect(base64(b)).toBe(Buffer.from(b).toString("base64"));
  });
});
