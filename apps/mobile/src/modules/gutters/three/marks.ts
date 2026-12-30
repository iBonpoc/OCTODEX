/** The house as marks on the screen (#5149, #5478): its shadow, its faces and parts far to near, and what is seen through it. Pure: the colours are given. */
import { drawing as dt, type ThemeColors, type ThemeName } from "@octo/design-tokens";
import { guardTicks } from "../canvas/dsMark";
import type { Part } from "./house";
import type { P3 } from "./roof";
import { boxOf, facePath, linePath, type Mark } from "./strokes";
import { faceColor, project, shadeOf, type Behind, type Lens, type Look } from "./view3";

const BEHIND_DASH = [dt.behindDash, dt.behindGap] as const;
const REMOVE_DASH = [dt.removeDash, dt.removeGap] as const;

/** the two stripes along a pipe of `w`, on the screen */
const stripes = (a: readonly number[], b: readonly number[], w: number) => {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, L = Math.hypot(dx, dy) || 1, o = w / 2 + dt.dsStripeGap + dt.dsStripeW / 2;
  return [-1, 1].map((s) => { const x = (-dy / L) * o * s, y = (dx / L) * o * s; return `M${(a[0]! + x).toFixed(1)} ${(a[1]! + y).toFixed(1)}L${(b[0]! + x).toFixed(1)} ${(b[1]! + y).toFixed(1)}`; }).join("");
};

export function houseMarks({ order, behind, shadow, look, lens, eye, c, name, line, far, dimmed }: {
  /** far to near */ order: readonly Part[]; behind: readonly Behind[]; shadow: readonly P3[][]; look: Look; lens: Lens; eye: P3; c: ThemeColors; name: ThemeName;
  /** the colour of a gutter's storey */ line: (id: string) => string; /** paler, seen through a house */ far: (color: string, thin: boolean) => string; /** something else is picked: a step back */ dimmed: (own: string, color: string) => string;
}): { ground: Mark[]; marks: Mark[]; behindMarks: Mark[]; throughMarks: Mark[] } {
  /** a line of the marks: its look, and how far off its points it is painted */
  const stroke = (id: string | undefined, d: string, pts: readonly (readonly [number, number])[], color: string, w: number, cap: Mark["cap"], dash?: Mark["dash"], reach = w / 2): Mark => ({ id, d, stroke: color, w, cap, dash, box: boxOf(pts, reach + 1) });
  const face = (pts: readonly (readonly [number, number])[], fill: string): Mark => ({ d: facePath(pts), fill, stroke: fill, w: 1, box: boxOf(pts, 2) });
  const part = c.drawing.part, px = (p: readonly [number, number, number]) => project([p[0], p[1], p[2]], look, lens), on2 = (pts: readonly (readonly [number, number, number])[]) => pts.map(px);
  const storeys = new Map(order.flatMap((p) => (p.kind === "gutter" || p.kind === "ds" ? [[p.id, p.story] as const] : [])));
  const ground = shadow.map((pts) => face(on2(pts), c.page));
  const marks: Mark[] = [];
  let was: Part | undefined;
  for (const p of order) {
    const q = on2(p.pts), last = marks[marks.length - 1];
    // neighbours in the order that look the same — the thin lines, the elbows of one downspout — are one path: a third fewer nodes to turn (h14)
    if (last && was && p.kind === was.kind && (p.kind === "edge" || (p.kind === "elbow" && p.of === (was as typeof p).of))) {
      const b = boxOf(q, last.w / 2 + 1);
      last.d += linePath(q);
      last.box = [Math.min(b[0], last.box[0]), Math.min(b[1], last.box[1]), Math.max(b[2], last.box[2]), Math.max(b[3], last.box[3])];
      continue;
    }
    was = p;
    if (p.kind === "edge") { marks.push(stroke(undefined, linePath(q), q, c.mut, dt.edgeW, "round")); continue; }
    if (p.kind === "wall" || p.kind === "roof" || p.kind === "eave") { marks.push(face(q, faceColor(name, p.kind === "wall" ? (p.upper ? "upper" : "wall") : "roof", c.bg, c.ink, shadeOf(p.pts, eye)))); continue; }
    // something picked: it alone is bright (with its elbows, its guard), the other parts step back
    const own = "id" in p ? p.id : p.of, ink = (color: string) => dimmed(own, color), [a, b] = q as [[number, number], [number, number]];
    if (p.kind === "guard") marks.push(stroke(`three-guard:${own}`, guardTicks(a, b), q, ink(part.guard), dt.guardTickW, undefined, undefined, dt.guardTickLen / 2 + dt.guardTickW));
    // a dot of a line's end: as wide as the line
    else if (p.kind === "corner") marks.push(stroke(`three-corner:${own}`, `${linePath([a])}l0.01 0`, [a], ink(part.fitting), dt.runWSel, "round"));
    else if (p.kind === "cap") {
      const to = px(p.to), L = Math.hypot(to[0] - a[0], to[1] - a[1]) || 1, r = dt.endCapLen / 2, n = [-((to[1] - a[1]) / L) * r, ((to[0] - a[0]) / L) * r] as const;
      const ends = [[a[0] - n[0], a[1] - n[1]], [a[0] + n[0], a[1] + n[1]]] as const;
      marks.push(stroke(`three-cap:${own}`, linePath(ends), ends, ink(line(own)), dt.endCapW, "round"));
    } else if (!("id" in p)) marks.push(stroke(`three-${p.kind}:${own}`, linePath(q), q, ink(part.fitting), dt.runWSel, "round"));
    else {
      const striped = p.kind === "ds" && p.story > 1 && !p.off;
      if (striped) marks.push(stroke(`three-stripe:${p.id}`, stripes(a, b, dt.runW), q, ink(line(own)), dt.dsStripeW, undefined, undefined, dt.runW / 2 + dt.dsStripeGap + dt.dsStripeW));
      marks.push(stroke(`three-${p.kind}:${p.id}`, linePath(q), q, ink(p.off ? part.remove : p.kind === "ds" ? part.ds : line(p.id)), p.kind === "gutter" ? dt.runWSel : dt.runW, striped || p.off ? "butt" : "round", p.off ? REMOVE_DASH : undefined));
    }
  }
  /** what a house stands before is seen through it: its own colour by a thin fine dash; what a wall alone does — as it is before it */
  const through = (thin: boolean) => behind.filter((b) => !!b.thin === thin).flatMap((b): Mark[] => {
    const q = [b.a, b.b], w = !thin ? dt.behindW : b.kind === "ds" ? dt.runW : dt.runWSel;
    const color = b.off ? part.remove : b.kind === "elbow" || b.kind === "outlet" ? part.fitting : b.kind === "ds" ? part.ds : line(b.id);
    return [
      ...(b.kind === "ds" && !b.off && (storeys.get(b.id) ?? 1) > 1 ? [stroke(undefined, stripes(b.a, b.b, w), q, dimmed(b.id, far(line(b.id), thin)), thin ? dt.dsStripeW : dt.edgeW, undefined, thin ? undefined : BEHIND_DASH, w / 2 + dt.dsStripeGap + dt.dsStripeW)] : []),
      stroke(`behind-${b.kind}:${b.id}`, linePath(q), q, dimmed(b.id, far(color, thin)), w, undefined, !thin ? BEHIND_DASH : b.off ? REMOVE_DASH : undefined),
    ];
  });
  return { ground, marks, behindMarks: through(false), throughMarks: through(true) };
}
