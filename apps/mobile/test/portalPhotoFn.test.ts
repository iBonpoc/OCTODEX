/**
 * unit:portalPhotoFn (#5555 PR 4) — the edge function «portal-photo» with a fake database and storage: only our site; the token and the page go to the database as they
 * came, nothing else is taken from the request; whatever the reason, «no photo» is one answer; only a JPEG of a sane size leaves; nothing keeps it; no token, path or
 * file in a log or an error. What the database lets through — T831. And the page's side (src/cloud/portalPhoto.ts): only the photo cut for this very drawing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALLOWED_ORIGINS, cleanJpeg, handlePhoto, parseBody, PHOTO_MAX, readUpTo, type Opened, type PhotoDeps } from "../../../supabase/functions/portal-photo/handler";
import { base64, fetchPagePhoto, pagePhotos } from "../src/cloud/portalPhoto";
import type { DocAttachPage } from "../src/features/docPages";

const SITE = ALLOWED_ORIGINS[0]!, TOKEN = "tok_photo_0123456789abcdef", FILE = "0b9a2c1e-5555-4000-8000-00000000abcd", PATH = `ca000000-0000-0000-0000-000000000000/${FILE}.jpg`;
const txt = (s: string) => [...s].map((c) => c.charCodeAt(0));
const seg = (m: number, ...body: number[]) => [0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const JFIF = seg(0xe0, ...txt("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0), DQT = seg(0xdb, 0, 1, 2), SOF = seg(0xc0, 8, 0, 1, 0, 1, 1), DHT = seg(0xc4, 0, 5), END = [0xff, 0xd9];
// a scan with a written-out FF and a restart in it
const SCAN = [...seg(0xda, 1, 1, 0), 9, 0xff, 0x00, 8, 0xff, 0xd0, 7];
const jpg = (...parts: number[][]) => new Uint8Array([0xff, 0xd8, ...parts.flat()]);
const JPEG = jpg(JFIF, DQT, SOF, DHT, SCAN, END);
const req = (o: { method?: string; origin?: string | null; body?: unknown } = {}) => ({
  method: o.method ?? "POST", header: (n: string) => (n.toLowerCase() === "origin" ? (o.origin === undefined ? SITE : o.origin) : null),
  text: async () => (typeof o.body === "string" ? o.body : JSON.stringify(o.body ?? { token: TOKEN, page: "m:1" })),
});
const kit = (opened: Opened | null | Error = { path: PATH, file: FILE }, bytes: Uint8Array | "big" | null | Error = JPEG) => {
  const asked: string[][] = [], read: unknown[] = [], logs: string[] = [];
  const deps: PhotoDeps = {
    open: async (t, p) => { asked.push([t, p]); if (opened instanceof Error) throw opened; return opened; },
    read: async (p, max) => { read.push(p, max); if (bytes instanceof Error) throw bytes; return bytes; },
    log: (m) => logs.push(m),
  };
  return { deps, asked, read, logs };
};

describe("portal-photo: the function", () => {
  it("gives the bytes of the file the database named, kept by nobody", async () => {
    const k = kit(), r = await handlePhoto(req(), k.deps);
    expect([r.status, r.body]).toEqual([200, JPEG]);
    expect(r.headers).toMatchObject({ "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "x-file": FILE, "Access-Control-Allow-Origin": SITE, Vary: "Origin" });
    expect([k.asked, k.read, k.logs]).toEqual([[[TOKEN, "m:1"]], [PATH, PHOTO_MAX], []]);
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
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]), html = new TextEncoder().encode("<script>alert(1)</script>");
    const answers = await Promise.all([kit(null), kit(undefined, null), kit(undefined, png), kit(undefined, html), kit(undefined, "big"), kit(undefined, JPEG.subarray(0, 40)), kit(undefined, new Uint8Array())].map((k) => handlePhoto(req(), k.deps)));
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

describe("portal-photo: only the picture leaves", () => {
  const exif = (v: number, o: { le?: boolean; type?: number } = {}) => {
    const n2 = (x: number) => (o.le ? [x & 255, x >> 8] : [x >> 8, x & 255]), n4 = (x: number) => (o.le ? [...n2(x), 0, 0] : [0, 0, ...n2(x)]);
    return seg(0xe1, ...txt("Exif\0\0"), ...txt(o.le ? "II" : "MM"), ...n2(42), ...n4(8), ...n2(2), ...n2(0x0112), ...n2(o.type ?? 3), ...n4(1), ...n2(v), 0, 0, ...n2(0x8825), ...n2(4), ...n4(1), ...n4(38), ...txt("GPS 34.1478N"));
  };
  const said = (b: Uint8Array | null) => Buffer.from(b!).toString("latin1");
  it("the place, the words, the small picture, what lies after the end — cut off; the picture itself is byte for byte", () => {
    const beside = [exif(1), seg(0xe1, ...txt("http://ns.adobe.com/xap/1.0/\0<GPS>")), seg(0xed, ...txt("Photoshop 3.0\0GPS")), seg(0xfe, ...txt("GPS")), seg(0xe2, ...txt("MPF\0GPS")), seg(0xe5, ...txt("GPS")), seg(0xe0, ...txt("JFXX\0GPS"))];
    expect(cleanJpeg(jpg(JFIF, ...beside, DQT, SOF, DHT, SCAN, END, txt("GPS"), [...JPEG]))).toEqual(JPEG);
    // between the scans of a progressive picture too
    const two = cleanJpeg(jpg(DQT, SOF, SCAN, seg(0xfe, ...txt("GPS")), DHT, SCAN, END));
    expect(two).toEqual(jpg(DQT, SOF, SCAN, DHT, SCAN, END));
  });
  it("the colours stay: the profile and Adobe's mark", () => {
    const b = jpg(seg(0xe2, ...txt("ICC_PROFILE\0"), 1, 1, 7), seg(0xee, ...txt("Adobe"), 0, 100, 0, 0, 0, 0, 1), DQT, SOF, SCAN, END);
    expect(cleanJpeg(b)).toEqual(b);
  });
  it("the turn stays, alone", () => {
    for (const v of [2, 3, 6, 8]) for (const le of [true, false]) {
      const r = cleanJpeg(jpg(JFIF, exif(v, { le }), DQT, SOF, DHT, SCAN, END));
      expect(said(r)).not.toContain("GPS");
      expect(r!.length).toBe(JPEG.length + 36);
      expect(cleanJpeg(r!)).toEqual(r); // read back by the same rule: the same turn
      expect(r![2 + JFIF.length + 29]).toBe(v);
    }
    for (const x of [exif(1), exif(9), exif(0), exif(6, { type: 4 }), seg(0xe1, ...txt("Exif\0\0")), seg(0xe1, ...txt("Exif\0\0MM"), 0, 42, 0xff, 0xff, 0xff, 0xff)]) expect(cleanJpeg(jpg(JFIF, x, DQT, SOF, DHT, SCAN, END))).toEqual(JPEG);
  });
  it("not a whole JPEG — none: cut anywhere, a length past the end or too small, no frame, an unknown mark, rubbish between the blocks", () => {
    for (let n = 0; n < JPEG.length; n++) expect(cleanJpeg(JPEG.subarray(0, n)), String(n)).toBeNull();
    for (const b of [jpg(DQT, SCAN, END), jpg(DQT, SOF, END), jpg([0xff, 0xdb, 0xff, 0xff], SOF, SCAN, END), jpg([0xff, 0xdb, 0, 1], SOF, SCAN, END), jpg([1], DQT, SOF, SCAN, END), jpg(seg(0x01, 1), SOF, SCAN, END), jpg(seg(0xf5, 1), SOF, SCAN, END)]) expect(cleanJpeg(b)).toBeNull();
  });
  it("the function gives the cut one; a stream is read no further than the limit", async () => {
    expect((await handlePhoto(req(), kit(undefined, jpg(JFIF, exif(1), DQT, SOF, DHT, SCAN, END)).deps)).body).toEqual(JPEG);
    let pulled = 0, stopped = false;
    const s = () => new ReadableStream<Uint8Array>({ pull: (c) => { if (pulled++ < 100) c.enqueue(new Uint8Array(10).fill(pulled)); else c.close(); }, cancel: () => { stopped = true; } }, { highWaterMark: 0 });
    expect(await readUpTo(s(), 35)).toBe("big");
    expect([pulled, stopped]).toEqual([4, true]);
    pulled = 97;
    expect(await readUpTo(s(), 30)).toEqual(new Uint8Array([...Array(10).fill(98), ...Array(10).fill(99), ...Array(10).fill(100)]));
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
