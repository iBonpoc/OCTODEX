/**
 * #5555: which part of the photo goes on the client's page — the house with the gutters and some air round it, never the neighbours' whole street. Pure.
 * Only a straight picture (a screenshot of a map, a photo put on the canvas as it is — `shotSheet`): one that was straightened by its four corners would have to be
 * bent again on the page — null, and the page is the white drawing. The same when a gutter stands off the photo: the page would show it over nothing.
 */
import { calibrate, straighten, type Underlay } from "../canvas/underlay";
import { boxCorners } from "../canvas/underlayPlace";
import type { Drawing } from "../geometry";
import { onPage, type PhotoFrame } from "./photoLayout";

/** air round the gutters: a share of the house's bigger side, at least so many inches — the words stand there */
const AIR = 0.14, AIR_MIN_IN = 72;
/** width : height of the picture on the page — not taller than wide (the numbers go under it on the same page), not a strip */
export const PHOTO_RATIO = [1, 1.6] as const;
/** two scales of a picture (across and down) closer than this are one: it is not stretched */
const EVEN = 0.01;

export interface PhotoCrop {
  /** the cut, whole pixels of the photo from its top left corner */
  px: { x: number; y: number; w: number; h: number };
  /** the same on the canvas, inches of the house — what `photoLayout` draws in */
  frame: PhotoFrame;
}

/** the whole photo on the canvas, inches (y up; `x`, `y` — its top left); null — no scale yet, or it does not lie straight and even */
export function photoOnCanvas(u: Underlay | null | undefined, photo: { w: number; h: number }): PhotoFrame | null {
  if (!u?.scale || !(photo.w > 0) || !(photo.h > 0)) return null;
  const [a, b, c, d] = u.corners, same = (p: number, q: number) => Math.abs(p - q) < 1e-6;
  if (!same(a[0], d[0]) || !same(b[0], c[0]) || !same(a[1], b[1]) || !same(d[1], c[1])) return null;
  const per = calibrate(u.scale.a, u.scale.b, u.scale.lengthIn), st = straighten(boxCorners(u.corners), u.paper, u.landscape);
  if (!per || !st) return null;
  const w = (st.size[0] / (b[0] - a[0])) * per, h = (st.size[1] / (d[1] - a[1])) * per;
  if (!(w > 0) || !(h > 0) || Math.abs(w / photo.w / (h / photo.h) - 1) > EVEN) return null;
  return { x: (u.at?.[0] ?? 0) - a[0] * w, y: (u.at?.[1] ?? 0) + a[1] * h, w, h };
}

/** `ratio` — the least and the most width : height the page takes; the photo's edge wins over it (nothing is made up past the edge), the house wins over both */
export function photoCrop(drawing: Drawing, u: Underlay | null | undefined, photo: { w: number; h: number }, ratio: readonly [number, number] = PHOTO_RATIO): PhotoCrop | null {
  const all = photoOnCanvas(u, photo), ps = onPage(drawing).runs.flatMap((r) => [r.a, r.b]);
  if (!all || !ps.length) return null;
  const k = photo.w / all.w, xs = ps.map((p) => (p[0] - all.x) * k), ys = ps.map((p) => (all.y - p[1]) * k);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // (an end drawn on the very edge is rounded to a whole inch of the canvas)
  const slip = Math.max(1, k);
  if (![x0, x1, y0, y1].every(Number.isFinite) || x0 < -slip || y0 < -slip || x1 > photo.w + slip || y1 > photo.h + slip) return null;
  const air = Math.max(Math.max(x1 - x0, y1 - y0) * AIR, AIR_MIN_IN * k);
  let w = x1 - x0 + air * 2, h = y1 - y0 + air * 2;
  if (w / h < ratio[0]) w = h * ratio[0];
  else if (w / h > ratio[1]) h = w / ratio[1];
  /** `len` pixels round the middle, moved in from the photo's edge; more than there is — all of it */
  const cut = (mid: number, len: number, most: number): [number, number] => {
    const n = Math.min(Math.ceil(len), most);
    return [Math.min(Math.max(0, Math.round(mid - n / 2)), most - n), n];
  };
  const [x, pw] = cut((x0 + x1) / 2, w, photo.w), [y, ph] = cut((y0 + y1) / 2, h, photo.h);
  return { px: { x, y, w: pw, h: ph }, frame: { x: all.x + x / k, y: all.y - y / k, w: pw / k, h: ph / k } };
}
