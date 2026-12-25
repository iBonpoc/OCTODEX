/** How a picture lies under the drawing (#3557, DS §19а «Обвести по фото»): whole and not stretched, whatever its proportion. Pure. */
import { PAPERS, type Paper, type Pt } from "./underlay";

export type Corners = [Pt, Pt, Pt, Pt];

/**
 * The «sheet» of a straight picture: the largest 3:4 or 4:3 (ARCH C) rectangle in its middle. The rectangle has the paper's own proportion, so
 * the straightening is one scale the same both ways — the whole picture, outside the rectangle too, comes out undistorted. (A sheet of the picture's
 * own proportion is not kept: the server and older phones know only the papers of the list — no new format, no migration.)
 */
export function shotSheet(aspect: number): { corners: Corners; paper: Paper; landscape: boolean } | null {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return null;
  const fit = (r: number) => { const w = Math.min(aspect, r); return { w: w / aspect, h: w / r }; }; // 0..1 of the picture, the rectangle's own w/h is r
  const [pw, ph] = PAPERS.archC;
  const port = fit(pw / ph);
  const land = fit(ph / pw);
  const landscape = land.w * land.h > port.w * port.h;
  const s = landscape ? land : port;
  const x0 = (1 - s.w) / 2, y0 = (1 - s.h) / 2;
  return { corners: [[x0, y0], [1 - x0, y0], [1 - x0, 1 - y0], [x0, 1 - y0]], paper: "archC", landscape };
}
