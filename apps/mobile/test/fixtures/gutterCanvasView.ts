/** The canvas's own scene and «Весь чертёж», as DrawScreen asks for them (#5149): the header, the plate and the compass of a phone lie over it. */
import { drawing as dt, space } from "@octo/design-tokens";
import { dsLabelFt } from "../../src/modules/gutters/canvas/dsLength";
import { fmtLen } from "../../src/modules/gutters/canvas/format";
import { fitDrawing, type FitIn } from "../../src/modules/gutters/canvas/fitDrawing";
import { textWidth } from "../../src/modules/gutters/canvas/labels";
import { buildScene, type SceneOpts, type View } from "../../src/modules/gutters/canvas/scene";
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../../src/modules/gutters/geometry";

export const MARK_R = dt.dsR + dt.nodeR, FONT = 13;
type Size = { w: number; h: number };
const cover = { t: 100, r: 0, b: 150, l: 0 }, g = space[8], e = (x: number) => (x > 0 ? x + space[4] : 0);
const lenOf = (x: DrawnDownspout, r: DrawnRun["attrs"]) => { const ft = dsLabelFt(x, r); return ft > 0 ? fmtLen(ft * 12) : undefined; };
export const sceneOf = (d: Drawing, view: View, s: Size, more: Partial<SceneOpts> = {}) => buildScene(d, {
  view, viewport: s, clear: cover, fontSize: FONT, padX: space[1], gap: dt.labelGap, apart: space[4], faceOff: dt.runW * 2, dsPad: MARK_R, lenWithStory: true, brief: true, selected: null,
  dsLenText: lenOf, dsText: (n) => `D${n}`, outletText: (n) => `O${n}`, storyText: (n) => `эт ${n}`, runText: (n, len) => `№ ${n} · ${len}`, cornerText: (_k, _s, a) => `${a}°`, ...more,
});
export const fitIn = (d: Drawing, s: Size, more: Partial<FitIn> = {}): FitIn => ({
  drawing: d, size: s, turn: 0, insets: { t: e(cover.t) + g, r: g, b: e(cover.b) + g, l: g }, compass: { x0: s.w - 113, y0: 108, x1: s.w - 12, y1: 152 } /* «3D» and the compass in one row */, more: [], words: true, dsR: MARK_R, font: FONT,
  scene: (x, v, z, turn) => sceneOf(x, v, z, { turn, rough: true }),
  lenW: (r) => textWidth(fmtLen(runLengthIn(r)) + (Number(r.attrs.story) > 1 ? ` · эт ${r.attrs.story}` : ""), FONT, space[1]),
  dsW: (x, r, no) => { const len = lenOf(x, r.attrs); return len ? textWidth(`${no} · ${len}`, FONT, dt.labelGap) : undefined; },
  ...more,
});
export const fitOf = (d: Drawing, s: Size, more: Partial<FitIn> = {}) => fitDrawing(fitIn(d, s, more));
