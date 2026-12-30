/**
 * The elbows of a downspout in volume (#5149, 24.12.2026). A SCHEME: the drawing holds how many elbows and offsets a downspout has (its own or the
 * company's — `fittingsOf`), not where they are. Drawn as they are hung: the last elbow at the bottom turns the water off the wall, the others at the
 * top bring the pipe from the gutter under the roof's overhang to the wall (#5536): one turns it in, one down. Into a drain (#5457) every elbow is at the top and the offset is at the bottom: the pipe goes straight down into it. A little over their real size, or a phone shows a dot. Inches. Pure.
 */
import type { P } from "../geometry";
import type { Part } from "./house";
import type { P3 } from "./roof";
import { FASCIA_IN } from "./overhang";

/** an outlet's stub under the gutter */
export const OUTLET_IN = 12;
/** one elbow: so much down, so much out at the bottom; an offset — so much out */
const DROP = 11, KICK = 15, STEP = 9;
/** the pipe stands off the wall */
const OFF_WALL = 2;

/** the pipe comes out under the board of the roof's edge, then goes in, as much down as in */
const CLEAR = FASCIA_IN + 2;

interface Fittings { elbows: number; offsets: number; drain?: boolean }
/** the elbows at the top: all but the one that turns the water off at the bottom */
export const elbowsUp = (n: Fittings) => n.elbows - (n.elbows > 0 && !n.drain ? 1 : 0);

/** the pipe with its elbows. `from` — its outlet in the gutter, `wall` — the wall there, `out` — away from the house, `bottom` — the height it ends at */
export function pipeOf(own: { id: string; story: number; off?: true }, from: P3, wall: P, out: P, bottom: number, n: Fittings): Part[] {
  if (!n.elbows && !n.offsets) return [{ kind: "ds", ...own, pts: [from, [from[0], from[1], bottom]] }];
  const parts: Part[] = [];
  const elbow = (...pts: P3[]) => pts.slice(1).forEach((q, i) => parts.push({ kind: "elbow", of: own.id, pts: [pts[i]!, q] }));
  const low = n.elbows > 0 && !n.drain, top = elbowsUp(n);
  // a low drop has no room for full-size elbows
  const d = DROP * Math.min(1, (from[2] - bottom) / ((top + n.offsets * 2 + 3) * DROP * 1.5));
  let p = from;
  const by = (z: number, o = 0): P3 => [p[0] + out[0] * o, p[1] + out[1] * o, p[2] - z];
  const pipeTo = (q: P3) => { if (p[2] - q[2] > 1) parts.push({ kind: "ds", ...own, pts: [p, q] }); p = q; };
  if (top > 0) {
    const x = wall[0] + out[0] * OFF_WALL, y = wall[1] + out[1] * OFF_WALL, lean = Math.hypot(x - p[0], y - p[1]);
    // a low drop: all of it closer together
    const k = Math.min(1, (from[2] - bottom) / ((CLEAR + lean + DROP * 0.5) * 2));
    // one elbow alone turns it down at the wall: straight to it from the outlet, under the board
    const bend: P3 = top > 1 ? [p[0], p[1], p[2] - CLEAR * k] : p, on: P3 = [x, y, p[2] - (top > 1 ? CLEAR + lean : CLEAR * 2.4 + lean * 0.4) * k], end: P3 = [x, y, on[2] - DROP * 0.5 * k];
    if (top > 1) {
      // the two meet half way: a piece of pipe between them is a dot on a phone
      const mid: P3 = [(bend[0] + on[0]) / 2, (bend[1] + on[1]) / 2, (bend[2] + on[2]) / 2];
      elbow(p, bend, mid);
      elbow(mid, on, end);
    } else elbow(p, on, end);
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
