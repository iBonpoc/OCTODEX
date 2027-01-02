/**
 * unit:gutterPhoneBar — the scale bar found in the phone's app (#5634): the points of a PNG are the picture's own, whatever way the phone wrote it; the ends are
 * the very ones the site finds; the cut strips leave the phone at once, the native pictures are let go; a broken file, a failed step, a photo no longer wanted — none.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pngPixels } from "../src/modules/gutters/canvas/pngPixels";
import { photoBar } from "../src/modules/gutters/draw/photoBar";
import { DARK, find, Pic, pngOf, strip, two, WHITE } from "./gutterBarPics";

vi.mock("@/data/photoShrink", () => ({ PHOTO_LONG_SIDE: 2048 }));
/** a phone with one photo: what lies in its cache, what native pictures it holds */
const phone = vi.hoisted(() => ({
  pic: null as null | { w: number; h: number; data: Uint8ClampedArray }, ways: {}, files: new Map<string, Uint8Array>(), made: 0, held: 0, late: 0, wrote: 0, fail: "", spoil: (b: Uint8Array) => b, asked: undefined as unknown,
}));
vi.mock("expo-image-manipulator", async () => {
  const { pngOf: png } = await import("./gutterBarPics");
  // as on a phone: nothing may be asked of a thing let go
  const thing = <T extends object>(x: T) => {
    phone.made++; phone.held++;
    let on = true;
    return new Proxy(Object.assign(x, { release: () => { on = false; phone.held--; } }), { get: (o, k) => { if (!on) { phone.late++; throw new Error("released"); } return Reflect.get(o, k) as unknown; } });
  };
  type Img = { width: number; height: number; data: Uint8ClampedArray };
  const image = (i: Img) => thing({ ...i, saveAsync: async ({ format }: { format: string }) => {
    if (phone.fail === "save") throw new Error("no room");
    expect(format).toBe("png");
    const uri = `file:///cache/ImageManipulator/${++phone.wrote}.png`;
    phone.files.set(uri, phone.spoil(png({ w: i.width, h: i.height, data: i.data }, phone.ways)));
    return { uri };
  } });
  return {
    SaveFormat: { PNG: "png" },
    ImageManipulator: { manipulate: (src: string | Img, o?: unknown) => {
      if (typeof src === "string") phone.asked = o;
      let cut = typeof src === "string" ? { width: phone.pic!.w, height: phone.pic!.h, data: phone.pic!.data } : { width: src.width, height: src.height, data: src.data };
      const ctx = thing({
        crop: (r: { originX: number; originY: number; width: number; height: number }) => {
          expect([r.originX, r.width]).toEqual([0, cut.width]);
          cut = { width: r.width, height: r.height, data: cut.data.slice(r.originY * cut.width * 4, (r.originY + r.height) * cut.width * 4) };
          return ctx;
        },
        renderAsync: async () => { if (phone.fail === "read") throw new Error("not a picture"); return image(cut); },
      });
      return ctx;
    } },
  };
});
vi.mock("expo-file-system", () => ({
  File: class {
    constructor(public uri: string) {}
    bytes() { return phone.fail === "bytes" ? Promise.reject(new Error("gone")) : Promise.resolve(phone.files.get(this.uri)!); }
    delete() { phone.files.delete(this.uri); }
  },
}));
beforeEach(() => Object.assign(phone, { pic: null, ways: {}, made: 0, held: 0, late: 0, wrote: 0, fail: "", spoil: (b: Uint8Array) => b, asked: undefined }));
const clean = () => { expect([phone.held, phone.late]).toEqual([0, 0]); expect([...phone.files.keys()]).toEqual([]); };

const read = (f: Uint8Array) => { const g = pngPixels(f); for (;;) { const r = g.next(); if (r.done) return r.value; } };
const small = new Pic(61, 40, [70, 92, 62], 40).box(5, 5, 30, 9, WHITE).box(20, 2, 22, 30, [200, 40, 90]);
const gray = (() => { const p = new Pic(61, 40); for (let i = 0; i < p.data.length; i += 4) p.data[i + 1] = p.data[i + 2] = p.data[i]!; return p; })();

describe("the points of a PNG", () => {
  for (const ch of [1, 2, 3, 4] as const) for (const bits of [8, 16] as const) it(`${ch} numbers a point, ${bits} bits: the picture's own`, () => {
    const p = ch < 3 ? gray : small;
    for (const how of [0, 1, 2, 3, 4, (y: number) => (y + 3) % 5].map((f) => (typeof f === "number" ? () => f : f))) expect(Buffer.compare(Buffer.from(read(pngOf(p, { ch, bits, how })).data), Buffer.from(p.data))).toBe(0);
  });
  it("packed in many small pieces or in one", () => { for (const piece of [1, 7, 1 << 20]) expect(read(pngOf(small, { piece })).data).toEqual(small.data); });
  it("cut short, of another kind, with a broken head — an error, not half a picture", () => {
    const ok = pngOf(small), put = (i: number, v: number) => { const b = ok.slice(); b[i] = v; return b; };
    for (const bad of [new Uint8Array(0), new Uint8Array([1, 2, 3]), ok.subarray(0, 30), ok.subarray(0, ok.length >> 1), put(0, 1), put(24, 4), put(25, 3), put(28, 1), put(19, 0), put(23, 41), put(23, 39), pngOf(small, { how: () => 5 })]) expect(() => read(bad)).toThrow();
  });
  it("works in small steps", () => {
    const g = pngPixels(pngOf(new Pic(900, 400)));
    let n = 0;
    while (!g.next().done) n++;
    expect(n).toBeGreaterThan(30);
  });
});

describe("the phone finds what the site finds", () => {
  const pics: Record<string, () => Pic> = {
    "ticks at both ends": () => new Pic().bar(60, 460, 1540),
    "near the top": () => new Pic().bar(500, 800, 60),
    "dark on a light map": () => new Pic(900, 1600, [236, 234, 228], 2).bar(600, 840, 1540, { c: DARK, rim: WHITE }),
    "feet and metres on one line": () => two(600, 643, 840, 1500),
    "light and dark pieces": () => strip(330, 80, 3, 128),
    "a lawn, no bar": () => new Pic(),
    "two bars, not sure": () => new Pic().bar(60, 460, 1540).bar(500, 700, 60),
  };
  for (const [name, make] of Object.entries(pics)) for (const ways of [{ ch: 4 }, { ch: 3, bits: 16 }] as const) it(`${name} (${ways.ch === 4 ? "8 bits" : "16 bits"})`, async () => {
    const p = make(), b = find(p);
    Object.assign(phone, { pic: p, ways });
    const at = (q: readonly [number, number]) => [q[0] / p.w, q[1] / p.h];
    const r = await photoBar("file:///photo.jpg", () => true);
    expect(r).toEqual(b && { a: at(b.a), b: at(b.b), ...(b.from && { from: { ft: at(b.from.ft), m: at(b.from.m), mPerFt: b.from.mPerFt } }), ...(b.last && { last: true }), ...(b.earth && { earth: true }) });
    expect(phone.wrote).toBe(2);
    expect(phone.asked).toEqual({ maxWidth: 2048, maxHeight: 2048 });
    clean();
  });
});

it("another reader of the same JPEG gives points a little off: the same bar", () => {
  for (const make of [() => new Pic().bar(60, 460, 1540), () => two(600, 643, 840, 1500), () => strip(330, 80, 3, 128)]) {
    const p = make(), a = find(p)!;
    for (let i = 0; i < p.data.length; i++) if (i % 4 < 3) p.data[i] = p.data[i]! + ((Math.imul(i, 2654435761) >>> 16) % 5) - 2;
    const b = find(p)!;
    for (const k of ["a", "b"] as const) for (const c of [0, 1] as const) expect(Math.abs(a[k][c] - b[k][c])).toBeLessThanOrEqual(1);
    expect([!!b.from, b.last]).toEqual([!!a.from, a.last]);
  }
});

describe("nothing stays behind", () => {
  for (const fail of ["read", "save", "bytes"]) it(`a failed step (${fail}): none`, async () => {
    Object.assign(phone, { pic: new Pic().bar(60, 460, 1540), fail });
    expect(await photoBar("file:///photo.jpg", () => true)).toBeNull();
    expect(phone.made).toBeGreaterThan(0);
    clean();
  });
  it("a file the phone wrote broken: none", async () => {
    Object.assign(phone, { pic: new Pic().bar(60, 460, 1540), spoil: (b: Uint8Array) => b.subarray(0, b.length >> 1) });
    expect(await photoBar("file:///photo.jpg", () => true)).toBeNull();
    clean();
  });
  it("no longer wanted — before, between the strips, in the middle of reading, in the search: none", async () => {
    phone.pic = new Pic().bar(60, 460, 1540);
    let all = 0;
    expect(await photoBar("file:///photo.jpg", () => (all++, true))).not.toBeNull();
    for (const stop of [0, 1, 2, 60, all >> 1, all - 2]) {
      let asked = 0;
      expect(await photoBar("file:///photo.jpg", () => asked++ < stop)).toBeNull();
      expect(asked).toBe(stop + 1); // asked no more, worked no more
      clean();
    }
  });
});
