/**
 * The scale bar of the photo on the canvas (#3557; the search itself — canvas/scaleBar.ts): the picture's top and bottom read as this device shows it, searched
 * a few milliseconds at a time. Nothing is sent anywhere. The web reads the points from a canvas, the phone's app — from two strips saved as PNG
 * (draw/phoneStrips.ts, #5634); the search is the same. A picture that cannot be read: the answer is null and the two points are put by hand.
 */
import { PHOTO_LONG_SIDE } from "@/data/photoShrink";
import { findScaleBar, STRIP_PART, type Strip } from "../canvas/scaleBar";
import type { Pt } from "../canvas/underlay";
import { inSlices, rest } from "./inSlices";

async function stripsOf(uri: string, on: () => boolean): Promise<{ w: number; h: number; strips: Strip[] } | null> {
  // loaded on first use: the web does not carry the phone's way
  if (typeof document === "undefined") return (await import("./phoneStrips")).phoneStrips(uri, on);
  if (typeof createImageBitmap !== "function") return null;
  const bmp = await createImageBitmap(await (await fetch(uri)).blob());
  let cv: HTMLCanvasElement | null = null;
  try {
    if (!on()) return null; // decoded in vain: another photo, or the person began first
    const k = Math.min(1, PHOTO_LONG_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), part = Math.floor(h * STRIP_PART);
    if (w < 1 || part < 1) return null;
    cv = document.createElement("canvas");
    cv.width = w;
    cv.height = part;
    const g = cv.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const strips: Strip[] = [];
    for (const y0 of [0, h - part]) {
      g.drawImage(bmp, 0, -y0, w, h);
      strips.push({ y0, w, h: part, data: g.getImageData(0, 0, w, part).data });
      await rest();
      if (!on()) return null;
    }
    return { w, h, strips };
  } finally {
    bmp.close();
    if (cv) cv.width = cv.height = 0; // Safari keeps a canvas's memory till it is made empty
  }
}

/** the bar's ends as parts of the photo, and where feet and metres begin when both are on it (0..1 across and down — `planSide.photoPoint`); null — none, not sure, or not read. `on` — is it still wanted */
export async function photoBar(uri: string, on: () => boolean): Promise<{ a: Pt; b: Pt; from?: { ft: Pt; m: Pt; mPerFt: number }; last?: true } | null> {
  try {
    const p = await stripsOf(uri, on);
    if (!p) return null;
    const b = await inSlices(findScaleBar(p.strips), on);
    if (!b) return null;
    const at = (q: readonly [number, number]): Pt => [q[0] / p.w, q[1] / p.h];
    return { a: at(b.a), b: at(b.b), ...(b.from ? { from: { ft: at(b.from.ft), m: at(b.from.m), mPerFt: b.from.mPerFt } } : null), ...(b.last ? { last: b.last } : null) };
  } catch {
    return null; // a picture this device cannot read: the points by hand, as before
  }
}
