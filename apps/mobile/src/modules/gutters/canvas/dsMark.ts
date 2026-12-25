/**
 * The mark of a downspout by its kind (#4157, founder 10.12: «пусть они будут отмечены так же, как и значки — или круглые, или
 * квадратные, или круглые с рёбрами, или квадратные с рёбрами»; variant Б′ by design- and crm-review): a rounded square for a
 * rectangular downspout, a disc for a round one; ribs are the shape's own edge — notches on the sides of the square, teeth round the
 * disc (as the kind icons `dsRectRibbed` / `dsRoundRibbed`), not a dashed ring: the dash on the canvas is taken (a place to stick,
 * the splash of a corner, the face). The same size as the old disc (`DS_MARK_R`), so «D1» fits inside. Pure: the canvas draws the
 * path, the PDF drawing (view/blueprint.ts) the same outline from its own primitives.
 *
 * Every proportion is of the mark's radius (`drawing.dsR + drawing.nodeR`), no size of its own (rule 1).
 */
import { drawing } from "@octo/design-tokens";
import { dsKindOfDs, type DsKindKey } from "./attrs";

export type DsMarkKind = DsKindKey;
/** #495 а PR-2: a chain (`chain`) has its own mark whatever pipe is stored under it */
export const dsMarkKind = (shape: string | undefined, style: string | undefined, chain?: true): DsMarkKind => dsKindOfDs({ shape: shape ?? "rect", ...(style ? { dsStyle: style } : {}), ...(chain ? { chain } : {}) }).key;

/** an outlet only (#4160; leader's decision 11.12, design-review — variant (3)): the same shape, this part of the mark's radius, no number
 *  inside — its «O1» stands beside it in the canvas's own labels; small, as an outlet is a hole in the gutter, not a pipe down the wall */
export const OUTLET = 0.6;
/** half the side of the square: a little under the radius, so the square looks as big as the disc */
export const SQUARE = 0.95;
/** the square's corner radius, of its half side */
export const SQUARE_ROUND = 0.3;
/** a notch of a ribbed square: how deep, and half how tall, of its half side (one in the middle of the left and the right side) */
export const NOTCH_DEPTH = 0.28;
export const NOTCH_HALF = 0.28;
/** the teeth of a ribbed disc: how many, and how far out and in of the radius */
export const TEETH = 14;
export const TOOTH_OUT = 1.08;
export const TOOTH_IN = 0.9;

/** the PDF drawing (black on paper, the name beside the mark): a ribbed square has two ribs inside, as the icon `dsRectRibbed` —
 *  at this part of the half side across, this part along; a ribbed disc — short ticks out of the circle, this many, this long of r */
export const PRINT_RIB_AT = 0.5;
export const PRINT_RIB_HALF = 0.75;
export const PRINT_TEETH = 8;
export const PRINT_TOOTH = 1.4;

/** #495 а PR-2 (П49): a rain chain — an upright capsule (a link of the chain, as the icon `dsChain`): this part of the radius across, this
 *  part along; «D1» still fits inside. On paper (view/blueprint.ts) — the disc and a small link over and under it, of `PRINT_LINK` of r */
export const CHAIN_HALF_W = 0.78;
export const CHAIN_HALF_H = 1.12;
export const PRINT_LINK = 0.4;

const n = (v: number) => Math.round(v * 100) / 100;

export const isSquare = (k: DsMarkKind) => k === "rectPlain" || k === "rectRibbed";
export const isRibbed = (k: DsMarkKind) => k === "rectRibbed" || k === "roundRibbed";

/** the outline of a ribbed disc: points out and in in turn, starting at 3 o'clock */
export function teethPoints(cx: number, cy: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < TEETH * 2; k++) {
    const a = (Math.PI * k) / TEETH;
    const rr = r * (k % 2 ? TOOTH_IN : TOOTH_OUT);
    out.push([n(cx + rr * Math.cos(a)), n(cy + rr * Math.sin(a))]);
  }
  return out;
}

/**
 * The SVG path of the mark centred at (cx, cy) with the radius r. `alongX` — the gutter runs more across than up the screen: the notches
 * of a ribbed square go on the top and the bottom, the sides the gutter does not enter (on the left and the right the gutter's own line
 * filled them — the 820 shots of #4157, the crm-review's risk); a gutter up the screen — on the left and the right.
 * `more` — the same mark made wider by so many px on the left and on the right (#5149: «D9 · 20′» inside it): the ends keep the shape of the kind.
 */
export function dsMarkPath(kind: DsMarkKind, cx: number, cy: number, r: number, alongX = false, more: readonly [number, number] = [0, 0]): string {
  const [mL, mR] = more;
  if (kind === "roundPlain" && mL + mR > 0) return `M${n(cx - mL)} ${n(cy - r)}H${n(cx + mR)}a${n(r)} ${n(r)} 0 0 1 0 ${n(2 * r)}H${n(cx - mL)}a${n(r)} ${n(r)} 0 0 1 0 ${n(-2 * r)}Z`;
  if (kind === "roundPlain") return `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
  if (kind === "chain") {
    // two half-circles joined by the straight sides, clockwise from the top of the right side
    const w = r * CHAIN_HALF_W;
    const h = r * CHAIN_HALF_H - w;
    return `M${n(cx + w)} ${n(cy - h)}V${n(cy + h)}a${n(w)} ${n(w)} 0 0 1 ${n(-2 * w)} 0V${n(cy - h)}a${n(w)} ${n(w)} 0 0 1 ${n(2 * w)} 0Z`;
  }
  if (kind === "roundRibbed") return "M" + (mL + mR > 0 ? teethPoints(cx, cy, r).flatMap(([x, y]) => (Math.abs(x - cx) < 0.01 ? (y > cy ? [[n(x + mR), y], [n(x - mL), y]] : [[n(x - mL), y], [n(x + mR), y]]) : [[n(x + (x > cx ? mR : -mL)), y]])) : teethPoints(cx, cy, r)).map(([x, y]) => `${x} ${y}`).join("L") + "Z";
  const R = r * SQUARE;
  const q = R * SQUARE_ROUND;
  const [x0, x1, y0, y1] = [cx - R - mL, cx + R + mR, cy - R, cy + R];
  const rib = kind === "rectRibbed";
  const d = R * NOTCH_DEPTH;
  const h = R * NOTCH_HALF;
  // the notch stays on the mark when it stands aside of its point (a corner is there)
  const nx = Math.min(Math.max(cx, x0 + q + h), x1 - q - h);
  // clockwise from the top-left: top (→), right (↓), bottom (←), left (↑); a notch in the middle of a side goes inwards
  const top = rib && alongX ? `H${n(nx - h)}v${n(d)}h${n(2 * h)}v${n(-d)}` : "";
  const right = rib && !alongX ? `V${n(cy - h)}h${n(-d)}v${n(2 * h)}h${n(d)}` : "";
  const bottom = rib && alongX ? `H${n(nx + h)}v${n(-d)}h${n(-2 * h)}v${n(d)}` : "";
  const left = rib && !alongX ? `V${n(cy + h)}h${n(d)}v${n(-2 * h)}h${n(-d)}` : "";
  return (
    `M${n(x0 + q)} ${n(y0)}${top}H${n(x1 - q)}Q${n(x1)} ${n(y0)} ${n(x1)} ${n(y0 + q)}${right}V${n(y1 - q)}` +
    `Q${n(x1)} ${n(y1)} ${n(x1 - q)} ${n(y1)}${bottom}H${n(x0 + q)}Q${n(x0)} ${n(y1)} ${n(x0)} ${n(y1 - q)}${left}V${n(y0 + q)}` +
    `Q${n(x0)} ${n(y0)} ${n(x0 + q)} ${n(y0)}Z`
  );
}

/** the ticks of a gutter guard across a line on the screen, `share` of it from its start (DS §19а, `drawing.guardTick*`) */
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
