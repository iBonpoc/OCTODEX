/**
 * The mark of a downspout by its kind (#4157, founder 10.12: «пусть они будут отмечены так же, как и значки — или круглые, или
 * квадратные, или круглые с рёбрами, или квадратные с рёбрами»; variant Б′ by design- and crm-review): a rounded square for a
 * rectangular downspout, a disc for a round one; ribs — two strokes inside it. Since #5521 the mark is small and «D1» stands beside it (the
 * founder 28.12: «сильно большой значок… получается какое-то пятно»): its size is `drawSign.ds`, px on the screen. Pure: the canvas draws
 * the path, the PDF drawing (view/blueprint.ts) the same outline from its own primitives.
 */
import { drawing } from "@octo/design-tokens";
import { dsKindOfDs, type DsKindKey } from "./attrs";

export type DsMarkKind = DsKindKey;
/** #495 а PR-2: a chain (`chain`) has its own mark whatever pipe is stored under it */
export const dsMarkKind = (shape: string | undefined, style: string | undefined, chain?: true): DsMarkKind => dsKindOfDs({ shape: shape ?? "rect", ...(style ? { dsStyle: style } : {}), ...(chain ? { chain } : {}) }).key;

/** the PAPER's own proportions (view/blueprint.ts): an outlet alone is this part of the mark; half the side of the square, of its radius */
export const OUTLET = 0.6;
export const SQUARE = 0.95;
/** the square's corner on the canvas, of its side (never more than 2 px) */
const SQUARE_ROUND = 0.18;

/** the PDF drawing (black on paper, the name beside the mark): a ribbed square has two ribs inside, as the icon `dsRectRibbed` —
 *  at this part of the half side across, this part along; a ribbed disc — short ticks out of the circle, this many, this long of r */
export const PRINT_RIB_AT = 0.5;
export const PRINT_RIB_HALF = 0.75;
export const PRINT_TEETH = 8;
export const PRINT_TOOTH = 1.4;

/** #495 а PR-2 (П49): a rain chain — an upright capsule (a link of the chain, as the icon `dsChain`): this part of the radius across, this
 *  part along. On paper (view/blueprint.ts) — the disc and a small link over and under it, of `PRINT_LINK` of r */
export const CHAIN_HALF_W = 0.78;
export const CHAIN_HALF_H = 1.12;
export const PRINT_LINK = 0.4;

const n = (v: number) => Math.round(v * 100) / 100;

export const isSquare = (k: DsMarkKind) => k === "rectPlain" || k === "rectRibbed";
export const isRibbed = (k: DsMarkKind) => k === "rectRibbed" || k === "roundRibbed";

/** the outline of the mark in a square `size` across round (cx, cy): a square for a rectangular downspout, a disc for a round one, a capsule for a chain */
export function dsMarkPath(kind: DsMarkKind, cx: number, cy: number, size: number): string {
  const r = size / 2;
  if (kind === "chain") {
    // two half-circles joined by the straight sides, clockwise from the top of the right side
    const w = r * CHAIN_HALF_W, h = r * CHAIN_HALF_H - w;
    return `M${n(cx + w)} ${n(cy - h)}V${n(cy + h)}a${n(w)} ${n(w)} 0 0 1 ${n(-2 * w)} 0V${n(cy - h)}a${n(w)} ${n(w)} 0 0 1 ${n(2 * w)} 0Z`;
  }
  if (!isSquare(kind)) return `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
  const q = Math.min(2, size * SQUARE_ROUND), side = size - 2 * q;
  return `M${n(cx - r + q)} ${n(cy - r)}h${n(side)}a${n(q)} ${n(q)} 0 0 1 ${n(q)} ${n(q)}v${n(side)}a${n(q)} ${n(q)} 0 0 1 ${n(-q)} ${n(q)}h${n(-side)}a${n(q)} ${n(q)} 0 0 1 ${n(-q)} ${n(-q)}v${n(-side)}a${n(q)} ${n(q)} 0 0 1 ${n(q)} ${n(-q)}Z`;
}
/** the ribs of a corrugated one — two strokes inside the mark; a mark this small says its shape only */
export const RIBS_FROM = 7;
export const dsRibsPath = (kind: DsMarkKind, cx: number, cy: number, size: number): string =>
  isRibbed(kind) && size > RIBS_FROM ? [-1, 1].map((k) => `M${n(cx + k * size * 0.165)} ${n(cy - size * 0.31)}v${n(size * 0.62)}`).join("") : "";

/** the ticks of a gutter guard in 3D (three/; the plan and the paper draw a mesh — canvas/signShapes.ts): across a line on the screen, `share` of it from its start (DS §19а, `drawing.guardTick*`) */
export function guardTicks(a: readonly [number, number], b: readonly [number, number], share = 1): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  if (!(share > 0) || !(L > 0)) return "";
  const ux = dx / L, uy = dy / L, h = drawing.guardTickLen / 2;
  let d = "";
  for (let s = drawing.guardTickStep / 2; s < L * share; s += drawing.guardTickStep) {
    const x = a[0] + ux * s, y = a[1] + uy * s;
    d += `M${(x - uy * h).toFixed(1)} ${(y + ux * h).toFixed(1)}L${(x + uy * h).toFixed(1)} ${(y - ux * h).toFixed(1)}`;
  }
  return d;
}
