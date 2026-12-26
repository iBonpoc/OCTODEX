/**
 * The scale bar of the photo on the canvas (#3557; the search itself — canvas/scaleBar.ts): the picture's top and bottom read as this device shows it, searched
 * a few milliseconds at a time. Nothing is sent anywhere. The web only: the phone's app has no way to read a photo's pixels without a new native part —
 * there, as with any picture that cannot be read, the answer is null and the two points are put by hand.
 */
import { PHOTO_LONG_SIDE } from "@/data/photoShrink";
import { findScaleBar, STRIP_PART, type Strip } from "../canvas/scaleBar";
import type { Pt } from "../canvas/underlay";

/** no longer than this without letting the screen live */
const SLICE_MS = 8;
const rest = () => new Promise<void>((done) => setTimeout(done, 0));

async function stripsOf(uri: string): Promise<{ w: number; h: number; strips: Strip[] } | null> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return null;
  const bmp = await createImageBitmap(await (await fetch(uri)).blob());
  try {
    const k = Math.min(1, PHOTO_LONG_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), part = Math.floor(h * STRIP_PART);
    if (w < 1 || part < 1) return null;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = part;
    const g = cv.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const strips: Strip[] = [];
    for (const y0 of [0, h - part]) {
      g.drawImage(bmp, 0, -y0, w, h);
      strips.push({ y0, w, h: part, data: g.getImageData(0, 0, w, part).data });
      await rest();
    }
    return { w, h, strips };
  } finally {
    bmp.close();
  }
}

/** the bar's ends as parts of the photo (0..1 across and down — `planSide.photoPoint`); null — none, not sure, or not read. `on` — is it still wanted */
export async function photoBar(uri: string, on: () => boolean): Promise<{ a: Pt; b: Pt } | null> {
  try {
    const p = await stripsOf(uri);
    if (!p) return null;
    const work = findScaleBar(p.strips);
    for (let from = Date.now(); on(); ) {
      const r = work.next();
      if (r.done) return r.value && { a: [r.value.a[0] / p.w, r.value.a[1] / p.h], b: [r.value.b[0] / p.w, r.value.b[1] / p.h] };
      if (Date.now() - from >= SLICE_MS) { await rest(); from = Date.now(); }
    }
    return null;
  } catch {
    return null; // a picture this device cannot read: the points by hand, as before
  }
}
