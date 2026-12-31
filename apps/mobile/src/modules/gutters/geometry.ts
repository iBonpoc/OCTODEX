import { dsStoryOf, type MeasurementInput, type MeasuredChain, type MeasuredCorner, type MeasuredDownspout, type MeasuredRun, type RunEnd } from "@octo/estimating-engine";
import { cornerTolDeg, deg1 } from "./canvas/cornerAngle";
import { openForCount } from "./canvas/undecided";
import type { Facade } from "./draw/facade";

/**
 * Geometry of the gutter drawing (docs/specs/33-gutters-module.md §3, П14.2 «модель замера»).
 * Pure functions, no React. Plan coordinates are integer inches, x east, y north (north up).
 * Each drawn line is one straight run; the typed length is the truth, the drawing is a sketch.
 */

export type P = [number, number];

export interface DrawnRun {
  id: string;
  a: P;
  b: P;
  /** typed length (tape or keypad) wins over the drawn length */
  lengthIn?: number;
  /** its length is read off the picture, not entered by hand: «≈» on the canvas (#3557). Rule 16: optional */
  byPhoto?: true;
  /** its two ends on the plan's photo `p` (the photo's box of 1000): where it stands is worked out from them (`planSide.follow`); `k` — the scale
   *  they were put down at. Rule 16: optional */
  ph?: { p: string; a: [number, number]; b: [number, number]; k: number };
  /** auto: from the house centre; the user can flip it */
  houseSide?: "L" | "R";
  /** #4230 Б: the part's ordinal (attrs.seq on the server, canvas/seq.ts): its number and place in the drawing on every phone; none — an old drawing */
  seq?: number;
  /** #5522: its number since the client signed (canvas/partNo.ts keepNos) — never the engine's. Rule 16: optional, attrs.no */
  no?: KeptNo;
  attrs: Omit<MeasuredRun, "id" | "lengthIn" | "ends" | "houseSide"> & {
    /** how the corner at this run's start (a) / end (b) is made (M7c, spec 33 П22.2 №15); none — the company's default */
    cornerMethod?: { a?: CornerChoice["method"]; b?: CornerChoice["method"] };
    /** the angle between the walls at the corner at its start (a) / end (b) as measured on site, to 0.1° (spec 77 §4.3, #3429): the cut
     *  is counted from it, not from the drawing (whose points are rounded to whole inches); both runs carry it. None — the drawing's angle */
    cornerDeg?: { a?: number; b?: number };
    /** the splash guard of the inside corner at its start (a) / end (b) taken off (founder 09.11: «не всегда нужен») */
    noSplash?: { a?: true; b?: true };
    /** the join at its start (a) / end (b) was split by the user («Разъединить угол», #933): two end caps, no corner — both runs carry it; the lengths are not touched */
    openEnds?: { a?: true; b?: true };
    /** the program puts downspouts on this gutter's chain by itself (#1246): written where an old phone copies it whole (rule 16); a drawing without it from before the feature gets none by an edit */
    dsAuto?: true;
    /** how many downspouts the program had put on this gutter the user took off by hand (#1246): the chain wants that many less (a count, not a ban: one removal never removes the rest) */
    dsAutoOff?: number;
    /** #4221 (founder 12.12: a hint only): the contractor pressed «Поставить downspout» on «Воды больше» — the program's downspouts of this
     *  chain count the water an upper gutter pours in through its outlets too (`canvas/water.ts` `inflowByChain`); rule 16: optional, an old
     *  drawing (none) counts its own length only, as before */
    dsLoad?: true;
    /** «Так задумано» on the drawing's checks (spec 79 §5.2, #3449): the keys of the hints the user kept — not shown again */
    checkOk?: string[];
    /** #4419: the side of the house it hangs on (draw/facade.ts; not `houseSide` above — the side of its line the house is on) — the sheet names its panel by it; rule 16: optional, none — not said.
     *  A word for the drawing only: never sent to the engine (`toMeasurement`), whose strict catalogMatch would lose the price */
    facade?: Facade;
    /** #5550: how the old gutter's removal (`tearOff`) was put — "all": on the whole house, picked and taken off as one; none — on this gutter alone. Rule 16: optional;
     *  words of the drawing only, never the engine's */
    tearOffBy?: "all";
    /** #5550: how the guard was put — on the whole of this gutter ("run"), a part of it ("part"), the whole house ("all"); whole, its feet follow the gutter's length
     *  (`guardInches`). None — an older drawing: `guardsIn` as it stands. Rule 16: optional, never the engine's */
    guardBy?: "run" | "part" | "all";
    /** #5314: what the client has not chosen yet (canvas/undecided.ts) — «profile size color»; rule 16: optional, none — all is chosen */
    tbd?: string;
  };
  /** the user removed the end cap at this end (start, end) */
  noCap?: [boolean, boolean];
  /** how its length is shown on the drawing (founder 09.11): feet + inches (none), inches, mm — a view, not a size */
  unit?: "in" | "m" | "cm" | "mm";
}

export interface DrawnDownspout extends Omit<MeasuredDownspout, "runId" | "splashGuardOn"> {
  runId: string;
  /** #4197 PR-2b: «Splash guard на нижнем gutter» on an outlet only (rule 16: a new optional field) — the engine gets the lower gutter's id
   *  (`splashGuardOn`, `toMeasurement`); off, no gutter below or a pipe — none */
  splashGuard?: true;
  /** distance from the run's start, inches */
  atIn: number;
  /** #3557: the part of its gutter it stands at, kept from the first change of the plan's scale so that none after it adds a rounding (canvas/planSide.ts); never the engine's */
  along?: number;
  /** #4230 Б: the downspout's ordinal (attrs.seq, canvas/seq.ts) — never the engine's */
  seq?: number;
  /** #5522: its number since the client signed (canvas/partNo.ts keepNos) — never the engine's. Rule 16: optional, attrs.no */
  no?: KeptNo;
  /** put by the program (spec 33-gutters-ds-auto, #1246), not by hand: it is recounted when the chain changes; moved or edited by hand — it is yours */
  auto?: true;
  /** «Так задумано» on the drawing's checks (spec 79 §5.2) for a downspout off every gutter */
  checkOk?: string[];
  /** #495 а PR-2 (founder #4583 «А», spec 33-gutters-canvas П49): a rain chain in the downspout's place — the kind «Цепь». The pipe's own
   *  attributes stay stored and unused (back to a pipe — the pipe it was, С6); the engine gets it as a chain (`toMeasurement` → `chains`):
   *  its length is `heightIn` (none — storey × storey height), its storey `story` (none — its gutter's). Rule 16: a new optional field */
  chain?: true;
  /** #5550: whose mark `tearOff` is — "gutter": it came with the removal of the gutter it hangs on and goes with it (deleted, answered «Нет», moved onto another one);
   *  none — the hand's own answer, «Да» or «Нет», which stays. Rule 16: optional, never the engine's */
  tearOffBy?: "gutter";
  /** #5314: what the client has not chosen yet (canvas/undecided.ts) — «kind size color» */
  tbd?: string;
}

/** the inches of a gutter under a guard: put on the whole of it, they are its length — also after it was pulled longer (#5550); a part is never more than the gutter; none — undefined */
export const guardInches = (r: Pick<DrawnRun, "a" | "b" | "lengthIn" | "attrs">): number | undefined => {
  const { guardsIn: g, guardBy: by } = r.attrs, len = r.lengthIn ?? drawnLengthIn(r);
  return !g ? g : by === "run" || by === "all" ? len : by === "part" ? Math.min(g, len) : g;
};

export interface CornerChoice {
  method: "cut" | "strip" | "prefab";
  splashGuard?: boolean;
}

/** a part's number that stays: `n`; `tops` — the last numbers given to a gutter, a downspout, an outlet; `o` — it is an outlet's; `off` — the numbers of the
 *  parts taken off (what: 0 a gutter, 1 a downspout, 2 an outlet; its number): put back, a part is called as the client knows it */
export interface KeptNo { n: number; tops: [number, number, number]; o?: true; off?: Record<string, [0 | 1 | 2, number]> }
export interface Drawing {
  runs: DrawnRun[];
  downspouts: DrawnDownspout[];
  /** per corner id (`c:<runA>:<runB>`): how to make it; default from company settings */
  corners?: Record<string, CornerChoice>;
}

/** this end of the run was split from its neighbour (openEnds): it is an end cap even where another gutter's end stands */
export const isOpenEnd = (r: Pick<DrawnRun, "attrs">, e: 0 | 1) => !!r.attrs.openEnds?.[e ? "b" : "a"];

export const SNAP_POINT_IN = 18; // 1.5 ft
export const SNAP_ANGLE_DEG = 7;
export const MIN_TURN_DEG = 20;

const sub = (p: P, q: P): P => [p[0] - q[0], p[1] - q[1]];
const len = (v: P) => Math.hypot(v[0], v[1]);
const dist = (p: P, q: P) => len(sub(p, q));
const cross = (u: P, v: P) => u[0] * v[1] - u[1] * v[0];
const dot = (u: P, v: P) => u[0] * v[0] + u[1] * v[1];
const round = (p: P): P => [Math.round(p[0]), Math.round(p[1])];

export const drawnLengthIn = (r: Pick<DrawnRun, "a" | "b">) => Math.round(dist(r.a, r.b));
export const runLengthIn = (r: DrawnRun) => r.lengthIn ?? drawnLengthIn(r);

/** Snap `p` to the nearest existing end point within `tolIn`. */
export function snapPoint(p: P, ends: P[], tolIn = SNAP_POINT_IN): P {
  let best: P | null = null;
  let bd = tolIn;
  for (const e of ends) {
    const d = dist(p, e);
    if (d <= bd) { bd = d; best = e; }
  }
  return best ? [best[0], best[1]] : round(p);
}

/** Keep the length, turn the direction a→b to the nearest multiple of 45° if it is within `tolDeg`. */
export function snapDirection(a: P, b: P, tolDeg = SNAP_ANGLE_DEG): P {
  const v = sub(b, a);
  const L = len(v);
  if (L === 0) return b;
  const ang = Math.atan2(v[1], v[0]) * 180 / Math.PI;
  const near = Math.round(ang / 45) * 45;
  if (Math.abs(ang - near) > tolDeg) return round(b);
  const r = near * Math.PI / 180;
  return round([a[0] + L * Math.cos(r), a[1] + L * Math.sin(r)]);
}

/** Put the end at the typed length along the drawn direction (the drawing follows the tape). */
export function withLength(r: Pick<DrawnRun, "a" | "b">, lengthIn: number): P {
  const v = sub(r.b, r.a);
  const L = len(v) || 1;
  return round([r.a[0] + v[0] / L * lengthIn, r.a[1] + v[1] / L * lengthIn]);
}

/** Centre of all drawn points: the house is assumed to be around it. */
export function centre(runs: Pick<DrawnRun, "a" | "b">[]): P {
  if (!runs.length) return [0, 0];
  let x = 0, y = 0;
  for (const r of runs) { x += r.a[0] + r.b[0]; y += r.a[1] + r.b[1]; }
  return [x / (2 * runs.length), y / (2 * runs.length)];
}

/** two runs on the same storey (none set — the 1st): only they join at their ends */
export const sameStory = (a: Pick<DrawnRun, "attrs">, b: Pick<DrawnRun, "attrs">) => (Number(a.attrs.story) || 1) === (Number(b.attrs.story) || 1);

/** Which side of the run (looking a→b) the point `c` is on (the old guess: the centre of all points, #758). */
export function autoHouseSide(r: Pick<DrawnRun, "a" | "b">, c: P): "L" | "R" {
  return cross(sub(r.b, r.a), sub(c, r.a)) > 0 ? "L" : "R";
}

/**
 * The house's side of every run, guessed (#758, audit G-01): one gutter line round the house (runs joined end to end on
 * one storey) has the house on ONE side all along it. The line is walked end to end; its signed area says that side —
 * a closed outline exactly, an open line as if its two free ends were joined (round an outside corner or three sides of
 * a house the house is inside). The centre of all points (the old guess) was outside an L-shaped (Г) house: corners
 * swapped inside ↔ outside, both caps the same hand, the face lengths of the crew's sheet off by the gutter's size.
 * A line with no area (one straight run, straight joins) or a branching one keeps the old guess. A run's own
 * `houseSide` (flipFace) always wins — `houseSides` below.
 */
export function autoHouseSides(runs: readonly DrawnRun[], tolIn = 1): Map<string, "L" | "R"> {
  const out = new Map<string, "L" | "R">();
  const c = centre([...runs]);
  const near = (p: P, q: P) => dist(p, q) <= tolIn;
  for (const r of runs) {
    if (out.has(r.id)) continue;
    const ids = chainOf({ runs: [...runs] }, r.id, tolIn);
    const chain = runs.filter((x) => ids.has(x.id));
    const walk = walkChain(chain, near);
    const area = walk ? signedArea(walk.points) : 0;
    // less than a sliver (1 in² per inch of line): a straight line — no side from its shape
    const lineIn = chain.reduce((n, x) => n + dist(x.a, x.b), 0);
    if (!walk || Math.abs(area) < lineIn) {
      for (const x of chain) out.set(x.id, autoHouseSide(x, c));
      continue;
    }
    const inside: "L" | "R" = area > 0 ? "L" : "R";
    for (const s of walk.steps) out.set(s.id, s.forward ? inside : inside === "L" ? "R" : "L");
  }
  return out;
}

/** the side of every run: its own (turned by hand), else the guess of its line */
export function houseSides(d: Pick<Drawing, "runs">): (r: DrawnRun) => "L" | "R" {
  const auto = autoHouseSides(d.runs);
  return (r) => r.houseSide ?? auto.get(r.id) ?? "R";
}

/** twice the signed area of a polygon (shoelace); > 0 — its inside is on the left of the walk (the same `cross` as above) */
function signedArea(ps: readonly P[]): number {
  let s = 0;
  for (let i = 0; i < ps.length; i++) s += cross(ps[i]!, ps[(i + 1) % ps.length]!);
  return s;
}

/**
 * One line walked end to end: from a free end (an open line) or from any run (a closed one), each run once, `forward`
 * when walked a→b. Null when the runs branch (an end shared by three) or do not make one line.
 */
export function walkChain(chain: readonly DrawnRun[], near: (p: P, q: P) => boolean): { points: P[]; steps: { id: string; forward: boolean }[] } | null {
  const ends = chain.flatMap((r) => [r.a, r.b]);
  const degree = (p: P) => ends.filter((q) => near(p, q)).length;
  if (ends.some((p) => degree(p) > 2)) return null;
  const free = chain.find((r) => degree(r.a) === 1 || degree(r.b) === 1);
  const first = free ?? chain[0]!;
  let forward = free ? degree(first.a) === 1 : true;
  const steps: { id: string; forward: boolean }[] = [{ id: first.id, forward }];
  const points: P[] = [forward ? first.a : first.b];
  let at = forward ? first.b : first.a;
  const used = new Set([first.id]);
  while (used.size < chain.length) {
    const next = chain.find((r) => !used.has(r.id) && (near(r.a, at) || near(r.b, at)));
    if (!next) return null;
    forward = near(next.a, at);
    points.push(at);
    steps.push({ id: next.id, forward });
    used.add(next.id);
    at = forward ? next.b : next.a;
  }
  points.push(at);
  // a closed outline ends where it began: that point once
  if (!free && points.length > 1 && near(points[0]!, points[points.length - 1]!)) points.pop();
  return { points, steps };
}



/**
 * The end cap at a run's start (0) / end (1): left or right, looking at the gutter's face (from outside the house).
 * The same rule as the engine's (gutterParts.ts): the start is R when the house is on the right, and the other way.
 */
export const capSide = (end: 0 | 1, side: "L" | "R"): "L" | "R" => ((end === 0) === (side === "R") ? "R" : "L");

/** The runs joined end to end with `runId` (itself included): one gutter line round the house — one face side. */
export function chainOf(d: Pick<Drawing, "runs">, runId: string, tolIn = 1): Set<string> {
  const seen = new Set<string>([runId]);
  const todo = [runId];
  while (todo.length) {
    const id = todo.pop();
    const r = d.runs.find((x) => x.id === id);
    if (!r) continue;
    for (const o of d.runs) {
      if (seen.has(o.id) || !sameStory(o, r)) continue;
      if ([o.a, o.b].some((p) => dist(p, r.a) <= tolIn || dist(p, r.b) <= tolIn)) {
        seen.add(o.id);
        todo.push(o.id);
      }
    }
  }
  return seen;
}

export interface FoundCorner {
  id: string;
  /** the two runs and which of their ends meet: 0 = start (a), 1 = end (b) */
  runs: [{ id: string; end: 0 | 1 }, { id: string; end: 0 | 1 }];
  at: P;
  kind: "out" | "in" | "bay";
  turnDeg: number;
  /** the turn is towards the house (an outside corner, a bay corner bending out): the face goes round the outside */
  outward?: boolean;
}

/**
 * Two gutters of one storey that share BOTH ends (one lies exactly on the other, in either direction) — a duplicate (#1256: a line drawn
 * over a gutter, from its a to its b, made a second gutter on it; the material and the corners were counted twice). Within `tolIn`.
 */
export function sameEnds(a: Pick<DrawnRun, "a" | "b" | "attrs">, b: Pick<DrawnRun, "a" | "b" | "attrs">, tolIn = 1): boolean {
  if (!sameStory(a, b)) return false;
  return (dist(a.a, b.a) <= tolIn && dist(a.b, b.b) <= tolIn) || (dist(a.a, b.b) <= tolIn && dist(a.b, b.a) <= tolIn);
}

/** a line from `a` to `b` on `story` would lie exactly on a gutter that is already there */
export const wouldDuplicate = (d: Pick<Drawing, "runs">, a: P, b: P, story: number, tolIn = 1): DrawnRun | undefined =>
  d.runs.find((r) => sameEnds(r, { a, b, attrs: { story } as DrawnRun["attrs"] }, tolIn));

/**
 * A line `a`→`b` on `story` lies along a gutter that is already there for a stretch (#1318): both its points on that gutter's line
 * (within `tolIn` across) and the stretches overlap by more than `minIn` — the material would be counted twice. Touching at a point
 * (a straight join, a gutter growing on from its end) is no overlap. The gutter it lies on, else undefined.
 */
export function overlapsRun(d: Pick<Drawing, "runs">, a: P, b: P, story: number, tolIn = 1, minIn = 2): DrawnRun | undefined {
  return d.runs.find((r) => {
    if (!sameStory(r, { attrs: { story } as DrawnRun["attrs"] })) return false;
    const L = dist(r.a, r.b);
    if (L < 1e-6) return false;
    const u: P = [(r.b[0] - r.a[0]) / L, (r.b[1] - r.a[1]) / L];
    const along = (p: P) => (p[0] - r.a[0]) * u[0] + (p[1] - r.a[1]) * u[1];
    const across = (p: P) => Math.abs(-(p[0] - r.a[0]) * u[1] + (p[1] - r.a[1]) * u[0]);
    if (across(a) > tolIn || across(b) > tolIn) return false;
    const lo = Math.max(0, Math.min(along(a), along(b))), hi = Math.min(L, Math.max(along(a), along(b)));
    return hi - lo > minIn;
  });
}

/** how far gutter `r` lies along gutter `o` (#1330): the length of their common stretch, inches — 0 on another storey, off its line, or touching at a point */
export function alongLenIn(r: Pick<DrawnRun, "a" | "b" | "attrs">, o: Pick<DrawnRun, "a" | "b" | "attrs">, tolIn = 1): number {
  if (!sameStory(r, o)) return 0;
  const L = dist(o.a, o.b);
  if (L < 1e-6) return 0;
  const u: P = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L];
  const along = (p: P) => (p[0] - o.a[0]) * u[0] + (p[1] - o.a[1]) * u[1];
  const across = (p: P) => Math.abs(-(p[0] - o.a[0]) * u[1] + (p[1] - o.a[1]) * u[0]);
  if (across(r.a) > tolIn || across(r.b) > tolIn) return 0;
  return Math.max(0, Math.min(L, Math.max(along(r.a), along(r.b))) - Math.max(0, Math.min(along(r.a), along(r.b))));
}

/**
 * the groups of gutters that lie on each other: none in a sound drawing, but an old one may have them. The one kept is the
 * one with the smallest id — NOT the first in the array: a sync reorders it (and a saved row went to the end before #4230),
 * so «the first» would change under the user's hands and an edit of the kept gutter would be dropped from the material (#1314 review)
 */
export function duplicateRuns(d: Pick<Drawing, "runs">, tolIn = 1): string[][] {
  const out: string[][] = [];
  const seen = new Set<string>();
  d.runs.forEach((r, i) => {
    if (seen.has(r.id)) return;
    const same = d.runs.filter((o, j) => j > i && !seen.has(o.id) && sameEnds(r, o, tolIn));
    if (!same.length) return;
    const ids = [r.id, ...same.map((o) => o.id)].sort();
    ids.forEach((id) => seen.add(id));
    out.push(ids);
  });
  return out;
}

/** the drawing without the later gutters of every duplicate group; their downspouts move to the one kept (the distance from the other end if it runs the other way) */
export function withoutDuplicates<D extends Pick<Drawing, "runs"> & { downspouts?: DrawnDownspout[] }>(d: D): D {
  const groups = duplicateRuns(d);
  if (!groups.length) return d;
  const keepOf = new Map<string, string>();
  for (const g of groups) for (const id of g.slice(1)) keepOf.set(id, g[0]!);
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const downspouts = (d.downspouts ?? []).map((s) => {
    const k = keepOf.get(s.runId);
    if (!k) return s;
    const from = byId.get(s.runId)!, to = byId.get(k)!;
    const reversed = dist(from.a, to.b) <= 1 && dist(from.b, to.a) <= 1;
    return { ...s, runId: k, atIn: reversed ? Math.max(0, runLengthIn(to) - s.atIn) : s.atIn };
  });
  return { ...d, runs: d.runs.filter((r) => !keepOf.has(r.id)), downspouts };
}

/**
 * Corners from topology: two run ends at the same point (after snapping).
 * Walk the first run towards the meeting point and continue along the second: a turn towards the house is an
 * outside corner, away from the house an inside corner; a turn below 70° (between 20° and 70°) is a bay corner.
 * Turns under 20° are a straight join (no corner).
 */
/** the angle measured at a run's end, when it is a sane one */
const measuredDeg = (r: Pick<DrawnRun, "attrs">, e: 0 | 1): number | undefined => {
  const v = r.attrs.cornerDeg?.[e ? "b" : "a"];
  return typeof v === "number" && v >= 20 && v <= 180 ? v : undefined;
};
export function findCorners(d: Pick<Drawing, "runs">, tolIn = 1): FoundCorner[] {
  const side = houseSides(d);
  const out: FoundCorner[] = [];
  const rs = d.runs;
  for (let i = 0; i < rs.length; i++) {
    for (let j = i + 1; j < rs.length; j++) {
      const A = rs[i]!, B = rs[j]!;
      // gutters on different storeys never meet (founder 09.11: a 2nd and a 3rd storey were joined into a corner)
      if (!sameStory(A, B)) continue;
      if (sameEnds(A, B, tolIn)) continue; // one lies on the other (a duplicate): no corner — the pair would be found twice with one id (#1256)
      for (const ea of [0, 1] as const) {
        for (const eb of [0, 1] as const) {
          const pa = ea ? A.b : A.a, pb = eb ? B.b : B.a;
          if (dist(pa, pb) > tolIn) continue;
          if (isOpenEnd(A, ea) && isOpenEnd(B, eb)) continue; // split by the user: no corner
          // direction into the point along A, then out of the point along B
          const vin: P = ea ? sub(A.b, A.a) : sub(A.a, A.b);
          const vout: P = eb ? sub(B.a, B.b) : sub(B.b, B.a);
          const turn = Math.atan2(cross(vin, vout), dot(vin, vout)) * 180 / Math.PI; // + left, − right
          const t = Math.abs(turn);
          if (t < MIN_TURN_DEG) continue;
          // house side of A in the direction we walk (towards the point)
          const sideA = side(A);
          const walkSide = ea ? sideA : (sideA === "L" ? "R" : "L");
          const towardHouse = (turn > 0 && walkSide === "L") || (turn < 0 && walkSide === "R");
          // the angle measured on site wins while the drawing is near it (spec 77 §4.3): the drawing only pictures it. Both gutters carry
          // the same measure (set together): one alone is a measure of another corner (a gutter drawn anew at that end — review PR-1 №5)
          const ma = measuredDeg(A, ea), mb = measuredDeg(B, eb);
          const m = ma !== undefined && ma === mb && Math.abs(180 - t - ma) <= cornerTolDeg(Math.min(dist(A.a, A.b), dist(B.a, B.b))) ? ma : undefined;
          const turn1 = m !== undefined ? deg1(180 - m) : Math.round(t);
          const kind = (m !== undefined ? turn1 : t) < 70 ? "bay" : towardHouse ? "out" : "in";
          const turnDeg = turn1;
          out.push({ id: `c:${A.id}:${B.id}`, runs: [{ id: A.id, end: ea }, { id: B.id, end: eb }], at: pa, kind, turnDeg, outward: towardHouse });
        }
      }
    }
  }
  return out;
}

/** a length to the nearest 1/16″ (founder 11.11; 08.11: «8′ 9¼″») */
export const sixteenth = (n: number) => Math.round(n * 16) / 16;

/** how far the gutter's face stands from its back (the line drawn along the fascia): its size, 5″ → 5″ */
export const faceOffsetIn = (r: Pick<DrawnRun, "attrs">) => {
  const n = parseFloat(String(r.attrs.size));
  return Number.isFinite(n) && n > 0 ? n : 5;
};

/**
 * The angle each piece is cut at a corner (the mitre; #1275): half the turn — (180° − the angle between the walls) / 2: 45° for a right angle,
 * 22½° for 135°. The angle is taken at the BACK wall (the lines at the wall; the face runs parallel to them, so the angle is the same, only
 * the lengths differ — `cornerCut`).
 */
export const cutAngleDeg = (turnDeg: number): number => turnDeg / 2;

/**
 * The cut of a corner (founder 08.11): for each of its runs, the length along the back (the wall) and along the face.
 * At a corner end the face is longer (outside) or shorter (inside) by offset · tan(turn / 2) — 90° → the offset itself;
 * a cap end adds nothing. Both ends of a run count (a run between two corners). To the nearest 1/16″.
 */
export interface CornerCutRun { id: string; backIn: number; frontIn: number; offsetIn: number }
export function cornerCut(d: Pick<Drawing, "runs">, f: Pick<FoundCorner, "runs">, all: FoundCorner[] = findCorners(d)): { angleDeg: number; runs: CornerCutRun[] } {
  const here = all.find((c) => c.runs.every((x, i) => x.id === f.runs[i]!.id && x.end === f.runs[i]!.end));
  const runs = f.runs.map(({ id }) => {
    const r = d.runs.find((x) => x.id === id)!;
    const off = faceOffsetIn(r);
    let delta = 0;
    for (const c of all) {
      if (!c.runs.some((x) => x.id === id)) continue;
      const k = off * Math.tan((c.turnDeg * Math.PI) / 360);
      delta += c.outward ? k : -k;
    }
    const back = runLengthIn(r);
    return { id, backIn: sixteenth(back), frontIn: sixteenth(back + delta), offsetIn: off };
  });
  return { angleDeg: deg1(180 - (here?.turnDeg ?? 90)), runs };
}

/** Ends of each run: corner, straight join with another run, or an end cap (unless the user removed it). */
export function runEnds(d: Pick<Drawing, "runs">, corners: FoundCorner[], tolIn = 1): Record<string, [RunEnd, RunEnd]> {
  const res: Record<string, [RunEnd, RunEnd]> = {};
  for (const r of d.runs) {
    res[r.id] = ([0, 1] as const).map((e): RunEnd => {
      const corner = corners.find((c) => c.runs.some((x) => x.id === r.id && x.end === e));
      if (corner) return { kind: "corner", cornerId: corner.id };
      // «Без заглушки» (#1273) is the person's explicit choice and comes first: also at an end freed from a corner (`openEnds`, #933) —
      // otherwise the sheet says «no cap» while a cap is drawn and counted (review of #1366)
      if (r.noCap?.[e]) return { kind: "join" };
      if (isOpenEnd(r, e)) return { kind: "cap" };
      const p = e ? r.b : r.a;
      // a run that only comes off («Только снять», spec 73) is no neighbour: the new run ends there with a cap
      const joined = d.runs.some((o) => o.id !== r.id && o.attrs.install !== false && sameStory(o, r) && (dist(o.a, p) <= tolIn || dist(o.b, p) <= tolIn));
      if (joined) return { kind: "join" };
      return { kind: "cap" };
    }) as [RunEnd, RunEnd];
  }
  return res;
}

/** Distance along the run (inches, clamped to the run) of the point nearest to `p`; for placing a downspout by a tap. */
export function projectOnRun(r: DrawnRun, p: P): { atIn: number; offIn: number } {
  const v = sub(r.b, r.a);
  const L2 = dot(v, v) || 1;
  const t = Math.min(1, Math.max(0, dot(sub(p, r.a), v) / L2));
  const q: P = [r.a[0] + v[0] * t, r.a[1] + v[1] * t];
  return { atIn: Math.round(t * runLengthIn(r)), offIn: Math.round(dist(p, q)) };
}

/** Nearest run to a tap within `tolIn` (a downspout must sit on a gutter). */
export function nearestRun(d: Pick<Drawing, "runs">, p: P, tolIn = 36): { runId: string; atIn: number } | null {
  let best: { runId: string; atIn: number; off: number } | null = null;
  for (const r of d.runs) {
    const { atIn, offIn } = projectOnRun(r, p);
    if (offIn <= tolIn && (!best || offIn < best.off)) best = { runId: r.id, atIn, off: offIn };
  }
  return best && { runId: best.runId, atIn: best.atIn };
}

/** The drawing → the engine's measurement input (docs/specs/33 S5g). */
/**
 * The corner's own method: only when BOTH runs hold the same one at their meeting ends (setCornerMethod writes both).
 * A run deleted, or a new run drawn to an end that kept a method, is a new corner — the company's default again
 * (review M7c №4). None → undefined.
 */
export function cornerChoiceOf(d: Pick<Drawing, "runs">, f: Pick<FoundCorner, "runs">): CornerChoice | undefined {
  const [x, y] = f.runs.map((end) => d.runs.find((r) => r.id === end.id)?.attrs.cornerMethod?.[end.end ? "b" : "a"]);
  return x && x === y ? { method: x } : undefined;
}

/** the inside corner's splash guard was taken off: both runs say so at their meeting ends (like the corner's method) */
export function splashOff(d: Pick<Drawing, "runs">, f: Pick<FoundCorner, "runs">): boolean {
  return f.runs.every((end) => !!d.runs.find((r) => r.id === end.id)?.attrs.noSplash?.[end.end ? "b" : "a"]);
}

export function toMeasurement(drawn: Drawing, defaultCorner: CornerChoice = { method: "cut" }): MeasurementInput {
  // an old drawing may have a gutter lying on another: it is counted once (#1256)
  // #5314: what is not chosen is counted as a stock of its own, never as its working value — every count goes through here
  const d = withoutDuplicates(openForCount(drawn));
  const side = houseSides(d);
  const found = findCorners(d);
  const ends = runEnds(d, found);
  const runs: MeasuredRun[] = d.runs.map((r) => {
    // the corner methods are the drawing's, not the engine's run input
    const { cornerMethod: _cm, cornerDeg: _cd, noSplash: _ns, openEnds: _oe, dsAuto: _da, dsAutoOff: _dao, dsLoad: _dl, checkOk: _ok, facade: _fc, tbd: _tbd, tearOffBy: _tb, guardBy: _gb, ...attrs } = r.attrs, guardsIn = guardInches(r);
    return { ...attrs, ...(guardsIn === undefined ? {} : { guardsIn }), id: r.id, lengthIn: runLengthIn(r), houseSide: side(r), ends: ends[r.id]! };
  });
  const byId = new Map(d.runs.map((r) => [r.id, r]));
  const corners: MeasuredCorner[] = found.map((f) => {
    const first = byId.get(f.runs[0].id)!;
    const choice = d.corners?.[f.id] ?? cornerChoiceOf(d, f) ?? defaultCorner;
    // the corner is made of the first run's stock: gauge and finish too, or the coil splits into two lines
    const { profile, size, material, gauge, finish, color, story } = first.attrs;
    // an inside corner gets a splash guard by itself (founder 08.11): water from two roofs meets there
    const splashGuard = choice.splashGuard ?? (f.kind === "in" && !splashOff(d, f) ? true : undefined);
    return { id: f.id, kind: f.kind, method: choice.method, ...(splashGuard !== undefined ? { splashGuard } : {}), profile, size, material, gauge, finish, color, story };
  });
  // #4164 (founder 10.12: «переходники… такого же цвета, как и даунспот»): the extension at a downspout's foot is the downspout's
  // colour, as its elbows and offsets are (the engine's dsAttrs: the colour when the downspout has one). The engine reads the bottom's
  // own colour; the drawing never set it. A splash block, flex or drain is no colour of the downspout's (concrete, pipe)
  const footColor = (x: { color?: string; bottom: MeasuredDownspout["bottom"] }): MeasuredDownspout["bottom"] =>
    x.bottom?.kind === "extension" && x.color && !x.bottom.color ? { ...x.bottom, color: x.color } : x.bottom;
  // #4197 PR-2b: the switch of an outlet only goes to the engine as the gutter it falls on (none below — no part)
  const onRun = d.downspouts.filter((x) => byId.has(x.runId));
  // #495 а PR-2: a chain is no pipe — no size, elbows, bottom or wall; the engine counts Rain Chain by the foot and its adapter (П49 С4)
  const chains: MeasuredChain[] = onRun.filter((x) => x.chain).map((x) => ({
    id: x.id, runId: x.runId, story: dsStoryOf(x, byId.get(x.runId)!.attrs.story), ...(x.heightIn ? { lengthIn: x.heightIn } : {}),
    // #4622: an old chain comes off — the engine counts the work of taking it down
    ...(x.tearOff ? { tearOff: true } : {}), ...(x.install === false ? { install: false as const } : {}),
  }));
  const downspouts: MeasuredDownspout[] = onRun.filter((x) => !x.chain).map((x0) => {
    const { atIn: _at, along: _al, auto: _auto, checkOk: _ok, splashGuard: _sg, seq: _seq, no: _no, tbd: _tbd, tearOffBy: _tb, ...x } = x0;
    const on = x0.outletOnly && x0.splashGuard ? runBelow(d, x0)?.id : undefined;
    return { ...x, bottom: footColor(x), ...(on ? { splashGuardOn: on } : {}) };
  });
  return { runs, corners, downspouts, ...(chains.length ? { chains } : {}) };
}

/**
 * The angle between the walls from a triangle measured on site (founder 08.11): `a` along one gutter from the corner,
 * `b` along the other, `c` straight between the two marks (end cap to end cap, or 3′ and 4′ marks). Law of cosines.
 * Not a triangle (c too long or too short) → null.
 */
export function angleFromTriangle(a: number, b: number, c: number): number | null {
  if (!(a > 0 && b > 0 && c > 0)) return null;
  const cos = (a * a + b * b - c * c) / (2 * a * b);
  if (cos < -1 || cos > 1) return null;
  return Math.round(((Math.acos(cos) * 180) / Math.PI) * 10) / 10;
}

// #4197 (spec 79 §5.7): where an outlet's water falls (canvas/water.ts re-exports) — here, so toMeasurement uses it without an import cycle
/** a storey as the drawing keeps it (geometry's `sameStory`: no storey — the first) */
const storyNo = (r: Pick<DrawnRun, "attrs">): number => Number(r.attrs.story) || 1;

/** the point of a downspout (an outlet) on its gutter, plan inches */
export function pointOn(r: DrawnRun, atIn: number): P {
  const t = Math.min(1, Math.max(0, atIn / (runLengthIn(r) || 1)));
  return [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t];
}

/** the perpendicular from `p` onto the gutter's line: its distance, or null when its foot is not between the ends (or the gutter has no length) */
export function overRun(p: P, r: Pick<DrawnRun, "a" | "b">): number | null {
  const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1];
  const len2 = dx * dx + dy * dy;
  if (!len2) return null;
  const t = ((p[0] - r.a[0]) * dx + (p[1] - r.a[1]) * dy) / len2;
  if (t < 0 || t > 1) return null;
  return Math.hypot(p[0] - (r.a[0] + dx * t), p[1] - (r.a[1] + dy * t));
}
/** the point of `r` straight across from `p` (its run's line; `overRun` said it is on the run) */
function footOn(p: P, r: Pick<DrawnRun, "a" | "b">): P {
  const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1];
  const t = ((p[0] - r.a[0]) * dx + (p[1] - r.a[1]) * dy) / (dx * dx + dy * dy || 1);
  return [r.a[0] + dx * t, r.a[1] + dy * t];
}
/** a lower gutter right under the upper one (plan inches): on its line, no side to tell */
const SAME_LINE_IN = 1;

/**
 * #4225: how far out (plan inches) a lower gutter may lie from the outlet's point and still take its water. The water falls on the lower
 * roof under the outlet and runs to that roof's edge: a porch or an awning stands 6–12 ft out from the wall; the far side of the house is
 * 20 ft and more away. 15 ft keeps the first and never takes the second (the back porch under a front outlet — the founder's drawing of
 * two lines). Spec 79 «#4225».
 */
export const MAX_BELOW_IN = 15 * 12;

/**
 * The gutter under an outlet (or any downspout), or undefined: none put up a storey lower under its point, at most `MAX_BELOW_IN` out
 * from it (#4225). A gutter whose house side the contractor set by hand (`houseSide`) takes no water from the house's side of it — the
 * program's own guess of the side is not trusted here (a drawing of two lines, #4223). A downspout off every gutter has no place —
 * undefined too (that is `ds_off_run`'s).
 */
export function runBelow(d: Pick<Drawing, "runs">, x: Pick<DrawnDownspout, "runId" | "atIn">): DrawnRun | undefined {
  const own = d.runs.find((r) => r.id === x.runId);
  if (!own) return undefined;
  const s = storyNo(own);
  const p = pointOn(own, x.atIn);
  // the house's side of the outlet's gutter, only when the contractor set it (a flip): + left of a→b, − right
  const inward = own.houseSide ? (own.houseSide === "L" ? 1 : -1) : 0;
  const dir = sub(own.b, own.a);
  let best: { r: DrawnRun; s: number; dist: number } | undefined;
  for (const r of d.runs) {
    if (r.attrs.install === false) continue;
    const rs = storyNo(r);
    if (rs >= s) continue;
    const dist = overRun(p, r);
    if (dist === null || dist > MAX_BELOW_IN) continue;
    if (inward && dist > SAME_LINE_IN && Math.sign(cross(dir, sub(footOn(p, r), p))) === inward) continue;
    // the storey right under first (the higher of the lower ones), then the nearest on it
    if (!best || rs > best.s || (rs === best.s && dist < best.dist)) best = { r, s: rs, dist };
  }
  return best?.r;
}
