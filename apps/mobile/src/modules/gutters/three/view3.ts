/**
 * Looking at the house from outside (#5149): the turn, the tilt and what covers what. No perspective: equal lengths stay equal, as on the
 * drawing. Pure.
 */
import { houseInk } from "@octo/design-tokens";
import type { P3 } from "./roof";
import { STORY_IN, type Part } from "./house";

/** `turn` — the house about its own upright axis; `tilt` — 90° straight from above, 0 — from the ground; radians. `zoom` 1 — the whole house;
 *  `dx`, `dy` — moved on the screen, px */
export interface Look { turn: number; tilt: number; zoom: number; dx: number; dy: number }
export const TILT_MIN = (8 * Math.PI) / 180;
export const TILT_MAX = Math.PI / 2;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 6;
/** a swipe across this many px is half a turn */
const HALF_TURN_PX = 360;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const FIRST_TILT = (35 * Math.PI) / 180;
/** the first look: the side that is at the bottom of the drawing in front, a little from the right, from above */
export const firstLook = (canvasTurn = 0): Look => ({ turn: -canvasTurn - Math.PI / 6, tilt: FIRST_TILT, zoom: 1, dx: 0, dy: 0 });

/** looked at as at first — there is nothing to put back */
export const sameLook = (a: Look, b: Look) => Math.abs(a.turn - b.turn) + Math.abs(a.tilt - b.tilt) + Math.abs(a.zoom - b.zoom) < 1e-3 && Math.hypot(a.dx - b.dx, a.dy - b.dy) < 0.5;

/** a finger moved by dx, dy: the side facing us follows it — right goes right, down goes down (the founder: «я кручу, он в другую сторону крутится») */
export const turned = (l: Look, dx: number, dy: number): Look => ({
  ...l,
  turn: l.turn + (dx / HALF_TURN_PX) * Math.PI,
  tilt: clamp(l.tilt + (dy / HALF_TURN_PX) * Math.PI, TILT_MIN, TILT_MAX),
});
/** `fx`, `fy` — where the fingers are, from the middle of the picture: that place stays under them */
export function zoomed(l: Look, by: number, fx = 0, fy = 0): Look {
  const zoom = clamp(l.zoom * by, ZOOM_MIN, ZOOM_MAX);
  const k = zoom / l.zoom;
  return { ...l, zoom, dx: fx - (fx - l.dx) * k, dy: fy - (fy - l.dy) * k };
}
export const moved = (l: Look, dx: number, dy: number): Look => ({ ...l, dx: l.dx + dx, dy: l.dy + dy });

export interface Lens { mid: P3; /** px per inch at zoom 1 */ k: number; w: number; h: number }

/** the whole house in the picture from every side, as large as that lets it: it turns about the middle of the circle round its plan, so turning never
 *  changes its size nor cuts it. `w`, `h` — the free part of the screen, `pad` — off its edges */
export function lensFor(parts: readonly Part[], w: number, h: number, pad: number): Lens {
  const all = parts.flatMap((p) => p.pts), zs = all.map((p) => p[2]);
  if (!all.length) return { mid: [0, 0, 0], k: 1, w, h };
  const span = (i: 0 | 1) => all.reduce(([lo, hi], p) => [Math.min(lo, p[i]), Math.max(hi, p[i])] as [number, number], [Infinity, -Infinity] as [number, number]);
  const [x0, x1] = span(0), [y0, y1] = span(1), low = Math.min(...zs), high = Math.max(...zs);
  let x = (x0 + x1) / 2, y = (y0 + y1) / 2, far = all[0]!, R = 0;
  const reach = () => { R = 0; for (const p of all) { const r = Math.hypot(p[0] - x, p[1] - y); if (r > R) { R = r; far = p; } } };
  reach();
  // the middle walks to the farthest point by ever smaller steps (Bădoiu – Clarkson)
  for (let i = 2; i < 300; i++) { x += (far[0] - x) / i; y += (far[1] - y) / i; reach(); }
  // up the screen: from above it is its circle, at the first tilt — the circle lying down and the height
  const tall = Math.max(2 * R, 2 * R * Math.sin(FIRST_TILT) + (high - low) * Math.cos(FIRST_TILT));
  return { mid: [x, y, (low + high) / 2], k: Math.max(0.001, Math.min((w - 2 * pad) / Math.max(2 * R, 1), (h - 2 * pad) / Math.max(tall, 1))), w, h };
}
/** the same look with what is seen in the middle of the free place; aside — no farther than `pad`, or a turn would cut it */
export function centred(parts: readonly Part[], l: Look, lens: Lens, pad: number): Look {
  const at = parts.flatMap((p) => p.pts.map((v) => project(v, l, lens)));
  if (!at.length) return l;
  const mid = (i: 0 | 1) => (at.reduce((m, p) => Math.min(m, p[i]), Infinity) + at.reduce((m, p) => Math.max(m, p[i]), -Infinity)) / 2;
  return { ...l, dx: l.dx + clamp(lens.w / 2 - mid(0), -pad, pad), dy: l.dy + lens.h / 2 - mid(1) };
}

export function project(p: P3, l: Look, lens: Lens): [number, number] {
  const x = p[0] - lens.mid[0], y = p[1] - lens.mid[1], z = p[2] - lens.mid[2];
  const c = Math.cos(l.turn), s = Math.sin(l.turn);
  const X = x * c - y * s, Y = x * s + y * c;
  const k = lens.k * l.zoom;
  return [lens.w / 2 + l.dx + X * k, lens.h / 2 + l.dy - (z * Math.cos(l.tilt) + Y * Math.sin(l.tilt)) * k];
}
/** from the house to the eye, in the house's own directions */
export function toEye(l: Look): P3 {
  const Y = -Math.cos(l.tilt), c = Math.cos(l.turn), s = Math.sin(l.turn);
  return [Y * s, Y * c, Math.sin(l.tilt)];
}

/** the parts cut so that they can be put in order from any side: what is behind a plane, the plane, what is before it */
export interface Tree { n: P3; d: number; on: Part[]; front: Tree | null; back: Tree | null }
const NEAR = 0.05;

function planeOf(pts: readonly P3[]): { n: P3; d: number } | null {
  if (pts.length < 3) return null;
  let n: P3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])];
  }
  const L = Math.hypot(...n);
  if (L < 1e-6) return null;
  n = [n[0] / L, n[1] / L, n[2] / L];
  const p = pts[0]!;
  return { n, d: n[0] * p[0] + n[1] * p[1] + n[2] * p[2] };
}
export const normalOf = (pts: readonly P3[]): P3 => planeOf(pts)?.n ?? [0, 0, 1];

function cut(part: Part, n: P3, d: number): { front: Part | null; back: Part | null; on: boolean } {
  const h = part.pts.map((p) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - d);
  if (h.every((x) => Math.abs(x) <= NEAR)) return { front: null, back: null, on: true };
  if (h.every((x) => x >= -NEAR)) return { front: part, back: null, on: false };
  if (h.every((x) => x <= NEAR)) return { front: null, back: part, on: false };
  const F: P3[] = [], B: P3[] = [];
  const line = part.pts.length === 2;
  part.pts.forEach((p, i) => {
    if (h[i]! >= -NEAR) F.push(p);
    if (h[i]! <= NEAR) B.push(p);
    const j = (i + 1) % part.pts.length;
    if (line && i === 1) return;
    if ((h[i]! > NEAR && h[j]! < -NEAR) || (h[i]! < -NEAR && h[j]! > NEAR)) {
      const q = part.pts[j]!, t = h[i]! / (h[i]! - h[j]!);
      const m: P3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      F.push(m);
      B.push(m);
    }
  });
  const least = line ? 2 : 3;
  return { front: F.length >= least ? { ...part, pts: F } : null, back: B.length >= least ? { ...part, pts: B } : null, on: false };
}

/** a wall of two storeys and more in two pieces: the upper one has a tone of its own */
export const byStorey = (parts: readonly Part[]): Part[] => parts.flatMap((p) => {
  if (p.kind !== "wall" || p.story < 2) return [p];
  const { front, back } = cut(p, [0, 0, 1], STORY_IN);
  return [...(back ? [back] : []), ...(front ? [{ ...front, upper: true as const } as Part] : [])];
});

export function treeOf(parts: readonly Part[]): Tree | null {
  if (!parts.length) return null;
  // a face makes the plane; only lines left — a plane through the first line's end, upright across it: lines do not hide each other
  const i = parts.findIndex((p) => planeOf(p.pts));
  if (i < 0) return { n: [0, 0, 1], d: 0, on: [...parts], front: null, back: null };
  const { n, d } = planeOf(parts[i]!.pts)!;
  const on: Part[] = [], front: Part[] = [], back: Part[] = [];
  parts.forEach((p, j) => {
    if (j === i) return void on.push(p);
    const c = cut(p, n, d);
    if (c.on) on.push(p);
    if (c.front) front.push(c.front);
    if (c.back) back.push(c.back);
  });
  return { n, d, on, front: treeOf(front), back: treeOf(back) };
}

/** the farthest first: each next one is painted over what it covers */
export function farToNear(t: Tree | null, eye: P3, out: Part[] = []): Part[] {
  if (!t) return out;
  const facing = t.n[0] * eye[0] + t.n[1] * eye[1] + t.n[2] * eye[2] >= 0;
  farToNear(facing ? t.back : t.front, eye, out);
  out.push(...t.on);
  return farToNear(facing ? t.front : t.back, eye, out);
}

/** a point inside an outline on the screen */
const within = (q: readonly (readonly [number, number])[], x: number, y: number) => {
  let inside = false;
  for (let j = 0, k = q.length - 1; j < q.length; k = j++) {
    const [ax, ay] = q[j]!, [bx, by] = q[k]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

/** what is under a finger: a downspout first, then a gutter — each within `reach` px and not behind a wall; else the gutter of the wall there.
 *  `order` — far to near. Null — the roof, a wall with no gutter or the ground. */
export interface Picked { kind: "gutter" | "ds"; id: string }
export function pickAt(order: readonly Part[], l: Look, lens: Lens, x: number, y: number, reach: number): Picked | null {
  let ds: Picked | null = null, gutter: Picked | null = null, dsD = reach, gD = reach, wall: Picked | null = null;
  for (let i = order.length - 1; i >= 0; i--) {
    const p = order[i]!;
    if (p.kind === "edge") continue;
    const q = p.pts.map((v) => project(v, l, lens));
    if ("id" in p || p.kind === "elbow" || p.kind === "outlet") {
      const id = "id" in p ? p.id : p.of, isDs = p.kind !== "gutter";
      const [a, b] = q as [[number, number], [number, number]];
      const ux = b[0] - a[0], uy = b[1] - a[1], L = ux * ux + uy * uy;
      const t = L ? clamp(((x - a[0]) * ux + (y - a[1]) * uy) / L, 0, 1) : 0;
      const d = Math.hypot(a[0] + ux * t - x, a[1] + uy * t - y);
      if (isDs ? d < dsD : d < gD) isDs ? ((ds = { kind: "ds", id }), (dsD = d)) : ((gutter = { kind: "gutter", id }), (gD = d));
      continue;
    }
    if (!within(q, x, y)) continue;
    if ((p.kind === "wall" || p.kind === "eave") && p.run) wall ??= { kind: "gutter", id: p.run };
    if ((p.kind === "wall" || p.kind === "eave") && p.thin) continue; // seen through
    break; // what is behind this face is not seen
  }
  return ds ?? gutter ?? wall;
}

/** the colour of a face: the ground of the screen with some of the ink (`houseInk`), more or less by the light */
export const faceColor = (name: "dark" | "light", kind: "wall" | "upper" | "roof", ground: string, ink: string, shade: number) => {
  const [lit, dim] = houseInk[name][kind];
  return mix(ground, ink, lit + (dim - lit) * shade);
};

/** a colour between two of the theme's (#RRGGBB): one opaque colour — a see-through layer over a cut face showed every cut */
export function mix(a: string, b: string, k: number): string {
  const at = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * k).toString(16).padStart(2, "0")).join("")}`;
}

const lum = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
/** WCAG's contrast of two colours, 1 … 21 */
export function contrast(a: string, b: string): number { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** what a house stands before: the colour as pale as it can be and still 3 : 1 to the ground and to every face it is seen through */
export function paleInk(name: "dark" | "light", color: string, ground: string, ink: string): string {
  const faces = [ground, ...(["wall", "upper", "roof"] as const).flatMap((k) => [0, 1].map((s) => faceColor(name, k, ground, ink, s)))];
  for (let k = 0.5; k < 1; k += 0.05) { const c = mix(ground, color, k); if (faces.every((f) => contrast(c, f) >= 3)) return c; }
  return color;
}

/** how much of the ink goes into a face, 0 (lit) … 1: the light stands still with the house, so its sides differ and stay the same while it turns */
export function shadeOf(pts: readonly P3[], eye: P3): number {
  let n = normalOf(pts);
  if (n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] < 0) n = [-n[0], -n[1], -n[2]];
  const lit = n[0] * -0.42 + n[1] * -0.62 + n[2] * 0.66;
  return clamp((1 - lit) / 2, 0, 1);
}

/** the pieces of the gutters, pipes and elbows that a wall or a roof painted later covers, on the screen: looked at every `step` px; `thin` — only walls with
 *  no house behind them cover it: seen as if they were glass. `order` — far to near */
export interface Behind { kind: "gutter" | "ds" | "elbow" | "outlet"; id: string; off?: true; thin?: true; a: [number, number]; b: [number, number] }
export function behindOf(order: readonly Part[], l: Look, lens: Lens, step: number): Behind[] {
  const out: Behind[] = [];
  const faces: { x0: number; y0: number; x1: number; y1: number; q: [number, number][]; thin: boolean }[] = [];
  /** 0 — seen, 1 — behind such a wall, 2 — behind a house */
  const covered = (x: number, y: number): 0 | 1 | 2 => {
    let by: 0 | 1 = 0;
    for (const f of faces) {
      if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1 || (by && f.thin) || !within(f.q, x, y)) continue;
      if (!f.thin) return 2;
      by = 1;
    }
    return by;
  };
  const joined = (p: Behind, q: Behind) => p.kind === q.kind && p.id === q.id && p.thin === q.thin && p.kind !== "elbow";
  // near to far: the faces met so far are those painted over this piece
  for (let i = order.length - 1; i >= 0; i--) {
    const p = order[i]!;
    if (p.kind === "wall" || p.kind === "roof" || p.kind === "eave") {
      const q = p.pts.map((v) => project(v, l, lens)), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]);
      faces.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), q, thin: p.kind !== "roof" && !!p.thin });
    }
    if (p.kind !== "gutter" && p.kind !== "ds" && p.kind !== "elbow" && p.kind !== "outlet") continue;
    const own = "id" in p ? { id: p.id, ...(p.off ? { off: true as const } : {}) } : { id: p.of };
    const a = project(p.pts[0]!, l, lens), b = project(p.pts[1]!, l, lens);
    const n = Math.max(1, Math.min(60, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)));
    const at = (k: number): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    let from = 0, was: 0 | 1 | 2 = 0;
    for (let k = 0; k <= n; k++) {
      const m = at(k + 0.5), now = k < n ? covered(m[0], m[1]) : 0;
      if (now === was) continue;
      if (was) out.push({ kind: p.kind, ...own, ...(was === 1 ? { thin: true as const } : {}), a: at(from), b: at(k) });
      from = k;
      was = now;
    }
  }
  // a gutter is cut where the planes of the house cross it: its pieces are one line again, or its dashes would start anew at every cut
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const p = out[i]!, q = out[j]!;
    if (!joined(p, q)) continue;
    const ends = ([["a", "b"], ["b", "a"], ["a", "a"], ["b", "b"]] as const).find(([x, y]) => Math.hypot(p[x][0] - q[y][0], p[x][1] - q[y][1]) < 1);
    if (!ends) continue;
    out[i] = { ...p, a: p[ends[0] === "a" ? "b" : "a"], b: q[ends[1] === "a" ? "b" : "a"] };
    out.splice(j, 1);
    j = i;
  }
  return out;
}

/** the points not covered by a face painted later: which end caps say their letter, where a storey's word stands. `order` — far to near */
export function seenAt(order: readonly Part[], l: Look, lens: Lens): (p: Part) => boolean {
  const at = new Map(order.map((p, i) => [p, i]));
  const drawn = new Map<Part, [number, number][]>(), on = (f: Part) => { const was = drawn.get(f) ?? f.pts.map((v) => project(v, l, lens)); drawn.set(f, was); return was; };
  return (p) => {
    const m = p.pts[0]!, n = p.pts[p.pts.length - 1]!, [x, y] = project([(m[0] + n[0]) / 2, (m[1] + n[1]) / 2, (m[2] + n[2]) / 2], l, lens);
    return !order.slice((at.get(p) ?? 0) + 1).some((f) => (f.kind === "wall" || f.kind === "roof" || f.kind === "eave") && within(on(f), x, y));
  };
}

/** the first look at a house: as `firstLook`, or turned to where more of the downspouts and gutters are before it (the founder 24.12: «Не видно даунспоты
 *  на 3д»); no better than that one — that one, the bottom of the drawing in front */
export function bestLook(parts: readonly Part[], canvasTurn = 0): Look {
  const home = firstLook(canvasTurn), lens = lensFor(parts, 400, 400, 0), tree = treeOf(parts);
  const long = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
  const total = (l: Look) => {
    const order = farToNear(tree, toEye(l)), all = new Map<string, number>(), hid = new Map<string, number>();
    const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    for (const p of order) if (p.kind === "gutter" || p.kind === "ds") add(all, `${p.kind}:${p.id}`, long(project(p.pts[0]!, l, lens), project(p.pts[1]!, l, lens)));
    for (const b of behindOf(order, l, lens, 8)) if (!b.thin && (b.kind === "gutter" || b.kind === "ds")) add(hid, `${b.kind}:${b.id}`, long(b.a, b.b));
    // a downspout counts twice a gutter: it is the one that hides whole
    return [...all].reduce((s, [k, v]) => s + (v > 0 ? 1 - (hid.get(k) ?? 0) / v : 0) * (k.startsWith("ds:") ? 2 : 1), 0);
  };
  let best = home, most = total(home) + 0.5;
  for (const by of [Math.PI / 3, Math.PI, (4 * Math.PI) / 3]) {
    const l = { ...home, turn: home.turn + by }, n = total(l);
    if (n > most) { best = l; most = n; }
  }
  return best;
}

/** the shadow on the ground: every wall and slope laid down away from the light (`shadeOf`), short — a sign that the house stands, not a time of day */
const SHADOW = [0.22, 0.32] as const;
export const shadowOf = (parts: readonly Part[]): P3[][] =>
  parts.filter((p) => p.kind === "wall" || p.kind === "roof" || p.kind === "eave").map((p) => p.pts.map(([x, y, z]): P3 => [x + z * SHADOW[0], y + z * SHADOW[1], 0]));
