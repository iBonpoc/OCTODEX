/**
 * «Обвести по фото» — the ruler gives the picture its scale (#3557, founder 25.12: «в одно все… объединить»; DS §19а «Снимок сразу на
 * холсте»). Pure. One way, always the same: the picture lies on the canvas; the FIRST line drawn over it is a ruler along something of a known
 * length; then the house is traced, each side with its length at once.
 *  - The ruler is `underlay.scale` — the same two points of the sheet and the length between them the step «Масштаб» writes: an older app
 *    understands it. It is never a gutter: no part, no estimate, no downspout. `trace` tells such a plan from one kept before (that one: as it was).
 *  - A gutter traced over it remembers its two ends ON THE PHOTO (`ph`). Another length of the ruler moves every such gutter to where those ends
 *    are now (`follow`) — always from the photo, never from the inches it had: any number of corrections ending in 40 ft is one entry of 40 ft.
 *  - A length entered by hand is the gutter's own: it stays, what is joined moves with it — `setLength`, the rule of every drawing.
 *  - The lines that were there before the picture (`own`) stay as they are: the picture is fitted to them, its middle on theirs.
 *  - Nothing is traced while there is no scale: a gutter without a length does not exist.
 */
import type { History } from "./edit";
import { LEN_UNITS, type LenUnit } from "./format";
import { setLength } from "./edit";
import { apply, calibrate, invert, MIN_CALIBRATION_PAPER_IN, straighten, type H, type Paper, type Pt, type Underlay } from "./underlay";
import { boxCorners, planArea, UNDERLAY_BOX } from "./underlayPlace";
import { drawnLengthIn, runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../geometry";

/** how long the longer side of a picture with no scale is drawn over an empty canvas */
export const PROVISIONAL_IN = 2400;
export type Sheet = { corners: [Pt, Pt, Pt, Pt]; paper: Paper; landscape: boolean };
/** the lines the picture was put under: the start of their ids, the middle they lie about, how long the picture's longer side is drawn till it is measured */
interface Own { ids: string[]; mid: Pt; span: number }

/** the unit the ruler was entered in (a map's bar: «9 м») — its label says it so; the gutters stay in the company's format. A key of the underlay's JSON (spec 83 §8 №5) */
export const rulerUnit = (u: Underlay | null | undefined): LenUnit | null => (LEN_UNITS as readonly unknown[]).includes(u?.rulerUnit) ? (u!.rulerUnit as LenUnit) : null;
/** a picture put this way: the ruler is its scale, the gutters drawn over it follow it */
export const traced = (u: Underlay | null | undefined): u is Underlay & { trace: true } => !!u && u.trace === true;
/** the picture lies on the canvas, its ruler is not drawn yet */
export const planWaits = (u: Underlay | null | undefined): boolean => traced(u) && !u.scale;

const ID_LEN = 8;
const ownOf = (u: Underlay): Own | null => {
  const o = u.own as Partial<Own> | undefined;
  return o && Array.isArray(o.ids) && Array.isArray(o.mid) && typeof o.span === "number" && o.span > 0 ? (o as Own) : null;
};

/** a new picture's underlay: on the canvas at once; `shot` — a photo or a screenshot, drawn brighter than a paper sheet. `lines` — what is drawn already */
export function waitingPlan(photoId: string, s: Sheet, lines: readonly DrawnRun[] = [], /** `wholeScreen` */ screen?: number): Underlay {
  const u: Underlay = { photoId, corners: s.corners, paper: s.paper, landscape: s.landscape, scale: null, trace: true, shot: true, ...(screen ? { screen } : {}) };
  if (!lines.length) return u;
  const xs = lines.flatMap((r) => [r.a[0], r.b[0]]), ys = lines.flatMap((r) => [r.a[1], r.b[1]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const own: Own = { ids: lines.map((r) => r.id.slice(0, ID_LEN)), mid: [(x0 + x1) / 2, (y0 + y1) / 2], span: Math.max(120, Math.round(Math.max(x1 - x0, y1 - y0) * 1.6)) };
  return { ...u, own };
}

/**
 * A bar of feet and metres on one line (canvas/scaleBar.ts): where the line's beginning goes when the unit is picked. Nearer to a tick than half the way
 * between the two, it stands on that tick, put right by hand or not: it goes to the picked unit's one, the correction with it. Farther from both — it was put
 * there by hand and stays. The line's other end is common to both and has no say.
 */
export function unitTick(a: P, from: { ft: P; m: P }, unit: "ft" | "m"): P {
  const far = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const on = [from.ft, from.m].find((q) => far(a, q) < far(from.ft, from.m) / 2);
  return on ? [from[unit][0] + a[0] - on[0], from[unit][1] + a[1] - on[1]] : a;
}

/**
 * The same bar gives two scales — the founder's: 50 ft in 146 px, 20 m in 195 px, 1.8 % apart: a map draws each to a whole point of the screen. The one that gives MORE inches to a pixel is
 * taken («главное, чтобы не в меньшую», docs/specs/83 §8.3): the number and the unit stay as picked, the line's beginning goes aside by a pixel or so. Not on its tick, or the
 * number is not this bar's — as it is.
 */
export function moreTick(line: { a: P; b: P }, from: { ft: P; m: P; end: P; mPerFt: number }, unit: "ft" | "m", lengthIn: number): { a: P; b: P } {
  const far = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const mine = lengthIn / far(line.a, line.b), other = unit === "ft" ? "m" : "ft";
  const ft = lengthIn / 12, its = unit === "ft" ? ft * from.mPerFt * M_IN : ((lengthIn / M_IN) / from.mPerFt) * 12;
  const more = its / far(from[other], from.end), k = mine / more;
  const still = Math.max(far(line.a, from[unit]), far(line.b, from.end)) <= far(from[unit], from.end) * 1e-3; // put by hand — the hand is right
  if (!still || !(k < 1) || k < 1 - TICKS_APART) return line;
  return { a: [line.b[0] + (line.a[0] - line.b[0]) * k, line.b[1] + (line.a[1] - line.b[1]) * k], b: line.b };
}
const M_IN = 1000 / 25.4;
/** two ticks of one bar are not farther apart than this; farther — the number entered is another bar's */
const TICKS_APART = 0.04;

/**
 * The height of the storey (docs/specs/83 §8, the founder 02.01.2027: «правка на высоту… когда я меняю этажность»). Google Earth looks straight down from a height `H`; an eave `h` above the
 * ground is nearer to it and looks larger than the ground its scale bar is of: H ÷ (H − h) times. So a gutter read off such a picture is its length by the ruler × (1 − h ÷ H).
 *  - `H` — from how much ground the WHOLE screen took and the camera's angle (35° over the screen's height, measured on the web app);
 *  - `h` — a careful height of the eave: real ones are mostly higher, so what is left is a little more than the truth, never less;
 *  - only a picture marked `earth`, of a whole phone's screen (`screen`): a drawing made before has neither and stays as it is.
 * The DRAWING (the canvas's own, its rows, «Назад») keeps the length by the ruler: every edit, magnet and downspout works in it as in any other. The storey is taken into account where a length
 * is SAID or COUNTED — once: `readDrawing.drawnNow` for everyone who reads the rows, `told` of the canvas. So nothing adds up, and no edit takes a shortened length for its own.
 */
const LOOK = 2 * Math.tan((17.5 * Math.PI) / 180);
const EAVE_IN = 8 * 12, STOREY_IN = 9 * 12;
/** the picked picture is a phone's whole screen: how many times taller it is than the part left by the crop; undefined — a camera's photo, or cut before us: its height is not known */
export function wholeScreen(pic: { width: number; height: number }, crop: { h: number }): number | undefined {
  const r = pic.height / pic.width;
  const phone = Math.abs(r - 16 / 9) < 0.01 || (r >= 2 && r <= 2.4); // 16 : 9, and 18 : 9 … 21 : 9 — between them no phone is: cut before us
  return phone && crop.h > 0 ? Math.round((1 / crop.h) * 1e4) / 1e4 : undefined;
}
/** its scale bar is Google Earth's (`Bar.earth`), looked at by the person */
export const markEarth = (u: Underlay): Underlay => (typeof u.screen === "number" ? { ...u, earth: true } : u);
/** how high the camera was, inches of the house; undefined — not such a picture */
function cameraOf(u: Underlay | null | undefined, l0?: Lie): number | undefined {
  if (!u || u.earth !== true || typeof u.screen !== "number" || !traced(u) || !u.scale) return undefined;
  const l = l0 ?? lie(u);
  return l ? Math.round((planArea(u, l.size).h * l.per * u.screen) / LOOK) : undefined;
}
function kAt(H: number | undefined, story: unknown): number {
  const n = Math.min(4, Math.max(1, Math.round(Number(story)) || 1)), k = H ? 1 - (EAVE_IN + STOREY_IN * (n - 1)) / H : 1;
  return k > 0.5 && k < 1 ? k : 1;
}
/** what a length by the ruler is multiplied by on this storey over this plan; 1 — nothing is known of the height */
export const storeyK = (u: Underlay | null | undefined, story: unknown): number => kAt(cameraOf(u), story);
/** …of a gutter: by the plan it lies on, or — the picture taken off or replaced — by the camera it was traced under (`ph.h`): its length does not change with that */
const kOf = (r: DrawnRun, u: Underlay | null | undefined, H: number | undefined): number => (r.ph ? kAt(u && onPhoto(r, u) ? H : r.ph.h, r.attrs.story) : 1);
export const runK = (r: DrawnRun, u: Underlay | null | undefined): number => kOf(r, u, cameraOf(u));

/** the drawing with every gutter of the photo as long as its storey says, its downspouts at the same part of it. NOT to be edited or kept: for words and sums only, and never twice */
export function atStorey(d: Drawing, u: Underlay | null | undefined): Drawing {
  const H = cameraOf(u);
  if (!H && !d.runs.some((r) => r.ph?.h)) return d;
  let any = false;
  const runs = d.runs.map((r) => {
    if (!r.ph || typed(r)) return r;
    const want = Math.round(runLengthIn(r) * kOf(r, u, H));
    if (runLengthIn(r) === want) return r;
    any = true;
    return { ...r, lengthIn: want, byPhoto: true as const };
  });
  return any ? { ...d, runs, downspouts: ridden(d, runs) } : d;
}

/** the findings of «Проверка чертежа» — counted on the drawing as it is kept, the same as its automatic downspouts are, on the canvas and in the review — with the lengths as they are said */
export function saidHints<T extends { runIds: readonly string[]; lengthIn?: number }>(hints: readonly T[], kept: Drawing, told: Drawing): T[] {
  const sum = (d: Drawing, ids: readonly string[]) => d.runs.reduce((n, r) => n + (ids.includes(r.id) ? runLengthIn(r) : 0), 0);
  return hints.map((h) => { const a = h.lengthIn === undefined ? 0 : sum(kept, h.runIds), b = a && sum(told, h.runIds); return a && a !== b ? { ...h, lengthIn: Math.round((h.lengthIn! * b) / a) } : h; });
}

/**
 * A length by hand (`edit.setLength`) on a gutter of such a picture: the number is the real one, the LINE is as long as it looks on the picture — longer by the height of its storey. So «Длина
 * верна» moves nothing, and the length taken off again is the photo's as before — not one shortened twice.
 */
export function typeLength(d: Drawing, u: Underlay | null | undefined, id: string, lengthIn: number | null): Drawing {
  const r = d.runs.find((x) => x.id === id), k = r ? runK(r, u) : 1;
  if (!r || k === 1) return setLength(d, id, lengthIn);
  const as = (x: Drawing, f: (q: DrawnRun) => DrawnRun): Drawing => { const runs = x.runs.map((q) => (q.id === id ? f(q) : q)); return { ...x, runs, downspouts: ridden(x, runs) }; };
  const raw = typed(r) ? as(d, bare) : d;
  if (lengthIn === null) return typed(r) ? as(raw, (q) => ({ ...q, byPhoto: true })) : setLength(d, id, null);
  const was = runLengthIn(raw.runs.find((x) => x.id === id)!), looks = Math.abs(lengthIn / k - was) <= 1 ? was : lengthIn / k;
  return as(setLength(raw, id, looks), (q) => ({ ...q, lengthIn }));
}

/** the sheet's top-left corner, so that a picture under lines keeps its middle on theirs at any scale; none of its own — where it was */
function placeAt(u: Underlay, size: Pt, per: number): Pt | undefined {
  const o = ownOf(u);
  if (!o) return u.at;
  const a = planArea(u, size);
  return [o.mid[0] - (a.x + a.w / 2) * per, o.mid[1] + (a.y + a.h / 2) * per];
}
const withAt = (u: Underlay, at: Pt | undefined): Underlay => (at ? { ...u, at } : u);

/** the underlay as the canvas draws it: one that waits — at a provisional scale; any other — itself */
export function shownPlan<U extends Underlay | undefined>(u: U): U {
  if (!u || !planWaits(u)) return u;
  const st = straighten(boxCorners(u.corners), u.paper, u.landscape);
  if (!st) return u;
  const a = planArea(u, st.size);
  const per = (ownOf(u)?.span ?? PROVISIONAL_IN) / Math.max(a.w, a.h);
  return withAt({ ...u, scale: { a: [0, 0], b: [st.size[0], 0], lengthIn: per * st.size[0] } }, placeAt(u, st.size, per)) as U;
}

/** how the plan lies now: the photo ↔ the sheet, the house's inches per inch of the sheet, where the sheet's corner is */
interface Lie { h: H; inv: H; per: number; at: Pt; size: Pt }
function lie(u0: Underlay | null | undefined): Lie | null {
  if (!u0) return null;
  const u = shownPlan(u0);
  const st = straighten(boxCorners(u.corners), u.paper, u.landscape);
  const inv = st && invert(st.h);
  const per = u.scale && calibrate(u.scale.a, u.scale.b, u.scale.lengthIn);
  return st && inv && per ? { h: st.h, inv, per, at: u.at ?? [0, 0], size: st.size } : null;
}
/** the house's inches per inch of the sheet, as drawn (0 — nothing drawn) */
export const planPer = (u: Underlay | null | undefined): number => lie(u)?.per ?? 0;
const sheetAt = (l: Lie, p: P): Pt => [(p[0] - l.at[0]) / l.per, (l.at[1] - p[1]) / l.per];
const canvasAt = (l: Lie, s: Pt): P => [l.at[0] + s[0] * l.per, l.at[1] - s[1] * l.per];

/** a point of the PHOTO (0..1 across and down) on the canvas — where a line found on the picture lies: `usePlanRuler.drew` takes its ends and its length (#3557: the scale bar of a map) */
export function photoPoint(u: Underlay | null | undefined, p: Pt): P | null {
  const l = lie(u);
  const s = l && apply(l.h, [p[0] * UNDERLAY_BOX, p[1] * UNDERLAY_BOX]);
  return l && s ? canvasAt(l, s) : null;
}

/** the ruler on the canvas; null — none (it is not drawn yet, or the plan is of the way before) */
export function rulerOf(u: Underlay | null | undefined): { a: P; b: P; lengthIn: number } | null {
  const l = traced(u) && u.scale ? lie(u) : null;
  return l && u?.scale ? { a: canvasAt(l, u.scale.a), b: canvasAt(l, u.scale.b), lengthIn: u.scale.lengthIn } : null;
}

/** how far `p` is from the line `a`–`b`: the ruler pressed */
export function nearLine(p: P, a: P, b: P): number {
  const [vx, vy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);
}

const fine = (p: Pt): Pt => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];

/** the plan with its ruler `lengthIn` long: `line` — just drawn on the canvas; none — the one it has. `k` — how many times bigger it is than it was, about `at` */
export function setRuler(u: Underlay | null | undefined, lengthIn: number, line?: { a: P; b: P }, unit?: LenUnit | null): { underlay: Underlay; k: number; at: Pt } | null {
  const l = traced(u) ? lie(u) : null;
  if (!u || !l || !(lengthIn > 0) || !Number.isFinite(lengthIn)) return null;
  const [a, b] = line ? [fine(sheetAt(l, line.a)), fine(sheetAt(l, line.b))] : [u.scale?.a, u.scale?.b];
  return a && b ? putScale(unit === undefined ? u : { ...u, rulerUnit: unit ?? undefined }, { a, b, lengthIn }) : null;
}
/** the plan with this very scale — «Вернуть» of a correction: its ends on the sheet and its length as they were */
export function putScale(u: Underlay | null | undefined, scale: NonNullable<Underlay["scale"]>): { underlay: Underlay; k: number; at: Pt } | null {
  const l = traced(u) ? lie(u) : null;
  const per = l && calibrate(scale.a, scale.b, scale.lengthIn);
  if (!u || !l || !per) return null;
  return { underlay: withAt({ ...u, scale }, placeAt(u, l.size, per)), k: ownOf(u) ? 1 : per / l.per, at: l.at };
}

/** the ruler's points stand so near each other that a pixel of the photo is the scale: no length is taken from them, the window says so (review of #5363 №3).
 *  The limit is of the PHOTO, not of the screen — `MIN_CALIBRATION_PAPER_IN` is 13 px of a tall screenshot kept at 945 × 2048, 21 px of a 4:3 photo: a map's small bar
 *  brought near by a zoom goes in; under it a pixel at each end is a tenth of the length, and no zoom helps */
export function tooClose(u: Underlay | null | undefined, line: { a: P; b: P } | null | undefined): boolean {
  const l = line && traced(u) ? lie(u) : null;
  if (!l || !line) return false;
  const [a, b] = [fine(sheetAt(l, line.a)), fine(sheetAt(l, line.b))];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < MIN_CALIBRATION_PAPER_IN;
}

/** a picture of a house is not narrower than this, nor wider: a ruler that makes it so is asked about once more (a slip: 6 for 60, inches for feet) */
export const PHOTO_MIN_W_IN = 20 * 12;
export const PHOTO_MAX_W_IN = 3000 * 12;
/** how wide the whole photo is with this ruler, when that is not believable; null — it is (or there is nothing to say) */
export function oddWidth(u: Underlay | null | undefined, lengthIn: number, line?: { a: P; b: P }): number | null {
  const r = setRuler(u, lengthIn, line);
  const l = r && lie(r.underlay);
  if (!r || !l) return null;
  const w = planArea(r.underlay, l.size).w * l.per;
  return w < PHOTO_MIN_W_IN || w > PHOTO_MAX_W_IN ? w : null;
}

/** the gutters traced over this very photo */
export const tracedOver = (d: Pick<Drawing, "runs">, u: Underlay | null | undefined): string[] => (u ? d.runs.filter((r) => onPhoto(r, u)).map((r) => r.id) : []);

const whole = (p: P): P => [Math.round(p[0]), Math.round(p[1])];
const eq = (p: P, q: P) => p[0] === q[0] && p[1] === q[1];
/** a photo's point on the canvas; null — beyond the sheet's horizon */
const toCanvas = (l: Lie, q: Pt): P | null => { const s = apply(l.h, q); return s && whole(canvasAt(l, s)); };
const toPhoto = (l: Lie, p: P): Pt | null => { const q = apply(l.inv, sheetAt(l, p)); return q && fine(q); };

const onPhoto = (r: DrawnRun, u: Underlay): r is DrawnRun & { ph: NonNullable<DrawnRun["ph"]> } => r.ph?.p === u.photoId;
/** a length entered by hand: the gutter's own, no ruler changes it */
const typed = (r: DrawnRun): r is DrawnRun & { lengthIn: number } => r.lengthIn !== undefined && !r.byPhoto;
const bare = ({ lengthIn: _l, byPhoto: _b, ...r }: DrawnRun): DrawnRun => r;
const sameK = (k: number, per: number) => Math.abs(k - per) <= per * 1e-9;

/**
 * The gutters of the photo (and those in `also`) remember where they stand now. An end that stands where its photo's point is keeps the point; ends
 * that meet have one point, so no correction of the ruler parts them. `raw` — where the finger really was: finer than the canvas's whole inch.
 */
function hold(d: Drawing, u: Underlay, l: Lie, also: ReadonlySet<string> = new Set(), raw: readonly P[] = []): Drawing {
  const at = new Map<string, Pt>();
  const mine = d.runs.filter((r) => onPhoto(r, u));
  for (const r of mine) for (const [p, q] of [[r.a, r.ph.a], [r.b, r.ph.b]] as [P, Pt][]) {
    const c = toCanvas(l, q);
    if (c && eq(c, p) && !at.has(p.join())) at.set(p.join(), q);
  }
  const point = (p: P): Pt | null => {
    const had = at.get(p.join());
    if (had) return had;
    const f = raw.find((x) => eq(whole(x), p));
    const q = toPhoto(l, f ?? p);
    if (q) at.set(p.join(), q);
    return q;
  };
  let any = false;
  const H = cameraOf(u, l);
  const runs = d.runs.map((r) => {
    if (!onPhoto(r, u) && !also.has(r.id)) return r;
    const a = point(r.a), b = point(r.b);
    if (!a || !b || (onPhoto(r, u) && eq(a, r.ph.a) && eq(b, r.ph.b) && sameK(r.ph.k, l.per))) return r;
    any = true;
    return { ...r, ph: { p: u.photoId, a, b, k: l.per, ...(H ? { h: H } : {}) } };
  });
  return any ? { ...d, runs } : d;
}

/** the drawing as the plan is now: every gutter of its photo where its ends on the photo are. The same drawing back when nothing moved */
export function follow(d: Drawing, u: Underlay | null | undefined): Drawing {
  const l = traced(u) && u.scale ? lie(u) : null;
  if (!u || !l || !d.runs.some((r) => onPhoto(r, u))) return d;
  // an end joined to a line that stays (one from before the picture) stays with it
  const fixed = new Set(d.runs.filter((r) => !onPhoto(r, u)).flatMap((r) => [r.a.join(), r.b.join()]));
  const H = cameraOf(u, l);
  const put = d.runs.map((r0): DrawnRun => {
    if (!onPhoto(r0, u)) return r0;
    const r = H && r0.ph.h !== H ? { ...r0, ph: { ...r0.ph, h: H } } : r0; // (the ruler corrected: the camera is higher or lower; kept with the gutter for the day the picture goes)
    const a = fixed.has(r.a.join()) ? r.a : toCanvas(l, r.ph.a), b = fixed.has(r.b.join()) ? r.b : toCanvas(l, r.ph.b);
    if (!a || !b || (eq(a, r.a) && eq(b, r.b))) return r;
    return typed(r) ? { ...r, a, b } : { ...bare(r), a, b, byPhoto: true };
  });
  let x: Drawing = { ...d, runs: put, downspouts: [] };
  for (const r of put) {
    // a length by hand, the scale not the one it was entered at: the same length on the drawing again, what is joined moves with it
    if (!onPhoto(r, u) || !typed(r) || sameK(r.ph.k, l.per)) continue;
    const now = x.runs.find((o) => o.id === r.id)!;
    const looks = r.lengthIn / kOf(r, u, H);
    if (Math.abs(drawnLengthIn(now) - looks) > 1) x = setLength({ ...x, runs: x.runs.map((o) => (o === now ? bare(o) : o)) }, r.id, looks);
    if (looks !== r.lengthIn) x = { ...x, runs: x.runs.map((o) => (o.id === r.id ? { ...o, lengthIn: r.lengthIn } : o)) };
  }
  const was = new Map(d.runs.map((r) => [r.id, r]));
  if (x.runs.every((r) => { const w = was.get(r.id)!; return eq(r.a, w.a) && eq(r.b, w.b) && r.ph?.h === w.ph?.h; })) return d;
  return { ...d, runs: x.runs, downspouts: ridden(d, x.runs) };
}

/** the downspouts at the same part of their gutters (`along`, kept from the first time: nothing adds up) */
function ridden(d: Drawing, runs: readonly DrawnRun[]): DrawnDownspout[] {
  const was = new Map(d.runs.map((r) => [r.id, r]));
  const now = new Map(runs.map((r) => [r.id, r]));
  return d.downspouts.map((s) => {
    const w = was.get(s.runId), n = now.get(s.runId);
    if (!w || !n || w === n) return s;
    const L0 = runLengthIn(w) || 1;
    const t = s.along !== undefined && Math.round(s.along * L0) === s.atIn ? s.along : Math.round((s.atIn / L0) * 1e6) / 1e6;
    return { ...s, atIn: Math.round(t * runLengthIn(n)), along: t };
  });
}

/** what a person's edit made: a gutter of the photo that was moved is remembered where it is now. The same drawing back when none was */
export function settle(d: Drawing, u: Underlay | null | undefined): Drawing {
  const l = traced(u) && u.scale ? lie(u) : null;
  return !u || !l || follow(d, u) === d ? d : hold(d, u, l);
}

/**
 * A finished edit on a plan with its ruler. A new gutter is the photo's: «≈» until a length is entered by hand. `finger` — the edit was a drag:
 * a side of the photo whose length it changed is «≈» again; `raw` — where the finger was.
 */
export function anchor(next: Drawing, prev: Drawing, u: Underlay | null | undefined, finger = false, raw: readonly P[] = []): Drawing {
  const l = traced(u) && u.scale ? lie(u) : null;
  if (!u || !l) return next;
  const was = new Map(prev.runs.map((r) => [r.id, r]));
  const own = new Set(ownOf(u)?.ids);
  const fresh = new Set<string>();
  let any = false;
  const runs = next.runs.map((r) => {
    const p = was.get(r.id);
    let x = r;
    if (!p && !r.ph && !own.has(r.id.slice(0, ID_LEN))) {
      fresh.add(r.id);
      if (r.lengthIn === undefined) x = { ...r, byPhoto: true };
    } else if (p && p !== r && finger && onPhoto(r, u) && typed(r) && runLengthIn(p) !== runLengthIn(r)) x = { ...r, byPhoto: true };
    if (x !== r) any = true;
    return x;
  });
  let d = any ? { ...next, runs } : next;
  for (const r of runs) {
    // (on a picture with a height the length by hand was shorter than its line: the downspouts were counted along the hand's)
    const p = was.get(r.id), k = p && typed(p) && !typed(r) && r.ph ? runK(p, u) : 1;
    if (k !== 1) d = { ...d, downspouts: d.downspouts.map((s) => (s.runId === r.id && prev.downspouts.some((x) => x.id === s.id && x.atIn === s.atIn) ? { ...s, atIn: Math.min(runLengthIn(r), Math.round((s.atIn * drawnLengthIn(p!)) / runLengthIn(p!))) } : s)) };
  }
  return settle(fresh.size ? hold(d, u, l, fresh, raw) : d, u);
}

/**
 * The scale went from `was` to `now` (the ruler corrected here or on another phone): the drawing as it is then. A gutter with no memory of the
 * photo — an older app changed it and wrote it without one — goes from where it stands, by the same ratio: no side is left at the old scale.
 */
export function rescale(d: Drawing, was: Underlay | null | undefined, now: Underlay | null | undefined): Drawing {
  const l = traced(was) && was.scale && was.photoId === now?.photoId ? lie(was) : null;
  if (!was || !l) return follow(d, now);
  const own = new Set(ownOf(was)?.ids);
  const lost = new Set(d.runs.filter((r) => !r.ph && !own.has(r.id.slice(0, ID_LEN))).map((r) => r.id));
  const x = lost.size ? hold({ ...d, runs: d.runs.map((r) => (lost.has(r.id) && r.lengthIn === undefined ? { ...r, byPhoto: true as const } : r)) }, was, l, lost) : d;
  return follow(x, now);
}

/** each step of «Назад» goes the way the drawing on the canvas went: the plan has one scale */
export const mapHistory = (h: History, f: (d: Drawing) => Drawing): History => ({ past: h.past.map(f), future: h.future.map(f) });
