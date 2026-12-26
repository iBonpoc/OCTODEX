/**
 * The crop of a photo (DS А12а, #3557): the frame over it, in shares of the photo (0..1). Pure — the screen is ui/photoCrop.tsx.
 * A corner moves two sides, a side — itself, the inside — the whole frame. It never leaves the photo and never gets smaller than
 * `min` px on the screen: two corners can always be taken apart.
 */
export interface CropRect { x: number; y: number; w: number; h: number }
export const CROP_PARTS = ["move", "t", "r", "b", "l", "tl", "tr", "br", "bl"] as const;
export type CropPart = (typeof CROP_PARTS)[number];
export const WHOLE: CropRect = { x: 0, y: 0, w: 1, h: 1 };

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** the frame `r` as it stood when `part` was taken, the finger `dx, dy` px away since; `box` — the photo on the screen, px */
export function dragCrop(r: CropRect, part: CropPart, dx: number, dy: number, box: { w: number; h: number }, min: number): CropRect {
  if (!(box.w > 0) || !(box.h > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) return r;
  const [x, y] = [dx / box.w, dy / box.h];
  if (part === "move") return { ...r, x: clamp(r.x + x, 0, 1 - r.w), y: clamp(r.y + y, 0, 1 - r.h) };
  const [mw, mh] = [Math.min(min / box.w, 1), Math.min(min / box.h, 1)];
  let [l, t, rr, b] = [r.x, r.y, r.x + r.w, r.y + r.h];
  if (part.includes("l")) l = clamp(l + x, 0, Math.max(0, rr - mw));
  if (part.includes("r")) rr = clamp(rr + x, Math.min(1, l + mw), 1);
  if (part.includes("t")) t = clamp(t + y, 0, Math.max(0, b - mh));
  if (part.includes("b")) b = clamp(b + y, Math.min(1, t + mh), 1);
  return { x: l, y: t, w: rr - l, h: b - t };
}

/** the frame was not touched: nothing is cut */
export const isWhole = (r: CropRect): boolean => r.x <= 1e-6 && r.y <= 1e-6 && r.w >= 1 - 1e-6 && r.h >= 1 - 1e-6;

/** the photo whole in the room there is, px */
export function photoIn(aspect: number, room: { w: number; h: number }): { w: number; h: number } {
  const w = Math.max(0, Math.min(room.w, room.h * aspect));
  return { w, h: aspect > 0 ? w / aspect : 0 };
}

/** the frame in whole pixels of a picture `W`×`H`, inside it, never empty */
export function cropPx(r: CropRect, W: number, H: number): { originX: number; originY: number; width: number; height: number } {
  const x = clamp(Math.round(r.x * W), 0, W - 1), y = clamp(Math.round(r.y * H), 0, H - 1);
  return { originX: x, originY: y, width: clamp(Math.round(r.w * W), 1, W - x), height: clamp(Math.round(r.h * H), 1, H - y) };
}
