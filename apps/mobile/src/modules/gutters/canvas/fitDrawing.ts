/**
 * «Весь чертёж»: the view of the whole drawing with room for its words (#1667, #4244, #4248; its rules since #5149 — DS §19а). Pure: the canvas gives
 * the free part of the screen and its scene. A scene is dear (every word looks for its place), so few are asked for and the answer is KEPT: `keepFit`
 * counts again only when something it depends on is another; `frameView` — what one render of the canvas needs of it: nothing while a finger moves.
 */
import { drawing as dt, space } from "@octo/design-tokens";
import type { Drawing } from "../geometry";
import { fitLabels } from "./fitLabels";
import { fitTurned, hitsBox, toOuter, type FitLabel, type ScreenBox } from "./outerTurn";
import { autoFitView, fitView, storeyGroups, toPlan, type Insets, type Scene, type View } from "./scene";

type Size = { w: number; h: number };
type Pt = readonly [number, number];

export interface FitIn {
  drawing: Drawing;
  size: Size;
  /** the turn of the canvas, radians */
  turn: number;
  /** what lies over the canvas with the room for the words (`freeInsets` of the canvas) */
  insets: Insets;
  compass: ScreenBox | null;
  /** the plan's sheet under the drawing: the view takes it in */
  more: readonly [number, number][];
  /** the words are shown (the layer is on): the view is judged by them */
  words: boolean;
  scene: (d: Drawing, v: View, s: Size, turn?: number) => Scene;
  /** px of a wall's length with its «эт 2» (the number is not counted: it never costs the house its size), of a downspout's «D5 · 10′» (none — it says no length) */
  lenW: (r: Drawing["runs"][number]) => number;
  dsW: (x: Drawing["downspouts"][number], r: Drawing["runs"][number], no: string) => number | undefined;
  /** half of a downspout's mark; the size of the words */
  dsR: number;
  font: number;
}

/** a view kept clear of the compass (#4244): done as always, and again with the top lower only when a line comes into its corner — the
 *  corner has the margin the header has (a cover + space[4], + the labels' room space[8]), so the labels by a line are
 *  kept off it too; an empty corner costs nothing. The lines, not the labels' boxes: after a turn the labels are laid out again, and their
 *  places from before the turn put «AAA» into an empty corner (design-review #4244, 390) */
export function clearOfCompass(made: (m: Insets) => View, pts: readonly Pt[], th: number, s: Size, m: Insets, compass: ScreenBox | null): View {
  const v = made(m);
  if (!compass || !pts.length) return v;
  const g = space[4] + space[8] + 1; // (the last px: a line drawn right on the margin's edge is not off it)
  const corner = { x0: compass.x0 - g, y0: 0, x1: s.w, y1: compass.y1 + g };
  if (!hitsBox(pts, [], v, th, s, corner)) return v;
  // the least top margin that leaves the corner empty (design-review #4244: all of the compass's height cost 820 a tenth of the size
  // where the drawing reached in by 3 px) — by halving, below the compass at most
  const least = (from: number, to: number, at: (x: number) => Insets): View => {
    let lo = from, hi = Math.max(from, to);
    for (let i = 0; i < 12 && hi - lo > 1; i++) {
      const mid = (lo + hi) / 2;
      if (hitsBox(pts, [], made(at(mid)), th, s, corner)) lo = mid;
      else hi = mid;
    }
    return made(at(hi));
  };
  const under = least(m.t, compass.y1 + g, (t) => ({ ...m, t }));
  // a tall house that is narrow at its top: a step aside costs it less than a step down («3D» stands beside the compass, #5149); a px past the edge — on the edge itself it is still in the corner
  const aside = least(m.r, s.w - corner.x0 + 1, (x) => ({ ...m, r: x }));
  return aside.k > under.k * 1.001 && !hitsBox(pts, [], aside, th, s, corner) ? aside : under;
}

export function fitDrawing(q: FitIn): View {
  const { drawing: d, size: s, turn: th, insets, scene } = q;
  const pts = [...d.runs.flatMap((r) => [r.a, r.b]), ...q.more];
  const clear = (made: (m: Insets) => View) => clearOfCompass(made, pts, th, s, insets, q.compass);
  if (!d.runs.length || !q.words) return clear((m) => (th ? fitTurned(pts, s, m, th) : fitView(pts, s, m)));
  // room for each length where it wants to stand — outside from the house (#4248: by the edge a vertical gutter's length went to the house side);
  // the labels are counted once, at the plain fit: their offsets are px, the same at any scale
  const v0 = fitView(pts, s, insets), sc = scene(d, v0, s);
  const lenW = new Map(d.runs.map((r) => [`len:${r.id}`, q.lenW(r)]));
  // #5149: the wide marks («D5 · 10′») and the caps' letters are counted too, so all of it stands `space[3]` off the edge
  const c0 = Math.cos(th), s0 = Math.sin(th), upright = (r: Drawing["runs"][number]) => { const x = r.b[0] - r.a[0], y = r.a[1] - r.b[1]; return Math.abs(s0 * x + c0 * y) > Math.abs(c0 * x - s0 * y); };
  const lengths = (x: Scene, v: View, only: (id: string) => boolean = () => true) => fitLabels({ ...x, labels: x.labels.filter((l) => only(l.id)).map((l) => ({ ...l, w: Math.min(l.w, lenW.get(l.id) ?? l.w) })) }, d, v, { th, gap: dt.labelGap, dsPad: q.dsR });
  const words: FitLabel[] = [
    ...lengths(sc, v0, (id) => !id.startsWith("corner:")), // (the degrees find a place or wait: they cost the house no size)
    ...sc.caps.map((x): FitLabel => ({ at: toPlan(v0, x.at), off: [x.dir[0] * q.font, x.dir[1] * q.font], w: q.font, h: q.font })),
  ];
  // a mark as wide as its words, with its knee
  const marks = sc.ds.flatMap((x): FitLabel[] => {
    const own = d.downspouts.find((y) => y.id === x.id), run = own && d.runs.find((r) => r.id === own.runId), w = run && !x.outlet ? q.dsW(own, run, x.text) : undefined;
    if (w === undefined) return [];
    const knee = x.elbows + x.offsets ? q.dsR + space[2] : 0, up = upright(run!);
    return [{ at: toPlan(v0, x.at), off: [0, 0], w: up ? w + 2 * knee : w, h: 2 * q.dsR + (up ? 0 : 2 * knee) }];
  });
  const made = (more: number, ls: readonly FitLabel[]) => clear((m0) => { const m = { ...m0, l: m0.l + more, r: m0.r + more }; return ls.length ? fitTurned(pts, s, m, th, ls) : fitView(pts, s, m); });
  // a view is judged by what it says: the walls' lengths, nothing cut by the edge, their «эт 2», then the bigger house
  const judge = (v: View) => {
    const x = scene(d, v, s, th), off = space[3] - 1;
    // (a label of a wall with no length in it does not count: «эт 2» alone says nothing of the measurement)
    const have = new Set(x.labels.filter((l) => l.id.startsWith("len:") && /\d/.test(l.text)).map((l) => l.id));
    const xOf = (p: Pt) => (th ? toOuter(th, s.w / 2, s.h / 2, p[0], p[1]).x : p[0]);
    const inside = (at: number, l: number, r: number) => at - l >= off && at + r <= s.w - off;
    const kneeAt = (y: Scene["ds"][number], way: 1 | -1) => (y.elbows + y.offsets && Math.round(th ? toOuter(th, 0, 0, y.out[0], y.out[1]).x : y.out[0]) === way ? q.dsR + dt.runW : 0);
    const marked = x.ds.filter((y) => y.pill && inside(xOf(y.at), q.dsR + y.pill.more[0], q.dsR + y.pill.more[1])).length;
    const at: [number, number, number][] = [
      ...x.labels.map((l): [number, number, number] => [xOf([l.x, l.y]), l.w / 2, l.w / 2]),
      ...x.ds.map((y): [number, number, number] => [xOf(y.at), q.dsR + (y.pill?.more[0] ?? 0) + kneeAt(y, -1), q.dsR + (y.pill?.more[1] ?? 0) + kneeAt(y, 1)]),
      ...x.caps.map((k): [number, number, number] => [xOf([k.at[0] + k.dir[0] * q.font, k.at[1] + k.dir[1] * q.font]), q.font / 2, q.font / 2]),
    ];
    // what the edge cuts, and what stands too near it
    const cut = at.filter(([c, l, r]) => c - l < 0 || c + r > s.w).length, close = at.filter((a) => !inside(...a)).length - cut;
    const storeys = x.labels.filter((l) => l.id.startsWith("len:") && l.storey).length;
    // a downspout's length is the first to give way: all of them are worth a quarter of the house's size, a word near the edge — a thirtieth
    const worth = Math.log(v.k) + (marks.length ? marked / marks.length / 4 : 0) - close / 30;
    return { v, have, cut, storeys, marked, close: close + cut, worth };
  };
  type Judged = ReturnType<typeof judge>;
  const better = (a: Judged, b: Judged) => a.have.size - b.have.size || b.cut - a.cut || a.storeys - b.storeys || a.worth - b.worth - 0.001;
  const all = d.runs.length, levels = storeyGroups(d).length;
  const lost = () => best.have.size < all || best.storeys < levels;
  const tight = space[3] - space[8]; // the margin of words nobody counted: every word is counted now
  let best = judge(made(tight, words));
  const seen = new Set<string>();
  const take = (v: View) => { const id = `${v.k} ${v.ox} ${v.oy}`; if (seen.has(id)) return; seen.add(id); const x = judge(v); if (better(x, best) > 0) best = x; };
  if (marks.length && (best.close || best.marked < marks.length || lost())) take(made(tight, [...words, ...marks]));
  // a plain margin: the words may find a place in a bigger house as well
  take(made(tight + space[4], []));
  // a mark still too near the edge: a little smaller, while every length said is still said
  for (let step = tight + space[2]; step <= 0 && best.close && !lost(); step += space[2]) take(made(step, words));
  // the words are counted at one scale, and a crowded house (one storey inside the other, 14 marks) moves them far off its walls there: the plain margins are tried too
  for (let step = tight; step <= space[8] && lost(); step += space[4]) take(made(step, []));
  if (best.have.size < all) {
    // the same view on a sheet wider than the screen: what the edge hid stands there
    const P = s.w, wide = { ...best.v, ox: best.v.ox + P, oy: best.v.oy + P }, have = best.have;
    const add = lengths(scene(d, wide, { w: s.w + 2 * P, h: s.h + 2 * P }), wide, (id) => lenW.has(id) && !have.has(id));
    for (const step of [tight, tight / 2, 0]) if (best.have.size < all) take(made(step, [...words, ...add]));
  }
  return best.v;
}

const keys = new WeakMap<Drawing, string>();
/** what of a drawing the whole view depends on: all but the looks (a colour, a metal) */
const LOOKS = new Set(["color", "material", "gauge", "finish", "checkOk"]);
export function fitKey(d: Drawing): string {
  let k = keys.get(d);
  if (k === undefined) keys.set(d, (k = JSON.stringify(d, (name, v: unknown) => (LOOKS.has(name) ? undefined : v))));
  return k;
}
/** the numbers of a box or of four sides: the same numbers — the same key */
export const sidesKey = (m: object | null): string => (m ? Object.entries(m).map(([k, v]) => `${k}${Math.round(Number(v))}`).sort().join() : "");
/** the last answer of `count`, given again while `keyOf` its arguments is the same (compared one by one) */
export function keepFit<K extends readonly unknown[], T>(count: (...on: K) => T, keyOf: (...on: K) => readonly unknown[] = (...on) => on): (...on: K) => T {
  let last: { key: readonly unknown[]; v: T } | undefined;
  return (...on) => {
    const key = keyOf(...on);
    if (!last || last.key.length !== key.length || last.key.some((x, i) => !Object.is(x, key[i]))) last = { key, v: count(...on) };
    return last.v;
  };
}

export interface FrameIn {
  view: View | null;
  /** a finger has been on the canvas: the view is the person's */
  touched: boolean;
  drawing: Drawing;
  /** the drawing when no finger is on the canvas */
  settled: Drawing;
  fit: (d: Drawing) => View;
}
/** what a render of the canvas needs of the whole view: the view to stand at (untouched — the drawing fits itself), and is the person's away from the whole
 *  («Весь рисунок» shows, #4750; near it, a few px, it does not) — counted from the drawing at rest: a frame of a drag asks for no scene */
export function frameView({ view, touched, drawing, settled, fit }: FrameIn): { view: View | null; away: boolean } {
  const next = touched && view ? view : autoFitView(touched, view, fit(drawing));
  if (!view || !settled.runs.length) return { view: next, away: false };
  const f = fit(settled);
  return { view: next, away: Math.abs(f.k - view.k) > f.k * 0.02 || Math.abs(f.ox - view.ox) > space[2] || Math.abs(f.oy - view.oy) > space[2] };
}
