/**
 * The elbows of a downspout in volume (#5149, 24.12.2026). A SCHEME: the drawing holds how many elbows and offsets a downspout has (its own or the
 * company's — `fittingsOf`), not where they are. Drawn as they are hung: the last elbow at the bottom turns the water off the wall, the others at the
 * top bring the pipe from the gutter to the wall. Into a drain (#5457) every elbow is at the top and the offset is at the bottom: the pipe goes straight down into it. A little over their real size, or a phone shows a dot. Inches. Pure.
 */
import type { P } from "../geometry";
import type { Part } from "./house";
import type { P3 } from "./roof";

/** an outlet's stub under the gutter */
export const OUTLET_IN = 12;
/** one elbow: so much down, so much out at the bottom; an offset — so much out */
const DROP = 11, KICK = 15, STEP = 9;
/** the pipe stands off the wall */
const OFF_WALL = 2;

/** the pipe with its elbows. `from` — its outlet in the gutter, `wall` — the wall there, `out` — away from the house, `bottom` — the height it ends at */
export function pipeOf(own: { id: string; story: number; off?: true }, from: P3, wall: P, out: P, bottom: number, n: { elbows: number; offsets: number; drain?: boolean }): Part[] {
  if (!n.elbows && !n.offsets) return [{ kind: "ds", ...own, pts: [from, [from[0], from[1], bottom]] }];
  const parts: Part[] = [];
  const elbow = (...pts: P3[]) => pts.slice(1).forEach((q, i) => parts.push({ kind: "elbow", of: own.id, pts: [pts[i]!, q] }));
  const low = n.elbows > 0 && !n.drain, top = n.elbows - (low ? 1 : 0);
  // a low drop has no room for full-size elbows
  const d = DROP * Math.min(1, (from[2] - bottom) / ((top + n.offsets * 2 + 3) * DROP * 1.5));
  let p = from;
  const by = (z: number, o = 0): P3 => [p[0] + out[0] * o, p[1] + out[1] * o, p[2] - z];
  const pipeTo = (q: P3) => { if (p[2] - q[2] > 1) parts.push({ kind: "ds", ...own, pts: [p, q] }); p = q; };
  if (top > 0) {
    const on: P3 = [wall[0] + out[0] * OFF_WALL, wall[1] + out[1] * OFF_WALL, from[2] - d * 1.6], end: P3 = [on[0], on[1], on[2] - d * 0.5];
    elbow(p, by(d * 0.5), on, end);
    p = end;
  }
  // more than two at the top: under it, one by one
  for (let i = 2; i < top; i++) { pipeTo(by(d * 0.8)); const q = by(d * 0.8); elbow(p, q); p = q; }
  // an offset steps the pipe out; into a drain — just above it
  if (n.drain && n.offsets) pipeTo([p[0], p[1], bottom + d * (n.offsets * 2 + 1)]);
  for (let i = 0; i < n.offsets; i++) { pipeTo(by(d)); const q = by(d, STEP); elbow(p, q); p = q; }
  if (low) {
    pipeTo([p[0], p[1], bottom + d * 1.5]);
    const bend = by(d * 0.5);
    elbow(p, bend, [bend[0] + out[0] * KICK, bend[1] + out[1] * KICK, bottom + d * 0.25]);
  } else pipeTo([p[0], p[1], bottom]);
  return parts;
}
