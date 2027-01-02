/** unit:gutterPhotoRead — the number read goes on with the bar (#5634): what was read, where it begins; a reader that fails takes nothing from the bar; a photo no longer wanted — none */
import { beforeEach, describe, expect, it, vi } from "vitest";
const say = vi.hoisted(() => ({ read: [] as { n: number; unit: "ft" | "m"; x: number }[], fail: false }));
vi.mock("@/data/photoShrink", () => ({ PHOTO_LONG_SIDE: 2048 }));
vi.mock("../src/modules/gutters/canvas/scaleBar", () => ({ stripsOfHeight: () => [{ y0: 0, h: 4 }], findScaleBar: function* () { yield; return { a: [400, 50], b: [800, 50] }; } }));
vi.mock("../src/modules/gutters/canvas/barNumber", () => ({ readBar: function* () { yield; if (say.fail) throw new Error("broken"); return say.read; } }));
import { photoBar } from "../src/modules/gutters/draw/photoBar";

beforeEach(() => {
  Object.assign(say, { read: [], fail: false });
  vi.stubGlobal("fetch", async () => ({ blob: async () => ({}) }));
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1000, height: 100, close: () => undefined }));
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: () => undefined, getImageData: () => ({ data: new Uint8ClampedArray(4) }) }) }) });
});
describe("a photo's bar with its number", () => {
  const bar = { a: [0.4, 0.5], b: [0.8, 0.5] };
  it("before the bar: where it begins is told; over it: not", async () => {
    say.read = [{ n: 20, unit: "ft", x: 300 }];
    expect(await photoBar("blob:x", () => true)).toEqual({ ...bar, read: say.read, side: [0.3, 0.5] });
    say.read = [{ n: 20, unit: "ft", x: 410 }];
    expect(await photoBar("blob:x", () => true)).toEqual({ ...bar, read: say.read });
  });
  it("nothing read, or the reader broke: the bar alone", async () => {
    expect(await photoBar("blob:x", () => true)).toEqual(bar);
    say.fail = true;
    expect(await photoBar("blob:x", () => true)).toEqual(bar);
  });
  it("no longer wanted while it is read: none", async () => { let n = 0; expect(await photoBar("blob:x", () => ++n < 6)).toBeNull(); expect(n).toBe(6); });
});
