/** The canvas's own scene and «Весь чертёж», as DrawScreen asks for them (#5149): the header, the plate and the compass of a phone lie over it. */
import { drawing as dt, space } from "@octo/design-tokens";
import { dsLabelFt } from "../../src/modules/gutters/canvas/dsLength";
import { fmtLen } from "../../src/modules/gutters/canvas/format";
import { fitDrawing, type FitIn } from "../../src/modules/gutters/canvas/fitDrawing";
import { segmentHitsBox, textWidth, type Box } from "../../src/modules/gutters/canvas/labels";
import { buildScene, type SceneOpts, type View } from "../../src/modules/gutters/canvas/scene";
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../../src/modules/gutters/geometry";

type Pt = readonly [number, number];
/** the point of the segment a–b nearest to p */
export const onSegment = (p: Pt, a: Pt, b: Pt): [number, number] => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return [a[0] + dx * t, a[1] + dy * t]; };
/** the shortest way from a box to a segment, px (0 — they touch) */
export const boxToSegment = (q: Box, a: Pt, b: Pt): number => {
  if (segmentHitsBox([a[0], a[1]], [b[0], b[1]], q)) return 0;
  const toBox = (p: Pt) => Math.hypot(Math.max(q.x0 - p[0], 0, p[0] - q.x1), Math.max(q.y0 - p[1], 0, p[1] - q.y1));
  return Math.min(toBox(a), toBox(b), ...[q.x0, q.x1].flatMap((x) => [q.y0, q.y1].map((y) => { const n = onSegment([x, y], a, b); return Math.hypot(x - n[0], y - n[1]); })));
};
export const boxOf = (l: { x: number; y: number; w: number; h: number }): Box => ({ x0: l.x - l.w / 2, y0: l.y - l.h / 2, x1: l.x + l.w / 2, y1: l.y + l.h / 2 });
export const MARK_R = dt.dsR + dt.nodeR, FONT = 13;
type Size = { w: number; h: number };
const cover = { t: 100, r: 0, b: 150, l: 0 }, g = space[8], e = (x: number) => (x > 0 ? x + space[4] : 0);
const lenOf = (x: DrawnDownspout, r: DrawnRun["attrs"]) => { const ft = dsLabelFt(x, r); return ft > 0 ? fmtLen(ft * 12) : undefined; };
export const sceneOf = (d: Drawing, view: View, s: Size, more: Partial<SceneOpts> = {}) => buildScene(d, {
  view, viewport: s, clear: cover, fontSize: FONT, padX: space[1], dsPad: MARK_R, lenWithStory: true, selected: null,
  dsLenText: lenOf, dsText: (n) => `D${n}`, outletText: (n) => `O${n}`, storyText: (n) => `эт ${n}`, runText: (n, len) => `№ ${n} · ${len}`, cornerText: (_k, _s, a) => `${a}°`,
  signText: { guard: "guard", guardPart: (p: string, l: string) => `guard ${p} / ${l}`, splash: "splash guard", old: "снять старый", remove: "снять", drain: "drain", ext: (l) => `ext ${l}`, group: (n) => `${n} DS` }, ...more,
});
export const fitIn = (d: Drawing, s: Size, more: Partial<FitIn> = {}): FitIn => ({
  drawing: d, size: s, turn: 0, insets: { t: e(cover.t) + g, r: g, b: e(cover.b) + g, l: g }, compass: { x0: s.w - 113, y0: 108, x1: s.w - 12, y1: 152 } /* «3D» and the compass in one row */, more: [], words: true, dsR: MARK_R, font: FONT,
  scene: (x, v, z, turn) => sceneOf(x, v, z, { turn }),
  lenW: (r) => textWidth(fmtLen(runLengthIn(r)) + (Number(r.attrs.story) > 1 ? ` · эт ${r.attrs.story}` : ""), FONT, space[1]),
  ...more,
});
export const fitOf = (d: Drawing, s: Size, more: Partial<FitIn> = {}) => fitDrawing(fitIn(d, s, more));
