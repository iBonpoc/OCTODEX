/**
 * The marks of the house as they are painted (#5478): each is a path with its look and its place on the screen. While a finger turns the house, those of
 * one look are ONE path — a phone draws a frame by the number of its paths, and a house has some 150 of them. Only what no other look lies between is joined,
 * so the picture is the same. Pure.
 */
type P2 = readonly [number, number];
export type Box = [x0: number, y0: number, x1: number, y1: number];
export interface Mark {
  id?: string; d: string;
  /** none — not filled / not stroked */
  fill?: string; stroke?: string; w: number; cap?: "round" | "butt"; dash?: readonly [number, number];
  /** where it lies, its line's width counted */
  box: Box;
}

const at = (p: P2) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
export function boxOf(pts: readonly P2[], pad: number): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
}
/** a face, its corners always the same way round: two faces of one path that lie on each other are filled, not cut out */
export function facePath(pts: readonly P2[]): string {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; s += p[0] * q[1] - q[0] * p[1]; }
  return `M${(s < 0 ? [...pts].reverse() : pts).map(at).join("L")}Z`;
}
export const linePath = (pts: readonly P2[]): string => `M${pts.map(at).join("L")}`;

/** the dashes of a path of straight pieces («M x y L x y …»), each its own piece: joined with others they start where they did */
export function dashes(d: string, [on, off]: readonly [number, number]): string {
  let out = "";
  for (const piece of d.split("M")) {
    if (!piece) continue;
    const pts = piece.split("L").map((x) => x.trim().split(" ").map(Number) as unknown as P2);
    let s = 0; // along the whole piece
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), end = s + L;
      if (!L) continue;
      const p = (x: number): P2 => [a[0] + ((b[0] - a[0]) * (x - s)) / L, a[1] + ((b[1] - a[1]) * (x - s)) / L];
      for (let k = Math.floor(s / (on + off)); k * (on + off) < end; k++) {
        const from = Math.max(s, k * (on + off)), to = Math.min(end, k * (on + off) + on);
        if (to > from) out += linePath([p(from), p(to)]);
      }
      s = end;
    }
  }
  return out;
}

const meets = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** the same picture with as few paths as it can be: a mark goes to the nearest one of its look before it, unless a mark painted between them lies under it */
export function joined(marks: readonly Mark[]): Mark[] {
  const out: { look: string; m: Mark; all: Box[]; parts: string[] }[] = [];
  for (const x of marks) {
    const m = x.dash ? { ...x, d: dashes(x.d, x.dash), dash: undefined } : x, look = `${m.fill}|${m.stroke}|${m.w}|${m.cap}`;
    let to: (typeof out)[number] | undefined;
    for (let i = out.length - 1; i >= 0; i--) {
      const g = out[i]!;
      if (g.look === look) { to = g; break; }
      if (meets(g.m.box, m.box) && g.all.some((b) => meets(b, m.box))) break;
    }
    if (!to) { out.push({ look, m: { ...m, id: undefined }, all: [m.box], parts: [m.d] }); continue; }
    to.all.push(m.box);
    to.parts.push(m.d);
    const b = to.m.box;
    to.m.box = [Math.min(b[0], m.box[0]), Math.min(b[1], m.box[1]), Math.max(b[2], m.box[2]), Math.max(b[3], m.box[3])];
  }
  return out.map((g) => ({ ...g.m, d: g.parts.join("") }));
}
