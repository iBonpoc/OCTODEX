/**
 * Tracing with the aim (#5523, founder's answer on вопрос 86; docs/specs/91-gutters-draw-screen.md): the aim stands still on the screen, the sheet moves under it, a
 * button puts a point there. Pure: what the aim is held by, what a press does, which drawing comes of it. Plan inches in and out; `px` — inches in one pixel.
 *
 * The drawing has no «line»: it is gutters whose ends meet. The line being led is its last end — `Pen`: a first point that is no gutter yet (`from` null), or the free
 * end of a gutter. It lives on the screen only; each side is a gutter in the drawing from its second point on.
 */
import { isOpenEnd, projectOnRun, runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";
import { addRun, extendRun, lineRefused, MIN_RUN_IN, SAME_POINT_IN } from "./edit";
import { storyOf, type Story } from "./scene";
import { runWork } from "./partKind";
import { dsStep, type DsStep } from "./dsUndo";
import { chains, liveRuns } from "./autoDs";

export interface RunEndAt { id: string; end: 0 | 1 }
/** the line being led: where its last point is, the gutter's end it is (none — the first point only), its storey, and the drawing before its first point:
 *  what stood before it is told from what came with it (`notYet`, `ledStep`) */
export interface Pen { at: P; from: RunEndAt | null; story: Story; base: Drawing }

/** the aim is held by (px of the screen): another line's end, the other marks; the least way between two points; a downspout's gutter */
const ENDS_PX = 18;
const NEAR_PX = 12;
const LINED_PX = 9;
const STEP_PX = 10;
const DS_PX = 44;
/** how far off a step of 45° the side still goes by it, degrees: by the side before it, by the nearest gutter; a slanted step is a little harder to fall on */
const TURN_DEG = 3.5;
const BESIDE_DEG = 2.5;
const SLANT = 0.6;
/** on the blank sheet a side is of whole feet */
const FOOT = 12;
/** a downspout this near is the same place */
const DS_SAME_IN = 12;

export type AimKind = /** nothing holds it */ "free" | /** whole feet */ "ft" | "ang" | /** on another gutter's body */ "on" | /** a point of a line */ "vert" | /** the line's own beginning */ "close" | /** another line's end, while a line is led */ "join" | /** …while none is: that line goes on */ "cont" | "ds";
export interface Aim {
  p: P;
  kind: AimKind;
  /** the angle of the corner at the last point, when a step of it holds the side */
  deg?: number;
  /** whole feet, in inches: the plan's points are whole inches, and aslant those make 4′ 11″ of 5′ — the gutter is as long as it says */
  len?: number;
  /** the point is square to the line's beginning: the place of that beginning */
  lined?: P;
  /** the point lies on another gutter */
  on?: boolean;
  /** «join» / «cont»: that end; «ds»: that gutter */
  run?: RunEndAt;
  /** «ds»: one stands here */
  there?: boolean;
}

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const along = (a: P, u: P, n: number): P => [a[0] + u[0] * n, a[1] + u[1] * n];
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ang = (a: P, b: P) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const dir = (a: number): P => [Math.cos(a), Math.sin(a)];
const whole = (p: P): P => [Math.round(p[0]) + 0, Math.round(p[1]) + 0]; // (never −0)
const rad = Math.PI / 180;
/** where the line from `p` along `u` meets the one from `q` along `w`; nearly side by side — nowhere */
function meet(p: P, u: P, q: P, w: P): P | null {
  const det = u[0] * w[1] - u[1] * w[0];
  return Math.abs(det) < 0.3 ? null : along(p, u, ((q[0] - p[0]) * w[1] - (q[1] - p[1]) * w[0]) / det);
}
const endOf = (r: DrawnRun, e: 0 | 1): P => (e ? r.b : r.a);
function nearOn(r: DrawnRun, p: P): { q: P; d: number } {
  const v = sub(r.b, r.a), L2 = v[0] * v[0] + v[1] * v[1] || 1;
  const t = Math.min(1, Math.max(0, ((p[0] - r.a[0]) * v[0] + (p[1] - r.a[1]) * v[1]) / L2));
  const q = along(r.a, v, t);
  return { q, d: far(p, q) };
}

/** the gutters' ends of the storey at a point */
const endsAt = (d: Pick<Drawing, "runs">, p: P, story: Story): RunEndAt[] =>
  d.runs.flatMap((r) => (storyOf(r.attrs.story) === story ? ([0, 1] as const).filter((e) => far(endOf(r, e), p) <= SAME_POINT_IN).map((end) => ({ id: r.id, end })) : []));
/** an end nothing stands at: a line may be led on from it, or to it. (Two ends of a corner taken apart are at one point: led on from there, it would be a joint of three) */
const isFree = (d: Pick<Drawing, "runs">, r: DrawnRun, e: 0 | 1): boolean => endsAt(d, endOf(r, e), storyOf(r.attrs.story)).length === 1;
/** …and what it is joined to: a corner taken apart joins nothing */
const joinedAt = (d: Pick<Drawing, "runs">, r: DrawnRun, e: 0 | 1): RunEndAt[] =>
  isOpenEnd(r, e) ? [] : endsAt(d, endOf(r, e), storyOf(r.attrs.story)).filter((x) => x.id !== r.id && !isOpenEnd(d.runs.find((o) => o.id === x.id)!, x.end));

export const endsFree = (d: Pick<Drawing, "runs">, e: RunEndAt): boolean => { const r = d.runs.find((x) => x.id === e.id); return !!r && isFree(d, r, e.end); };

/** the line as the drawing has it now: an edit by hand may have moved its end, joined something to it or taken it away — then there is no line to lead */
export function penNow(d: Pick<Drawing, "runs">, pen: Pen | null): Pen | null {
  if (!pen?.from) return pen;
  const { id, end } = pen.from, r = d.runs.find((x) => x.id === id);
  if (!r || !isFree(d, r, end)) return null;
  const at = endOf(r, end), story = storyOf(r.attrs.story);
  return at[0] === pen.at[0] && at[1] === pen.at[1] && story === pen.story ? pen : { ...pen, at, story };
}

/** the points of the line from its last one back to its beginning, and its gutters; at a joint of three it is over */
export function penLine(d: Pick<Drawing, "runs">, pen: Pen): { points: P[]; runs: string[]; first: RunEndAt | null } {
  const points: P[] = [pen.at], runs: string[] = [];
  let here: RunEndAt | null = pen.from, first: RunEndAt | null = null;
  while (here && !runs.includes(here.id)) {
    const at: RunEndAt = here, r: DrawnRun = d.runs.find((x) => x.id === at.id)!;
    const other: 0 | 1 = at.end ? 0 : 1, p = endOf(r, other);
    runs.push(r.id);
    points.push(p);
    first = { id: r.id, end: other };
    const next = joinedAt(d, r, other);
    here = next.length === 1 ? { id: next[0]!.id, end: next[0]!.end } : null;
  }
  return { points, runs, first };
}

export interface AimIn {
  /** the tool in use */
  tool: "line" | "ds";
  pen: Pen | null;
  /** the storey of the next line */
  story: Story;
  /** inches in one pixel */
  px: number;
  /** a photo lies under the drawing: the house is followed as it is, not by whole feet */
  photo: boolean;
  /** the end of the line just finished: it is not offered again till the aim has left it */
  rest?: P | null;
}

/** what the aim at `p` points at */
export function aimTarget(d: Drawing, p: P, o: AimIn): Aim | null {
  const { px } = o;
  if (o.tool === "ds") {
    let best: { q: P; d: number; id: string } | null = null;
    for (const r of d.runs) {
      const n = runWork(r) === "remove" ? null : nearOn(r, p);
      if (n && n.d < DS_PX * px && (!best || n.d < best.d)) best = { ...n, id: r.id };
    }
    if (!best) return null;
    const at = projectOnRun(d.runs.find((r) => r.id === best.id)!, best.q).atIn;
    return { p: best.q, kind: "ds", run: { id: best.id, end: 0 }, there: d.downspouts.some((s: DrawnDownspout) => s.runId === best.id && Math.abs(s.atIn - at) < DS_SAME_IN) };
  }
  const pen = o.pen, line = pen ? penLine(d, pen) : null, n = line?.points.length ?? 0;
  const story = pen ? pen.story : o.story, own = new Set(line?.runs);
  const near: { d: number; a: Aim }[] = [];
  const take = (q: P, reach: number, a: Omit<Aim, "p">) => { const at = far(q, p); if (at < reach * px) near.push({ d: at, a: { p: q, ...a } }); };
  const nearest = (): Aim | null => near.sort((x, y) => x.d - y.d)[0]?.a ?? null;
  // the beginning of this very line: three points at least, and nothing else joined there
  const start = line?.points[n - 1];
  if (pen && start && n > 2 && endsAt(d, start, story).length === 1) take(start, ENDS_PX, { kind: "close" });
  for (const r of d.runs) {
    if (own.has(r.id) || storyOf(r.attrs.story) !== story) continue;
    for (const end of [0, 1] as const) {
      const q = endOf(r, end);
      if (isFree(d, r, end) && !(o.rest && far(q, o.rest) <= SAME_POINT_IN)) take(q, ENDS_PX, { kind: pen ? "join" : "cont", run: { id: r.id, end } });
    }
  }
  /** a mark holds the point, not the angle: the corner is said when it is a step all the same */
  const cornered = (a: Aim): Aim => {
    if (!pen || n < 2 || far(a.p, pen.at) < 1) return a;
    const turn = Math.abs(Math.atan2(Math.sin(ang(pen.at, a.p) - ang(line!.points[1]!, pen.at)), Math.cos(ang(pen.at, a.p) - ang(line!.points[1]!, pen.at)))) / rad, step = Math.round(turn / 45) * 45;
    return Math.abs(turn - step) < 1 ? { ...a, deg: 180 - step } : a;
  };
  const ended = nearest();
  if (ended) return cornered(ended);
  for (const r of d.runs) for (const q of [r.a, r.b]) if (!pen || far(q, pen.at) > SAME_POINT_IN) take(q, NEAR_PX, { kind: "vert" });
  const vert = nearest();
  if (vert) return cornered(vert);

  const from = pen?.at ?? null;
  let held: (Aim & { u: P }) | null = null;
  if (from && pen && far(from, p) > 24 * px) {
    const L = far(from, p), a = ang(from, p);
    // by the side before it; a first side — by the nearest gutter, on a blank sheet by the sheet itself
    let base: { a: number; tol: number; prev: boolean } | null = null;
    if (n > 1) base = { a: ang(line!.points[1]!, from), tol: TURN_DEG, prev: true };
    else {
      let b: { d: number; a: number } | null = null;
      for (const r of d.runs) { const q = nearOn(r, from).d; if (!b || q < b.d) b = { d: q, a: ang(r.a, r.b) }; }
      base = b ? { a: b.a, tol: BESIDE_DEG, prev: false } : o.photo ? null : { a: 0, tol: TURN_DEG, prev: false };
    }
    if (base) {
      const m = Math.round((a - base.a) / (45 * rad)), w = base.a + m * 45 * rad;
      const off = Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w)));
      if (off < base.tol * rad * (m % 2 ? SLANT : 1) && Math.sin(off) * L < NEAR_PX * px) {
        const u = dir(w);
        let q = along(from, u, (p[0] - from[0]) * u[0] + (p[1] - from[1]) * u[1]), lined: P | undefined;
        if (start && n > 2) {
          const w0 = ang(start, line!.points[n - 2]!);
          for (const k of [90, 0, 45, 135]) {
            const x = meet(from, u, start, dir(w0 + k * rad));
            if (x && far(x, q) < LINED_PX * px && far(x, from) > 20 * px) { q = x; lined = start; break; }
          }
        }
        const turn = Math.abs(m % 8), back = Math.min(turn, 8 - turn);
        held = { p: q, kind: "ang", u, ...(base.prev ? { deg: 180 - 45 * back } : {}), ...(lined ? { lined } : {}) };
      }
    }
  }
  let body: { q: P; d: number; r: DrawnRun } | null = null;
  for (const r of d.runs) if (!own.has(r.id)) { const x = nearOn(r, p); if (x.d < NEAR_PX * px && (!body || x.d < body.d)) body = { ...x, r }; }
  const plain = (a: Aim & { u?: P }): Aim => { const { u: _u, ...rest } = a; return { ...rest, p: whole(rest.p) }; };
  if (body) {
    const x = held && from ? meet(from, held.u, body.r.a, dir(ang(body.r.a, body.r.b))) : null;
    return plain(held && x && far(x, p) < NEAR_PX * 1.4 * px ? { ...held, p: x, lined: undefined, on: true } : { p: body.q, kind: "on", on: true });
  }
  // (the last point is still under the aim: no side yet, nothing takes the sheet a foot away from it)
  if (!o.photo && from && !held?.lined && far(from, p) >= Math.max(STEP_PX * px, FOOT / 2)) {
    const q = held?.p ?? p, L = Math.max(1, Math.round(far(from, q) / FOOT)) * FOOT;
    const a = plain({ ...(held ?? { kind: "ft" as const }), p: along(from, dir(ang(from, q)), L) });
    // a foot aslant is less than a foot between whole inches: outwards then, or it is no gutter
    const at = far(from, a.p) < MIN_RUN_IN ? (a.p.map((x, i) => x + Math.sign(x - from[i]!)) as P) : a.p;
    return { ...a, p: at, len: L };
  }
  return plain(held ?? { p, kind: "free" });
}

/** what the button says: one word for what a press does */
export type AimWord = "point" | "newLine" | "close" | "join" | "cont" | "ds" | "there" | "taken";
export function aimWord(a: Pick<Aim, "kind" | "there" | "deg"> | null, o: { tool: "line" | "ds"; pen: boolean; any: boolean }): AimWord {
  if (o.tool === "ds") return a?.there ? "there" : "ds";
  if (a?.kind === "close" || a?.kind === "join" || a?.kind === "cont") return a.kind;
  if (o.pen && a?.deg === 0) return "taken"; // back along the side it came by
  return o.pen || !o.any ? "point" : "newLine";
}

/** the two points are one place under the aim: «сначала сдвиньте» */
export const tooNear = (pen: Pen, a: Aim, px: number): boolean => a.kind !== "close" && (far(pen.at, a.p) < STEP_PX * px || far(pen.at, a.p) < MIN_RUN_IN);

/** how long the side under the aim is */
export const aimLen = (pen: Pen, a: Aim): number => a.len ?? Math.round(far(pen.at, a.p));

/**
 * The side from the line's last point to the aim. Straight on from a gutter's end it is the same gutter, longer (founder 09.11: «45 ft and 10 ft — must be one, 55 ft») — but only
 * when it IS straight: the point stands exactly where the aim was. `why` — lies along a gutter that is there: nothing is made.
 */
export function leadTo(d: Drawing, pen: Pen, a: Aim, newRun: { id: string; attrs: DrawnRun["attrs"] }): { d: Drawing; from: RunEndAt } | { why: "dup" | "overlap" | "short" } {
  const attrs = { ...newRun.attrs, story: pen.story };
  const r = pen.from && d.runs.find((x) => x.id === pen.from!.id);
  if (r && pen.from) {
    const back = endOf(r, pen.from.end ? 0 : 1), u = dir(ang(back, pen.at)), v = sub(a.p, pen.at);
    const ahead = v[0] * u[0] + v[1] * u[1], off = Math.abs(v[0] * u[1] - v[1] * u[0]);
    if (ahead > 0 && off <= 1) {
      const why = lineRefused({ ...d, runs: d.runs.filter((x) => x.id !== r.id) }, pen.at, a.p, pen.story, 1);
      if (why) return { why };
      const grown = extendRun(d, pen.at, a.p, attrs);
      // (its end exactly on the aim: another line's end is met, not passed by an inch)
      if (grown) return { d: { ...grown, runs: grown.runs.map((x) => (x.id === r.id ? { ...x, [pen.from!.end ? "b" : "a"]: a.p, ...(r.lengthIn !== undefined || a.len !== undefined ? { lengthIn: runLengthIn(r) + aimLen(pen, a) } : {}) } : x)) }, from: pen.from };
    }
  }
  const why = lineRefused(d, pen.at, a.p, pen.story, 1);
  if (why) return { why };
  const next = addRun(d, newRun.id, pen.at, a.p, attrs);
  if (next === d) return { why: "short" };
  const said = a.len !== undefined && a.len !== Math.round(far(pen.at, a.p));
  return { d: said ? { ...next, runs: next.runs.map((x) => (x.id === newRun.id ? { ...x, lengthIn: a.len } : x)) } : next, from: { id: newRun.id, end: 1 } };
}

/** which line each drawing of the history was led with: «Назад» brings back not the drawing only, but where its line goes on from */
export function penBook() {
  const of = new WeakMap<Drawing, Pen | null>();
  return {
    put: (d: Drawing, pen: Pen | null) => { of.set(d, pen); },
    has: (d: Drawing) => of.has(d),
    at: (d: Drawing): Pen | null => penNow(d, of.get(d) ?? null),
  };
}

/** the gutters whose downspouts are counted together with this one's (a corner taken apart parts them) */
export const lineOf = (d: Drawing, runId: string): ReadonlySet<string> => new Set(chains(liveRuns(d)).find((c) => c.includes(runId)) ?? [runId]);

/**
 * A downspout put by hand on the line led (`next`; `base` — the drawing its additions are told against): the automatic one NOT SEEN on the sheet
 * gives way to it, as the count asks (`recount`); one that is seen stays where it is — nothing goes from under the eyes in silence.
 */
export function handOn(base: Drawing, next: Drawing, line: ReadonlySet<string>, recount: (d: Drawing) => Drawing): Drawing {
  const had = new Set(base.downspouts.map((x) => x.id)), own = (x: DrawnDownspout) => !!x.auto && line.has(x.runId);
  const made = recount(next), want = made.downspouts.filter(own).length, seen = next.downspouts.filter((x) => own(x) && had.has(x.id)).length;
  const hidden = made.downspouts.filter((x) => own(x) && !had.has(x.id)).slice(0, Math.max(0, want - seen));
  return { ...made, downspouts: [...next.downspouts.filter((x) => !own(x) || had.has(x.id)), ...hidden] };
}

/**
 * The line led when the photo got another scale (`was` → `now`; `to` — the same change for any drawing of before): it goes on from its gutter's end; a point alone has no
 * place any more. The automatic downspouts are put afresh then, under new names — the ones that were there before the line keep being those.
 */
export function carryPen(pen: Pen | null, was: Drawing, now: Drawing, to: (d: Drawing) => Drawing): Pen | null {
  if (!pen?.from) return null;
  const base = to(pen.base), stood = new Map(was.downspouts.map((x) => [x.id, x])), line = lineOf(now, pen.from.id), left = now.downspouts.filter((x) => x.auto && line.has(x.runId));
  const take = (fit: (x: DrawnDownspout) => boolean) => { const i = left.findIndex(fit); return i < 0 ? undefined : left.splice(i, 1)[0]!; };
  // where each of them stood before the change (it may have gone to the new end since the line began); the ones of `base` by place in the list: `to` names them anew
  const olds = pen.base.downspouts.filter((x) => x.auto && line.has(x.runId)).map((x) => stood.get(x.id) ?? x).sort((a, b) => a.atIn - b.atIn), same = new Map<string, DrawnDownspout>();
  // the same one, else one on the same gutter, else any of this line
  const fits: ((x: DrawnDownspout, y: DrawnDownspout) => boolean)[] = [(x, y) => y.id === x.id, (x, y) => y.runId === x.runId, () => true];
  for (const fit of fits) {
    for (const x of olds) {
      const y = same.has(x.id) ? undefined : take((z) => fit(x, z));
      if (y) same.set(x.id, y);
    }
  }
  const names = [...same.values()], kept = base.downspouts.filter((x) => !(x.auto && line.has(x.runId)));
  const autos = base.downspouts.filter((x) => x.auto && line.has(x.runId)).map((x, i) => {
    const y = names[i] ?? take((z) => z.runId === x.runId) ?? take(() => true); // (a bigger scale: the line of before may want more than it had)
    return y ? { ...x, id: y.id } : x;
  });
  return penNow(now, { ...pen, base: { ...base, downspouts: [...kept, ...autos] } });
}

/** all the program did in this step it did on these gutters */
export function onLine({ was, next }: DsStep, line: ReadonlySet<string>): boolean {
  const had = new Set(was.downspouts.map((x) => x.id)), has = new Set(next.downspouts.map((x) => x.id));
  return [...next.downspouts.filter((x) => !had.has(x.id)), ...was.downspouts.filter((x) => !has.has(x.id))].every((x) => line.has(x.runId));
}

/** the drawing for the sheet: without the automatic downspouts that came with the line still led; the ones that stood before it stay seen */
export function notYet(d: Drawing, pen: Pen): Drawing {
  if (!pen.from) return d;
  const line = lineOf(d, pen.from.id), had = new Set(pen.base.downspouts.map((x) => x.id)), hid = (x: DrawnDownspout) => !!x.auto && line.has(x.runId) && !had.has(x.id);
  return d.downspouts.some(hid) ? { ...d, downspouts: d.downspouts.filter((x) => !hid(x)) } : d;
}

/** what the program did with the downspouts of the line from its first point to its last, as one step — said by the same rule as any edit's (`dsStep`): a new line comes with its own in silence */
export function ledStep(base: Drawing, d: Drawing, runId: string): DsStep | null {
  const line = lineOf(d, runId), had = new Set(base.downspouts.map((x) => x.id)), has = new Set(d.downspouts.map((x) => x.id));
  const was = { ...d, downspouts: [...d.downspouts.filter((x) => !x.auto || !line.has(x.runId) || had.has(x.id)), ...base.downspouts.filter((x) => x.auto && line.has(x.runId) && !has.has(x.id))] };
  return dsStep(base, was, d);
}

/** «Добавить угол»: the gutter in two halves with a joint between them to be pulled; what it is made of, its downspouts and its ends stay where they are */
export function splitMiddle(d: Drawing, id: string, newId: string): { d: Drawing; at: P } | null {
  const i = d.runs.findIndex((r) => r.id === id), r = d.runs[i];
  if (!r) return null;
  const L = far(r.a, r.b);
  if (L < 2 * MIN_RUN_IN) return null;
  const at = whole([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]);
  const all = runLengthIn(r), cut = far(r.a, at) / L, one = Math.round(all * cut), two = all - one;
  const typed = r.lengthIn !== undefined;
  /** what an end carries goes with that end */
  const keep = <T,>(v: { a?: T; b?: T } | undefined, k: "a" | "b") => (v?.[k] !== undefined ? { [k]: v[k] } : undefined);
  const half = (k: "a" | "b"): DrawnRun => {
    const { cornerMethod, cornerDeg, noSplash, openEnds, dsAutoOff, guardsIn, checkOk: _ok, ...rest } = r.attrs;
    const { noCap, lengthIn: _l, ph: _ph, byPhoto: _by, seq: _s, ...own } = r;
    const len = k === "a" ? one : two;
    // a guard on a part of it is counted from its start: the first half has it, what is over goes on to the second
    const feet = r.attrs.guardBy === "part" && guardsIn !== undefined ? Math.max(0, Math.min(len, guardsIn - (k === "a" ? 0 : one))) : guardsIn === undefined ? undefined : Math.round((guardsIn * len) / (all || 1));
    const said = { cornerMethod: keep(cornerMethod, k), cornerDeg: keep(cornerDeg, k), noSplash: keep(noSplash, k), openEnds: keep(openEnds, k), dsAutoOff: k === "a" ? dsAutoOff : undefined, guardsIn: feet || undefined };
    const attrs = { ...rest, ...Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined)) } as DrawnRun["attrs"];
    if (!feet) delete attrs.guardBy;
    const caps: [boolean, boolean] | undefined = noCap && (k === "a" ? [noCap[0], false] : [false, noCap[1]]);
    return {
      ...own, ...(k === "a" ? { b: at, ...(r.seq !== undefined ? { seq: r.seq } : {}), ...(r.ph ? { ph: r.ph } : {}) } : { id: newId, a: at }),
      ...(typed ? { lengthIn: len } : {}), ...(r.byPhoto ? { byPhoto: true as const } : {}), ...(caps?.some(Boolean) ? { noCap: caps } : {}), attrs,
    };
  };
  const downspouts = d.downspouts.map((s) => {
    if (s.runId !== id) return s;
    const { along: _a, ...x } = s;
    return s.atIn <= one ? x : { ...x, runId: newId, atIn: s.atIn - one };
  });
  return { d: { ...d, runs: [...d.runs.slice(0, i), half("a"), half("b"), ...d.runs.slice(i + 1)], downspouts }, at };
}
