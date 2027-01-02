/**
 * unit:gutterPhotoBar — a photo's pixels read for its scale bar (#3557): the ends as parts of the photo at any size, a search no longer wanted stops, a photo
 * that cannot be read is «none»; and the number beside the bar — 9 metres are 29′ 6″, not 9′.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/data/photoShrink", () => ({ PHOTO_LONG_SIDE: 2048 }));

import { barLength } from "../src/modules/gutters/draw/lenFields";
import { photoBar } from "../src/modules/gutters/draw/photoBar";

/** a browser with one picture: a dark lawn, a light bar at these parts of it (drawn at whatever size it is asked for) */
function browser(W: number, H: number, bar = { x0: 0.1, x1: 0.5, y: 0.95 }) {
  const canvases: { width: number; height: number }[] = [];
  const close = vi.fn();
  vi.stubGlobal("fetch", async () => ({ blob: async () => ({}) }));
  vi.stubGlobal("createImageBitmap", async () => ({ width: W, height: H, close }));
  vi.stubGlobal("document", {
    createElement: () => {
      let top = 0, w = 0, h = 0;
      const cv = {
        width: 0, height: 0,
        getContext: () => ({
          drawImage: (_b: unknown, _x: number, y: number, dw: number, dh: number) => { top = -y; w = dw; h = dh; },
          getImageData: (_x: number, _y: number, gw: number, gh: number) => {
            const data = new Uint8ClampedArray(gw * gh * 4).fill(40);
            const [x0, x1, y0] = [Math.round(bar.x0 * w), Math.round(bar.x1 * w), Math.round(bar.y * h) - top];
            const set = (x: number, y: number) => { if (y >= 0 && y < gh) data.fill(235, (y * gw + x) * 4, (y * gw + x) * 4 + 3); };
            for (let x = x0; x <= x1; x++) for (const y of [y0, y0 + 1]) set(x, y);
            for (const x of [x0, x0 + 1, x1 - 1, x1]) for (let y = y0 - 14; y <= y0; y++) set(x, y);
            return { data };
          },
        }),
      };
      canvases.push(cv);
      return cv;
    },
  });
  return { canvases, close };
}
afterEach(() => vi.unstubAllGlobals());

describe("the bar of a photo", () => {
  for (const [w, h] of [[900, 1600], [3000, 4000]] as const) it(`${w}×${h}: its ends are parts of the photo`, async () => {
    const { canvases, close } = browser(w, h);
    const r = await photoBar("blob:x", () => true);
    for (const [got, want] of [[r!.a[0], 0.1], [r!.b[0], 0.5], [r!.a[1], 0.95], [r!.b[1], 0.95]] as const) expect(Math.abs(got - want)).toBeLessThan(0.003);
    expect(close).toHaveBeenCalledOnce();
    expect(canvases).toHaveLength(1);
    expect([canvases[0]!.width, canvases[0]!.height]).toEqual([0, 0]);
  });
  it("no longer wanted once decoded: not a canvas made, the picture let go", async () => {
    const { canvases, close } = browser(900, 1600);
    expect(await photoBar("blob:x", () => false)).toBeNull();
    expect(canvases).toHaveLength(0);
    expect(close).toHaveBeenCalledOnce();
  });
  it("no longer wanted in the middle of the search: none, the canvas is empty", async () => {
    const { canvases } = browser(900, 1600);
    let asked = 0;
    expect(await photoBar("blob:x", () => ++asked < 5)).toBeNull();
    expect(canvases[0]!.width).toBe(0);
  });
  it("a photo that cannot be read, a device with no way to read one: none", async () => {
    browser(900, 1600);
    vi.stubGlobal("createImageBitmap", async () => { throw new Error("not a picture"); });
    expect(await photoBar("blob:x", () => true)).toBeNull();
    vi.stubGlobal("fetch", async () => { throw new Error("gone"); });
    expect(await photoBar("blob:x", () => true)).toBeNull();
    vi.stubGlobal("createImageBitmap", undefined);
    expect(await photoBar("blob:x", () => true)).toBeNull();
  });
});

describe("the number beside the bar", () => {
  it("9 metres — 29′ 6″ and a bit, never 9′", () => {
    const m = barLength("9", "m")!;
    expect([Math.floor(m / 12), Math.floor(m % 12)]).toEqual([29, 6]);
    expect(Math.abs(m - 9000 / 25.4)).toBeLessThanOrEqual(1 / 32);
    expect(barLength("9", "ft")).toBe(108);
  });
  it("a part of one, a comma", () => { expect(barLength("7.5", "ft")).toBe(90); expect(barLength("7,5", "ft")).toBe(90); });
  it("nothing, a word, nought, too long — no length", () => { for (const s of ["", " ", "abc", "0", "9 m", "1,000"]) expect(barLength(s, "ft")).toBeNull(); });
});
