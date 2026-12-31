/** #642: a photo is kept with the long side ≤ 2048 px, JPEG 0.7; never made larger. #1558: a picture that cannot be made anew is never returned as picked (spec 46 §5.3а). */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Size = { width: number; height: number };
const log: { cropped: object[]; resized: Size[]; saved: { compress?: number; format?: string }[]; renders: number; released: number; refsReleased: number; failSave: boolean; fail: boolean; failRenders: number; src: Size } = {
  cropped: [], resized: [], saved: [], renders: 0, released: 0, refsReleased: 0, failSave: false, fail: false, failRenders: 0, src: { width: 0, height: 0 },
};
vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg", PNG: "png" },
  ImageManipulator: {
    manipulate: () => {
      let cur = { ...log.src };
      return {
        resize(s: Size) {
          log.resized.push(s);
          cur = s;
          return this;
        },
        crop(c: { originX: number; originY: number } & Size) {
          log.cropped.push(c);
          cur = { width: c.width, height: c.height };
          return this;
        },
        async renderAsync() {
          log.renders++;
          if (log.fail) throw new Error("cannot decode");
          if (log.failRenders > 0) {
            log.failRenders--;
            throw new Error("out of memory");
          }
          const size = { ...cur };
          return {
            ...size,
            async saveAsync(o: { compress?: number; format?: string }) {
              log.saved.push(o);
              if (log.failSave) throw new Error("disk full");
              return { uri: `file:///out-${size.width}x${size.height}.jpg`, ...size };
            },
            release() {
              log.refsReleased++;
            },
          };
        },
        release() {
          log.released++;
        },
      };
    },
  },
}));

const dropped: { picked: string; kept: string }[] = [];
const kept: string[] = [];
vi.mock("../src/data/localFiles", () => ({
  dropPickedCopy: (picked: string, k: string) => void dropped.push({ picked, kept: k }),
  keptHere: (u: string) => void kept.push(u),
}));

const { cutForPage, fitLongSide, prepareForCloud, prepPicked, shrinkPicked, PHOTO_LONG_SIDE, PHOTO_QUALITY, PHOTO_SMALL_SIDE, PHOTO_SMALL_QUALITY } = await import("../src/data/photoShrink");
/** the file made, or the test fails (never the original) */
const shrinkPhoto = async (img: { uri: string; width?: number; height?: number }) => {
  const r = await prepareForCloud(img, false);
  return r.ok ? r.uri : `not made: ${r.why}`;
};

beforeEach(() => {
  Object.assign(log, { resized: [], saved: [], renders: 0, released: 0, refsReleased: 0, failSave: false, fail: false, failRenders: 0, src: { width: 0, height: 0 } });
  delete (globalThis as { __e2ePhotoDecodeFail?: boolean }).__e2ePhotoDecodeFail;
  dropped.length = 0;
  kept.length = 0;
});

describe("fitLongSide", () => {
  it("the long side to 2048, the aspect kept, whole pixels", () => {
    expect(PHOTO_LONG_SIDE).toBe(2048);
    expect(fitLongSide(4000, 3000)).toEqual({ width: 2048, height: 1536 });
    expect(fitLongSide(3000, 4000)).toEqual({ width: 1536, height: 2048 });
    // a 200 MP frame
    expect(fitLongSide(16320, 12240)).toEqual({ width: 2048, height: 1536 });
    expect(fitLongSide(5000, 5000)).toEqual({ width: 2048, height: 2048 });
    // a panorama: the short side never 0
    expect(fitLongSide(100000, 10)).toEqual({ width: 2048, height: 1 });
  });
  it("a photo that fits is never made larger", () => {
    expect(fitLongSide(2048, 1000)).toBeNull();
    expect(fitLongSide(640, 480)).toBeNull();
  });
  it("no size known: nothing to compute", () => {
    expect(fitLongSide(0, 0)).toBeNull();
    expect(fitLongSide(NaN, 100)).toBeNull();
  });
  it("every result has the long side ≤ 2048", () => {
    for (let w = 1; w < 20000; w += 997) for (let h = 1; h < 20000; h += 1301) {
      const f = fitLongSide(w, h) ?? { width: w, height: h };
      expect(Math.max(f.width, f.height)).toBeLessThanOrEqual(2048);
    }
  });
});

describe("shrinkPhoto", () => {
  it("a big photo with a known size: one resize to ≤ 2048, saved as JPEG 0.7", async () => {
    log.src = { width: 4032, height: 3024 };
    const uri = await shrinkPhoto({ uri: "file:///big.jpg", width: 4032, height: 3024 });
    expect(log.resized).toEqual([{ width: 2048, height: 1536 }]);
    expect(log.saved).toEqual([{ compress: PHOTO_QUALITY, format: "jpeg" }]);
    expect(PHOTO_QUALITY).toBe(0.7);
    expect(uri).toBe("file:///out-2048x1536.jpg");
    expect(log.renders).toBe(1);
    expect(log.released).toBe(1);
    expect(log.refsReleased).toBe(1);
  });
  it("the picker did not say the size: it is read from the picture, then made smaller", async () => {
    log.src = { width: 3000, height: 6000 };
    const uri = await shrinkPhoto({ uri: "blob:http://x/1" });
    expect(log.resized).toEqual([{ width: 1024, height: 2048 }]);
    expect(uri).toBe("file:///out-1024x2048.jpg");
    // the picture read for its size and the smaller one: both let go
    expect(log.refsReleased).toBe(2);
  });
  it("saving fails every time: no file, the original is never returned, every picture is let go (#1558)", async () => {
    log.src = { width: 4000, height: 3000 };
    log.failSave = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await prepareForCloud({ uri: "file:///big.jpg", width: 4000, height: 3000 }, false);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("file:///big.jpg");
    // c1 twice, c2 once — each let go
    expect(log.refsReleased).toBe(3);
    expect(log.released).toBe(3);
    // the reason of every way in the log
    expect(warn).toHaveBeenCalledTimes(3);
    expect(String(warn.mock.calls[0]?.[0])).toContain("photoPrep");
    warn.mockRestore();
  });
  it("a small photo: not made larger, only saved as JPEG 0.7", async () => {
    log.src = { width: 800, height: 600 };
    expect(await shrinkPhoto({ uri: "file:///s.png", width: 800, height: 600 })).toBe("file:///out-800x600.jpg");
    expect(log.resized).toEqual([]);
    expect(log.saved).toHaveLength(1);
    log.saved = [];
    expect(await shrinkPhoto({ uri: "file:///s.png" })).toBe("file:///out-800x600.jpg");
    expect(log.resized).toEqual([]);
    expect(log.saved).toHaveLength(1);
  });
  it("c1 fails once: the second c1 (a new context) gives the file", async () => {
    log.src = { width: 4000, height: 3000 };
    log.failRenders = 1;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await prepareForCloud({ uri: "file:///a.jpg", width: 4000, height: 3000 }, false)).toEqual({ ok: true, uri: "file:///out-2048x1536.jpg", way: "c1" });
    // two contexts, both let go
    expect(log.released).toBe(2);
    warn.mockRestore();
  });
  it("c1 fails twice: c2 — the long side 1024, JPEG 0.6, marked small", async () => {
    log.src = { width: 4000, height: 3000 };
    log.failRenders = 2;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(PHOTO_SMALL_SIDE).toBe(1024);
    expect(PHOTO_SMALL_QUALITY).toBe(0.6);
    expect(await prepareForCloud({ uri: "file:///a.jpg", width: 4000, height: 3000 }, false)).toEqual({ ok: true, uri: "file:///out-1024x768.jpg", way: "c2", small: true });
    expect(log.saved.at(-1)).toEqual({ compress: 0.6, format: "jpeg" });
    warn.mockRestore();
  });
  it("nothing reads it (not the web): not made, the reason and the last way told — the original is never returned", async () => {
    log.fail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await prepareForCloud({ uri: "file:///x.heic", width: 4000, height: 3000 }, false);
    expect(r).toEqual({ ok: false, way: "c2", why: "cannot decode" });
    expect(log.released).toBe(3);
    // a web address too: never given back
    const d = await prepareForCloud({ uri: "data:image/heic;base64,AAAA" }, false);
    expect(d.ok).toBe(false);
    expect(await shrinkPicked({ canceled: false, assets: [{ uri: "blob:http://x/heic" }] }, false)).toBeUndefined();
    // what was picked: kept on this phone only, as «preparing»
    expect(await prepPicked({ canceled: false, assets: [{ uri: "blob:http://x/heic" }] }, false)).toEqual({ preparing: { uri: "blob:http://x/heic", way: "c2", why: "cannot decode" } });
    warn.mockRestore();
  });
  it("the web: c1 and c2 fail — c3 (the browser's canvas) gives a JPEG; it fails too — not made", async () => {
    log.fail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const g = globalThis as Record<string, unknown>;
    const saved = { fetch: g.fetch, createImageBitmap: g.createImageBitmap, document: g.document, URL: g.URL };
    const drawn: number[][] = [];
    const types: unknown[] = [];
    let bitmapFails = false;
    g.fetch = async () => ({ blob: async () => ({ size: 10 }) });
    g.createImageBitmap = async () => {
      if (bitmapFails) throw new Error("bitmap: unsupported");
      return { width: 4000, height: 3000, close() {} };
    };
    g.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: (_b: unknown, ...at: number[]) => drawn.push(at) }),
        toBlob: (cb: (b: unknown) => void, type: string, q: number) => {
          types.push([type, q]);
          cb({ size: 5 });
        },
      }),
    };
    g.URL = Object.assign(Object.create(saved.URL as object), { createObjectURL: () => "blob:http://x/c3" });
    try {
      expect(await prepareForCloud({ uri: "blob:http://x/heic" }, true)).toEqual({ ok: true, uri: "blob:http://x/c3", way: "c3" });
      expect(drawn).toEqual([[0, 0, 4000, 3000, 0, 0, 2048, 1536]]); // the whole of it, made smaller
      expect(types).toEqual([["image/jpeg", 0.7]]);
      bitmapFails = true;
      expect(await prepareForCloud({ uri: "blob:http://x/heic" }, true)).toEqual({ ok: false, way: "c3", why: "bitmap: unsupported" });
    } finally {
      Object.assign(g, saved);
      warn.mockRestore();
    }
  });
  it("the e2e switch makes every way fail (spec 46 §5.3а, e2e 399)", async () => {
    log.src = { width: 800, height: 600 };
    (globalThis as { __e2ePhotoDecodeFail?: boolean }).__e2ePhotoDecodeFail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await prepareForCloud({ uri: "file:///s.jpg", width: 800, height: 600 }, true)).ok).toBe(false);
    expect(log.renders).toBe(0);
    warn.mockRestore();
  });
});

describe("prepPicked — the picker's copy (#1659 after #1558)", () => {
  const pick = (uri: string) => ({ canceled: false, assets: [{ uri, width: 4032, height: 3024 }] });
  it("prepared: the picker's copy is offered to go, the new file is kept for this run", async () => {
    log.src = { width: 4032, height: 3024 };
    expect(await prepPicked(pick("file:///Caches/ImagePicker/a.jpg"), false)).toEqual({ uri: "file:///out-2048x1536.jpg" });
    expect(dropped).toEqual([{ picked: "file:///Caches/ImagePicker/a.jpg", kept: "file:///out-2048x1536.jpg" }]);
    expect(kept).toEqual(["file:///out-2048x1536.jpg"]);
  });
  it("prepared the small way (c2): the copy goes too", async () => {
    log.src = { width: 4032, height: 3024 };
    log.failRenders = 2;
    expect(await prepPicked(pick("file:///Caches/ImagePicker/s.jpg"), false)).toEqual({ uri: "file:///out-1024x768.jpg", small: true });
    expect(dropped).toEqual([{ picked: "file:///Caches/ImagePicker/s.jpg", kept: "file:///out-1024x768.jpg" }]);
  });
  it("not prepared («preparing»): nothing goes — the original is kept for «Подготовить снова»", async () => {
    log.src = { width: 4032, height: 3024 };
    log.fail = true;
    const got = await prepPicked(pick("file:///Caches/ImagePicker/b.jpg"), false);
    expect(got).toEqual({ preparing: { uri: "file:///Caches/ImagePicker/b.jpg", way: "c2", why: "cannot decode" } });
    expect(dropped).toEqual([]);
    expect(kept).toEqual(["file:///Caches/ImagePicker/b.jpg"]);
  });
  it("a later round (prepareForCloud, «Подготовить снова»): never drops the original — the sweep takes it once nothing names it", async () => {
    log.src = { width: 4032, height: 3024 };
    expect((await prepareForCloud({ uri: "file:///Caches/ImagePicker/c.jpg" }, false)).ok).toBe(true);
    expect(dropped).toEqual([]);
  });
});

describe("shrinkPicked", () => {
  it("the first asset made smaller; cancelled or empty — nothing", async () => {
    log.src = { width: 4000, height: 3000 };
    expect(await shrinkPicked({ canceled: false, assets: [{ uri: "file:///a.jpg", width: 4000, height: 3000 }] })).toBe("file:///out-2048x1536.jpg");
    expect(await shrinkPicked({ canceled: true, assets: null })).toBeUndefined();
    expect(await shrinkPicked({ canceled: false, assets: [] })).toBeUndefined();
    expect(await shrinkPicked(null)).toBeUndefined();
  });
});

describe("the crop (#3557): cut from the picked photo, then made smaller — once", () => {
  it("the frame in the picture's own pixels, whatever the picker said of its size; the long side of what is LEFT", async () => {
    Object.assign(log, { cropped: [], resized: [], src: { width: 4000, height: 3000 } });
    const got = await prepPicked({ canceled: false, assets: [{ uri: "file:///a.jpg", width: 1, height: 1, crop: { x: 0.25, y: 0, w: 0.75, h: 0.5 } }] }, false);
    expect(log.cropped).toEqual([{ originX: 1000, originY: 0, width: 3000, height: 1500 }]);
    expect(log.resized).toEqual([fitLongSide(3000, 1500, PHOTO_LONG_SIDE)]);
    expect(got && "uri" in got).toBe(true);
  });
  it("the whole photo in the frame — nothing is cut", async () => {
    Object.assign(log, { cropped: [], src: { width: 400, height: 300 } });
    await prepPicked({ canceled: false, assets: [{ uri: "file:///a.jpg", width: 400, height: 300, crop: { x: 0, y: 0, w: 1, h: 1 } }] }, false);
    expect(log.cropped).toEqual([]);
  });
  it("on the web — the browser's own way first: only what is left is drawn, already small (a 48 MP frame is blank on a whole canvas of an iPhone)", async () => {
    const g = globalThis as Record<string, unknown>;
    const was = [g.fetch, g.createImageBitmap, g.document, URL.createObjectURL] as const;
    const drawn: number[][] = [];
    const cv = { width: 0, height: 0, getContext: () => ({ drawImage: (_b: unknown, ...at: number[]) => drawn.push(at) }), toBlob: (cb: (b: unknown) => void) => cb({ size: 5 }) };
    Object.assign(g, { fetch: async () => ({ blob: async () => ({ size: 10 }) }), createImageBitmap: async () => ({ width: 8064, height: 6048, close() {} }), document: { createElement: () => cv } });
    URL.createObjectURL = () => "blob:http://x/cut";
    log.renders = 0;
    try {
      expect(await prepareForCloud({ uri: "blob:http://x/48", crop: { x: 0, y: 0.5, w: 1, h: 0.5 } }, true)).toEqual({ ok: true, uri: "blob:http://x/cut", way: "c3" });
      expect(drawn).toEqual([[0, 3024, 8064, 3024, 0, 0, 2048, 768]]);
      expect([cv.width * cv.height < 4096 * 4096, log.renders]).toEqual([true, 0]);
    } finally {
      Object.assign(g, { fetch: was[0], createImageBitmap: was[1], document: was[2] });
      URL.createObjectURL = was[3];
    }
  });
});

describe("#5555: the photo of the client's page — cut to the house, at most 1600 px", () => {
  beforeEach(() => void Object.assign(log, { cropped: [], src: { width: 2048, height: 1536 } }));
  const px = { x: 100, y: 50, w: 1801, h: 1201 }, of = { w: 2048, h: 1536 };
  it("exactly the pixels of the crop, then the long side to 1600; a new JPEG", async () => {
    const r = await cutForPage("file:///kept.jpg", px, of, false);
    expect(log.cropped).toEqual([{ originX: 100, originY: 50, width: 1801, height: 1201 }]);
    expect(log.resized).toEqual([{ width: 1600, height: 1067 }]);
    expect(log.saved).toEqual([{ compress: PHOTO_QUALITY, format: "jpeg" }]);
    expect(r).toMatchObject({ ok: true, uri: "file:///out-1600x1067.jpg" });
  });
  it("the whole photo is made anew too, never the kept file itself; a small cut is not made larger", async () => {
    expect(await cutForPage("file:///kept.jpg", { x: 0, y: 0, w: 2048, h: 1536 }, of, false)).toMatchObject({ ok: true, uri: "file:///out-1600x1200.jpg" });
    log.resized = [];
    expect(await cutForPage("file:///kept.jpg", { x: 0, y: 0, w: 900, h: 600 }, of, false)).toMatchObject({ ok: true, uri: "file:///out-900x600.jpg" });
    expect(log.resized).toEqual([]);
  });
  it("a picture that stands otherwise than the crop was counted on (turned by its EXIF): not cut at all", async () => {
    log.src = { width: 1536, height: 2048 };
    expect((await cutForPage("file:///turned.jpg", px, of, false)).ok).toBe(false);
    expect((await cutForPage("file:///turned.jpg", { x: 0, y: 0, w: 2048, h: 1536 }, of, false)).ok).toBe(false);
    expect(log.saved).toEqual([]);
  });
});
