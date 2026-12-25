/**
 * «Чертёж по фото» — the scale by the first side traced (#3557, founder 25.12: «просто… загрузить картинку. Открываешь картинку и все»;
 * DS §19а «Снимок сразу на холсте»). Pure.
 *  - A picture put on a drawing with no line lies on the canvas at once. Its size in feet is not known yet: it is drawn at a PROVISIONAL
 *    scale (`shownPlan`: its longer side is `PROVISIONAL_IN`), and the underlay says so — `scale: null` with `drawn`, the sheet the lines
 *    are traced on (the column's JSON grows without a migration, spec 83 §8 №5). A plan kept before with no scale has no `drawn`: as it was.
 *  - A gutter traced meanwhile carries `noScale` (geom, rule 16: optional): its drawn length is no length. Nothing shows or counts it.
 *  - The length of ONE side gives the scale: the whole drawing and the plan grow about the plan's corner by `length ÷ drawn` — the side is
 *    exactly that long, the others follow. The underlay keeps whose side it was (`by`): its length entered again sets the scale again.
 *  - «Изменить углы и масштаб» while the lines wait: they are carried over the photo from the old sheet to the new one (`ontoSheet`).
 */
import { DENOM } from "./format";
import type { History } from "./edit";
import { apply, calibrate, invert, quadTurn, PAPERS, straighten, type Paper, type Pt, type Underlay } from "./underlay";
import { boxCorners, planArea } from "./underlayPlace";
import { runLengthIn, type Drawing, type DrawnRun, type P } from "../geometry";

/** how long the longer side of a picture with no scale is drawn: long enough that the whole inches the points are kept in lose nothing */
export const PROVISIONAL_IN = 2400;

/** the sheet the lines are traced on */
export type Sheet = { corners: [Pt, Pt, Pt, Pt]; paper: Paper; landscape: boolean };
export const sheetOf = (u: Sheet): Sheet => ({ corners: u.corners, paper: u.paper, landscape: u.landscape });

/** the sheet of `drawn`, checked as the column's own (an unreadable one — none) */
export function drawnSheet(u: Underlay | null | undefined): Sheet | null {
  const d = u?.drawn as Partial<Sheet> | undefined;
  if (!d || typeof d !== "object" || typeof d.paper !== "string" || !Object.prototype.hasOwnProperty.call(PAPERS, d.paper)) return null;
  if (!Array.isArray(d.corners) || d.corners.length !== 4 || !d.corners.every((p) => Array.isArray(p) && p.length === 2) || !quadTurn(d.corners)) return null;
  return { corners: d.corners, paper: d.paper, landscape: d.landscape === true };
}

/** the picture lies on the canvas and waits for the length of a side */
export const planWaits = (u: Underlay | null | undefined): boolean => !!u && !u.scale && !!drawnSheet(u);

/** the house's inches per inch of paper a sheet with no scale is drawn at */
function provisional(s: Sheet): { per: number; w: number } | null {
  const st = straighten(boxCorners(s.corners), s.paper, s.landscape);
  if (!st) return null;
  const a = planArea(s, st.size);
  return { per: PROVISIONAL_IN / Math.max(a.w, a.h), w: st.size[0] };
}
/** a scale written as the underlay keeps it: two points of the sheet and the length between them */
const written = (per: number, w: number): NonNullable<Underlay["scale"]> => ({ a: [0, 0], b: [w, 0], lengthIn: per * w });

/** the underlay as the canvas draws it: one that waits — at the provisional scale; any other — itself */
export function shownPlan<U extends Underlay | undefined>(u: U): U {
  if (!u || !planWaits(u)) return u;
  const p = provisional(u);
  return p ? { ...u, scale: written(p.per, p.w) } : u;
}

/** a new picture's underlay: on the canvas at once, its scale to come */
export const waitingPlan = (photoId: string, s: Sheet): Underlay => ({ photoId, ...sheetOf(s), scale: null, drawn: sheetOf(s) });

/** the lengths of the drawing are not known yet */
export const noScale = (d: Pick<Drawing, "runs">): boolean => d.runs.some((r) => r.noScale);
/** every gutter of a drawing that waits says so (a new one too) */
export const markNoScale = (d: Drawing): Drawing => (d.runs.every((r) => r.noScale) ? d : { ...d, runs: d.runs.map((r) => (r.noScale ? r : { ...r, noScale: true as const })) });
const cleared = ({ noScale: _n, ...r }: DrawnRun): DrawnRun => r;

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const whole = (p: P): P => [Math.round(p[0]), Math.round(p[1])];

/** the drawing with every point moved by `to`; a length by hand stays, a downspout keeps its place along its gutter */
function moved(d: Drawing, to: (p: P) => P, run: (r: DrawnRun) => DrawnRun): Drawing {
  const was = new Map(d.runs.map((r) => [r.id, r]));
  const runs = d.runs.map((r) => run({ ...r, a: whole(to(r.a)), b: whole(to(r.b)) }));
  const now = new Map(runs.map((r) => [r.id, r]));
  return {
    ...d,
    runs,
    downspouts: d.downspouts.map((x) => {
      const w = was.get(x.runId), n = now.get(x.runId);
      return w && n ? { ...x, atIn: Math.round((x.atIn * runLengthIn(n)) / (runLengthIn(w) || 1)) } : x;
    }),
  };
}

/** what a scale does to a drawing: the one on the canvas and each step of «Назад» go the same way (the plan has one scale) */
export type Rescale = (d: Drawing) => Drawing;
export const rescaleHistory = (h: History, f: Rescale): History => ({ past: h.past.map(f), future: h.future.map(f) });

export interface SideSet { drawing: Drawing; map: Rescale; back: Rescale; underlay: Underlay | null }

/**
 * The side `runId` is `lengthIn` long: the drawing, the plan's scale and the ways there and back. Null — no such side, no length, or a side
 * drawn as a dot. `underlay` null — there is no plan (taken off while its lines waited): the lines alone.
 */
export function setSide(d: Drawing, u: Underlay | null | undefined, runId: string, lengthIn: number): SideSet | null {
  const side = d.runs.find((r) => r.id === runId);
  const long = side ? dist(side.a, side.b) : 0;
  const want = Math.round(lengthIn * DENOM) / DENOM;
  if (!side || !(long >= 1) || !(want > 0) || !Number.isFinite(want)) return null;
  const k = want / long;
  const o: P = u ? (u.at ?? [0, 0]) : side.a;
  const by = (f: number) => (p: P): P => [o[0] + (p[0] - o[0]) * f, o[1] + (p[1] - o[1]) * f];
  const map: Rescale = (x) => moved(x, by(k), (r) => (r.id === runId ? { ...cleared(r), lengthIn: want } : cleared(r)));
  const waited = !!side.noScale;
  const back: Rescale = (x) => moved(x, by(1 / k), (r) => {
    const { lengthIn: _l, ...bare } = r;
    const one = r.id !== runId ? r : side.lengthIn === undefined ? bare : { ...bare, lengthIn: side.lengthIn };
    return waited ? { ...one, noScale: true as const } : one;
  });
  return { drawing: map(d), map, back, underlay: u ? scaledPlan(u, k, runId, [side.a, side.b]) : null };
}

/** the plan `k` times larger than it is drawn, its scale told by the side's own two ends on the sheet (a very short side — by the sheet's width) */
function scaledPlan(u: Underlay, k: number, by: string, ends: [P, P]): Underlay | null {
  const s = shownPlan(u).scale;
  const per = s && calibrate(s.a, s.b, s.lengthIn);
  const w = provisional(u)?.w;
  if (!per || !w) return null;
  const at = u.at ?? [0, 0];
  const [a, b] = ends.map((p): Pt => [(p[0] - at[0]) / per, (at[1] - p[1]) / per]) as [Pt, Pt];
  const lengthIn = per * k * Math.hypot(a[0] - b[0], a[1] - b[1]);
  const { drawn: _d, ...rest } = u;
  return { ...rest, scale: calibrate(a, b, lengthIn) ? { a, b, lengthIn } : written(per * k, w), by };
}

/** the side whose length set the plan's scale: its length entered again sets it again */
export const scaleSide = (u: Underlay | null | undefined): string | null => (u?.scale && typeof u.by === "string" ? u.by : null);

const sameSheet = (a: Sheet, b: Sheet) => JSON.stringify(sheetOf(a)) === JSON.stringify(sheetOf(b));

/**
 * The plan was set anew under lines that wait («Изменить углы и масштаб»: other corners, or its two points): the lines go over the PHOTO from
 * the sheet they were traced on to the one it is now. With a scale the lengths are known from here. Null — nothing to do.
 */
export function ontoSheet(u: Underlay | null | undefined): { map: Rescale; underlay: Underlay } | null {
  const was = drawnSheet(u);
  if (!u || !was || (sameSheet(was, u) && !u.scale)) return null;
  const from = straighten(boxCorners(was.corners), was.paper, was.landscape);
  const to = straighten(boxCorners(u.corners), u.paper, u.landscape);
  const inv = from && invert(from.h);
  const p0 = provisional(was)?.per;
  const s = shownPlan(u).scale;
  const p1 = s && calibrate(s.a, s.b, s.lengthIn);
  if (!inv || !to || !p0 || !p1) return null;
  const at = u.at ?? [0, 0];
  const go = (p: P): P => {
    const photo = apply(inv, [(p[0] - at[0]) / p0, (at[1] - p[1]) / p0]);
    const q = photo && apply(to.h, photo);
    return q ? [at[0] + q[0] * p1, at[1] - q[1] * p1] : p;
  };
  const { drawn: _d, ...rest } = u;
  return { map: (x) => moved(x, go, (r) => (u.scale ? cleared(r) : r)), underlay: u.scale ? rest : { ...rest, drawn: sheetOf(u) } };
}
