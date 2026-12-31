/**
 * #5555: the drawing over the photo of the house, for the client's estimate — where every line, mark and word stands on the page. Pure: the same drawing gives
 * the same page on every phone and on the server (no clock, no chance, no measuring of text), so what the client signs is what was sent.
 *  - a line is of its storey by the colour's NAME and by its look (plain, a core line, dots, dashes): a black-and-white print still tells them apart;
 *  - a downspout — a square with the drawing's own number (`partNos`); a corner — one circle, outside and inside alike (the founder 30.12);
 *  - no end caps, no elbows, no outlets alone, nothing that only comes off: the client sees what he pays for;
 *  - no length and no D number is lost and none lies on another, on a line or on a mark: a tight place takes a leader; no place at all — the line's number stands on
 *    the drawing and its length goes to the table (`unplaced`).
 * The shapes are this file's own and hold the drawing's ids; `photoPage.ts` beside turns them into the page of the document (features/photoPage.ts) — without them.
 */
import { print } from "@octo/design-tokens";
import { dec, wholeFt } from "@octo/estimating-engine";
import type { PhotoInk, PhotoLook } from "@/features/photoPage";
import { fmtLen, type LenFormat } from "../canvas/format";
import { clipSegment, crosses, overlaps, segmentHitsBox, textWidth, type Box } from "../canvas/labels";
import { partNos } from "../canvas/partNo";
import { dsWork, runWork } from "../canvas/partKind";
import { storyOf } from "../canvas/scene";
import { findCorners, houseSides, pointOn, runLengthIn, withoutDuplicates, type Drawing, type DrawnDownspout, type DrawnRun, type FoundCorner, type P } from "../geometry";

export type Story = 1 | 2 | 3 | 4;
/** a storey's line without its colour */
export const STORY_LOOK: Readonly<Record<Story, PhotoLook>> = { 1: "plain", 2: "core", 3: "dots", 4: "dashes" };
const inkOf = (s: Story): PhotoInk => `story${s}`;

export type PhotoItem =
  /** `sw` — the whole width, its dark outline `edge` on each side within it: the outline is as thin on a wide line as on any other, else it hides the colour of the storey below.
   *  `opt` (here and below) — the client may add it: the mark of the same colour, but hollow */
  | { t: "gutter"; id: string; opt?: true; x1: number; y1: number; x2: number; y2: number; sw: number; edge: number; ink: PhotoInk; look: PhotoLook }
  | { t: "lead"; of: string; x1: number; y1: number; x2: number; y2: number }
  | { t: "corner"; id: string; opt?: true; x: number; y: number; r: number; ink: "corner" }
  | { t: "downspout"; id: string; opt?: true; x: number; y: number; /** half of its side */ r: number; ink: "downspout" }
  /** a word in its box; `x`, `y` — the box's top left. `what`: a length, a downspout's number, or a line's number whose length is in the table (drawn apart from a length: filled with its storey's colour) */
  | { t: "label"; of: string; opt?: true; what: "length" | "ds" | "no"; x: number; y: number; w: number; h: number; s: string; fs: number; ink: PhotoInk };

/** a word that has no place on the drawing: a row of the table under it */
export interface Unplaced { what: "length" | "ds"; id: string; /** the number on the drawing («7», «D3») */ no: string; text: string; story: Story; /** its number stands on the drawing; false — there was no place even for it: nothing on the
   *  drawing points to this row, so the page MUST show such rows apart, under words of their own («не поместились на чертеже»), never among the numbered ones */ marked: boolean; opt?: true }

/** what of the house the page shows, inches of the canvas (y up): `x`, `y` — the top left corner */
export interface PhotoFrame { x: number; y: number; w: number; h: number }
/** the page's drawing: its width and the sizes on it, in the page's own units (px of a phone, pt of a paper) */
export interface PhotoSheet { w: number; /** the smallest text of the sheet: no word is ever smaller */ fs: number; line: number; corner: number; ds: number }
/** the two layouts (stage 0 п.5): a phone of 390 — text ≥ 12 px; the paper — ≥ 10 pt (`print.photo`, DS §19.2а) */
export const PHOTO_SHEETS = { phone: print.photo.phone, paper: print.photo.paper } as const satisfies Record<string, PhotoSheet>;

export interface PhotoLayout { w: number; h: number; items: PhotoItem[]; unplaced: Unplaced[] }

/** the drawing without what is no number (a broken record): a gutter with a broken end is not drawn nor counted, its downspouts neither; a broken length — the drawn one */
export function sound(d: Drawing): Drawing {
  const ok = Number.isFinite, runs = d.runs.filter((r) => [...r.a, ...r.b].every(ok)), ids = new Set(runs.map((r) => r.id));
  return { ...d, runs: runs.map((r) => { if (r.lengthIn === undefined || ok(r.lengthIn)) return r; const { lengthIn: _l, ...rest } = r; return rest; }), downspouts: d.downspouts.filter((x) => ids.has(x.runId) && ok(x.atIn)) };
}

/**
 * What of the drawing goes on the client's page: the gutters and downspouts that go up (one lying on another — once, as it is counted), their corners as the
 * estimate has them, and the numbers of the drawing — of all its parts, so «D4» here is «D4» on the crew's sheet. A Rain Chain stands in a downspout's place and
 * has its number; an outlet alone is no downspout.
 */
export function onPage(drawing: Drawing): { runs: DrawnRun[]; downspouts: DrawnDownspout[]; corners: FoundCorner[]; no: { run: ReadonlyMap<string, number>; ds: ReadonlyMap<string, number> }; sideOf: (r: DrawnRun) => "L" | "R" } {
  const no = partNos(drawing), d = withoutDuplicates(sound(drawing));
  const runs = d.runs.filter((r) => runWork(r) !== "remove"), up = new Map(runs.map((r) => [r.id, r]));
  return {
    runs,
    downspouts: d.downspouts.filter((x) => up.has(x.runId) && !x.outletOnly && dsWork(x, up.get(x.runId)) !== "remove"),
    // (a corner with a gutter that only comes off is none: the new one ends there)
    corners: findCorners(d).filter((c) => c.runs.every((x) => up.has(x.id))),
    no,
    sideOf: houseSides(d),
  };
}

/** a length for the client: read off the photo — whole feet, `feet` of `wholeLengths` (they add up to the total under the drawing), by itself — up as it is billed; entered by hand — as it was entered */
export function clientLength(r: DrawnRun, fmt: LenFormat = "ftin", feet?: number): string {
  const n = runLengthIn(r);
  if (!r.byPhoto || fmt !== "ftin") return fmtLen(n, fmt);
  const ft = feet ?? wholeFt(dec(n).div(12)).toNumber();
  // (more walls under a foot than the total has feet)
  return ft ? fmtLen(ft * 12, fmt) : "<1′";
}

type Pt = readonly [number, number];
/** a place tried for a word: its box, its leader and how good it is without looking at the other words */
interface Place { box: Box; /** the box with its leader and the air: two that are apart by it are apart */ hull: Box; lead?: readonly [[number, number], [number, number]]; cost: number }
interface Word { key: string; of: string; what: "length" | "ds" | "no"; s: string; ink: PhotoInk; w: number; h: number; places: Place[] }

/** the outline of a line on each side, a share of a plain line's width */
const EDGE = 0.15;
const GAP = 2; // the least air between two things on the page
/** what a word with no place costs: a length has the table, a D has only the drawing — it is the last to give way */
const lostOf = (w: { what: "length" | "ds" | "no" }) => (w.what === "ds" ? 1e5 : 1e4);
/** how many times the words are laid out anew with more numbers instead of lengths */
const ROUNDS = 8;
/** how many pairs of words are looked at while they are moved aside, for a page: counted, not timed — a slow phone draws the very same page */
const LOOKS = 1_500_000;
/** a house of more lines than this is a big one: the search below is held short, so that saving its estimate is not waited for. Up to it the page is the best that is found */
const BIG = 40;
/** …how it is held, the more the bigger it is: the best places tried for a word, the pairs looked at, the orders and the rounds (the last of them — all of the lines by their numbers) */
const effortFor = (n: number) => {
  if (n <= BIG) return { places: Infinity, looks: LOOKS, orders: Infinity, rounds: ROUNDS };
  const k = BIG / n, of = (all: number, least: number) => Math.max(least, Math.round(all * k ** 4));
  return { places: of(720, 40), looks: of(LOOKS, 40_000), orders: Math.max(2, Math.round(5 * k)), rounds: Math.max(3, Math.round(ROUNDS * k * k)) };
};
export const isBig = (runs: number): boolean => runs > BIG;
/** boxes by the squares of the page they lie in: a small box is asked about those beside it, not about all of them. What it gives may be twice, or not touch the box after all */
const CELL = 32;
function gridOf(boxes: readonly Box[], w: number, h: number): (b: Box) => number[] {
  const nx = Math.max(1, Math.ceil(w / CELL)), ny = Math.max(1, Math.ceil(h / CELL)), cells: number[][] = Array.from({ length: nx * ny }, () => []), seen = new Int32Array(boxes.length).fill(-1);
  const at = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v / CELL)));
  const each = (b: Box, f: (cell: number[]) => void) => { for (let y = at(b.y0, ny), y1 = at(b.y1, ny); y <= y1; y++) for (let x = at(b.x0, nx), x1 = at(b.x1, nx); x <= x1; x++) f(cells[y * nx + x]!); };
  boxes.forEach((b, i) => each(b, (c) => c.push(i)));
  let turn = 0;
  return (b) => { const out: number[] = [], t = turn++; each(b, (c) => { for (const i of c) if (seen[i] !== t) { seen[i] = t; out.push(i); } }); return out; };
}
const grow = (b: Box, k: number): Box => ({ x0: b.x0 - k, y0: b.y0 - k, x1: b.x1 + k, y1: b.y1 + k });
const about = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });
const hullOf = (a: Pt, b: Pt): Box => ({ x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) });
/** two boxes with a common point: a level line's own box has no height */
const touch = (p: Box, q: Box) => p.x0 <= q.x1 && q.x0 <= p.x1 && p.y0 <= q.y1 && q.y0 <= p.y1;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const toSeg = (p: Pt, a: Pt, b: Pt) => {
  const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);
};
/** 24 ways round a point; rounded: the last digit of a cosine is not the same in every engine, the page is */
const WAYS: readonly Pt[] = Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)].map((n) => Math.round(n * 1e6) / 1e6) as [number, number]);
/** how far a leader goes, in heights of the text: near first */
const FAR = [2, 2.7, 3.5, 4.5, 6, 8, 10.5, 14, 18, 24];

/** what of the drawing is shown: only these gutters and downspouts (all — no `show`), the numbers stay those of the whole drawing (`OnPage` of layoutFacts.ts) */
export interface Show { runs: ReadonlySet<string>; ds: ReadonlySet<string>; corners: ReadonlySet<string>; optional: ReadonlySet<string>; /** whole feet of the lengths read off the photo (`wholeLengths`) */ feet?: ReadonlyMap<string, number> }

export function photoLayout(drawing: Drawing, frame: PhotoFrame, sheet: PhotoSheet, opts: { /** the size of the text; never under the sheet's own */ fs?: number; fmt?: LenFormat; show?: Show } = {}): PhotoLayout {
  const { runs, downspouts, corners, no, sideOf } = onPage(drawing), show = opts.show;
  const opt = (id: string) => (show?.optional.has(id) ? { opt: true as const } : {});
  const k = sheet.w / frame.w, W = sheet.w, H = r1(frame.h * k), fs = Math.max(sheet.fs, opts.fs ?? sheet.fs);
  const at = (p: P): Pt => [(p[0] - frame.x) * k, (frame.y - p[1]) * k];

  const drawn = runs.map((r) => {
    const a = at(r.a), b = at(r.b), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], s = sideOf(r) === "L" ? 1 : -1;
    // away from the house: the plan's y is turned over on the page
    return { r, a, b, L, u, out: [-u[1] * s, u[0] * s] as Pt, story: storyOf(r.attrs.story) as Story, no: no.run.get(r.id) ?? 0 };
  });
  // a wall of several storeys: the upper gutter lies right over the lower one — each is wider by a line than the one over it, every colour is seen on both sides
  const shown = show ? drawn.filter((l) => show.runs.has(l.r.id)) : drawn;
  const over0 = (l: (typeof drawn)[number]) => {
    const n = new Map<Story, number>();
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const p: Pt = [l.a[0] + (l.b[0] - l.a[0]) * t, l.a[1] + (l.b[1] - l.a[1]) * t];
      for (const s of new Set(shown.filter((o) => o.story > l.story && toSeg(p, o.a, o.b) < sheet.line / 2).map((o) => o.story))) n.set(s, (n.get(s) ?? 0) + 1);
    }
    return [...n.values()].filter((x) => x > 2).length;
  };
  const lines = shown.map((l) => ({ ...l, sw: sheet.line * (1 + over0(l)) }));
  // (a downspout may be in the estimate without its gutter: only the pipes are changed)
  const byRun = new Map([...drawn.map((l) => ({ ...l, sw: 0 })), ...lines].map((l) => [l.r.id, l]));
  const pipes = downspouts.filter((x) => !show || show.ds.has(x.id)).map((x) => ({ x, p: at(pointOn(byRun.get(x.runId)!.r, x.atIn)), l: byRun.get(x.runId)! }));
  const circles = corners.filter((c) => !show || show.corners.has(c.id)).map((c) => ({ id: c.id, p: at(c.at) }));
  const marks = [...circles.map((c) => ({ p: c.p, r: sheet.corner })), ...pipes.map((d) => ({ p: d.p, r: sheet.ds }))];

  // ---- where a word may stand at all: inside the page, on no line and no mark; its leader over as few others as can be ----
  const page: Box = { x0: GAP, y0: GAP, x1: W - GAP, y1: H - GAP };
  const near = lines.map((l) => ({ l, box: hullOf(l.a, l.b) })), spots = marks.map((m) => ({ m, box: about(m.p[0], m.p[1], m.r * 2, m.r * 2) }));
  const big = isBig(lines.length), effort = effortFor(lines.length), widest = Math.max(0, ...lines.map((l) => l.sw)), linesBy = gridOf(near.map((o) => o.box), W, H), spotsBy = gridOf(spots.map((o) => o.box), W, H);
  const clear = (b: Box) => {
    if (b.x0 < page.x0 || b.y0 < page.y0 || b.x1 > page.x1 || b.y1 > page.y1) return false;
    const m = grow(b, GAP / 2);
    for (const i of spotsBy(m)) if (overlaps(m, spots[i]!.box)) return false;
    for (const i of linesBy(grow(b, (widest + GAP) / 2))) { const { l, box } = near[i]!, g = grow(b, (l.sw + GAP) / 2); if (touch(g, box) && segmentHitsBox([l.a[0], l.a[1]], [l.b[0], l.b[1]], g)) return false; }
    return true;
  };
  const over = (from: Pt, to: Pt, hull: Box, mine: string) => linesBy(hull).reduce((n, i) => { const o = near[i]!; return n + (o.l.r.id !== mine && touch(hull, o.box) && crosses(from, to, o.l.a, o.l.b) ? 1 : 0); }, 0);
  /** a place with a leader from `from`: null — it may not be */
  const led = (from: Pt, x: number, y: number, w: number, h: number, mine: string, cost: number): Place | null => {
    const box = about(x, y, w, h);
    if (!clear(box)) return null;
    const cut = clipSegment([from[0], from[1]], [x, y], box);
    if (!cut) return null;
    const to = cut[0], len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    // over a mark (it is drawn on top) — only when there is nothing better
    const way = hullOf(from, to), under = spotsBy(way).filter((i) => { const { m, box: b } = spots[i]!; return touch(way, b) && Math.hypot(m.p[0] - from[0], m.p[1] - from[1]) > m.r + GAP && segmentHitsBox([from[0], from[1]], [to[0], to[1]], b); }).length;
    return { box, hull: grow({ x0: Math.min(box.x0, from[0]), y0: Math.min(box.y0, from[1]), x1: Math.max(box.x1, from[0]), y1: Math.max(box.y1, from[1]) }, GAP), lead: [[from[0], from[1]], to], cost: cost + 10 + (len / fs) * 2 + over(from, to, way, mine) * 14 + under * 40 };
  };
  const sorted = (ps: (Place | null)[], all: boolean) => ps.filter((p): p is Place => !!p).map((p) => ({ ...p, cost: Math.round(p.cost * 1e3) / 1e3 })).sort((p, q) => p.cost - q.cost).slice(0, all ? undefined : effort.places);
  const h = Math.ceil(fs * 1.4), widthOf = (s: string) => textWidth(s, fs, Math.ceil(fs / 4));

  const lineWord = (l: (typeof lines)[number], s: string, what: "length" | "no", /** every place that there is: of a big house only a word that found none is given them */ all = !big): Word => {
    const w = widthOf(s), ps: (Place | null)[] = [], reach = Math.abs(l.out[0]) * (w / 2) + Math.abs(l.out[1]) * (h / 2) + Math.max(...lines.filter((o) => o === l || toSeg([(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], o.a, o.b) < sheet.line / 2).map((o) => o.sw)) / 2 + GAP;
    const on = (t: number): Pt => [l.a[0] + (l.b[0] - l.a[0]) * t, l.a[1] + (l.b[1] - l.a[1]) * t];
    // beside its line, no leader: only where it cannot be read as another's — its own line is the nearest and it stands along it
    for (const side of [1, -1]) for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]) for (const more of [0, fs / 4]) {
      const [mx, my] = on(t), c: Pt = [mx + l.out[0] * side * (reach + more), my + l.out[1] * side * (reach + more)], box = about(c[0], c[1], w, h);
      const own = toSeg(c, l.a, l.b);
      // (another storey's gutter right under or over it is no other place: the colour of the word tells whose it is)
      if (!clear(box) || lines.some((o) => o !== l && toSeg(c, o.a, o.b) < own + fs / 4 && !(o.story !== l.story && toSeg([mx, my], o.a, o.b) < sheet.line))) continue;
      ps.push({ box, hull: grow(box, GAP), cost: Math.abs(t - 0.5) * 10 + (side < 0 ? 4 : 0) + (more ? 1 : 0) });
    }
    // a leader from its middle, or another place of it that no downspout covers
    const free = [0.5, 0.35, 0.65, 0.2, 0.8].filter((t) => !pipes.some((d) => Math.hypot(d.p[0] - on(t)[0], d.p[1] - on(t)[1]) < sheet.ds + GAP * 2)).slice(0, 3);
    const most = what === "no" ? Infinity : W * 0.3;
    for (const t of free.length ? free : [0.2, 0.8]) for (const f of FAR) {
      // (near first: with this many the farther ones are only worse)
      if (!all && ps.length >= effort.places) break;
      for (const v of WAYS) {
      const from = on(t), p = led(from, from[0] + v[0] * f * h, from[1] + v[1] * f * h, w, h, l.r.id, Math.abs(t - 0.5) * 6 + (v[0] * l.out[0] + v[1] * l.out[1] < -0.01 ? 2 : 0));
      if (p && Math.hypot(p.lead![1][0] - from[0], p.lead![1][1] - from[1]) <= most) ps.push(p);
      }
    }
    return { key: l.r.id, of: l.r.id, what, s, ink: inkOf(l.story), w, h, places: sorted(ps, all) };
  };
  const dsWord = (d: (typeof pipes)[number], all = !big): Word => {
    const s = `D${no.ds.get(d.x.id) ?? 0}`, w = widthOf(s), ps: (Place | null)[] = [];
    // beside its mark; its number looked for on the whole drawing, it stays near rather than a length does
    for (const v of [...WAYS.filter((_, i) => i % 3 === 0), d.l.out, [-d.l.out[0], -d.l.out[1]] as const]) {
      const m = Math.max(Math.abs(v[0]), Math.abs(v[1])), q: Pt = [Math.abs(v[0]) > m * 0.5 ? Math.sign(v[0]) : 0, Math.abs(v[1]) > m * 0.5 ? Math.sign(v[1]) : 0];
      const c: Pt = [d.p[0] + q[0] * (w / 2 + sheet.ds + GAP), d.p[1] + q[1] * (h / 2 + sheet.ds + GAP)], box = about(c[0], c[1], w, h);
      const way = (v[0] * d.l.out[0] + v[1] * d.l.out[1]) / (Math.hypot(v[0], v[1]) || 1);
      if (clear(box) && !pipes.some((o) => o !== d && Math.hypot(o.p[0] - d.p[0], o.p[1] - d.p[1]) > GAP && Math.hypot(o.p[0] - c[0], o.p[1] - c[1]) < Math.hypot(d.p[0] - c[0], d.p[1] - c[1]) + GAP)) ps.push({ box, hull: grow(box, GAP), cost: (1 - way) * 6 });
    }
    for (const f of FAR) for (const v of WAYS) ps.push(led(d.p, d.p[0] + v[0] * f * h, d.p[1] + v[1] * f * h, w, h, d.x.runId, 6 + f * 2 + (v[0] * d.l.out[0] + v[1] * d.l.out[1] < -0.01 ? 2 : 0)));
    return { key: d.x.id, of: d.x.id, what: "ds", s, ink: "downspout", w, h, places: sorted(ps, all) };
  };

  // ---- the words among themselves ----
  let looks = 0;
  const apart = (p: Place, q: Place) => {
    looks++;
    if (!overlaps(p.hull, q.hull)) return true;
    if (overlaps(grow(p.box, GAP), q.box)) return false;
    if (q.lead && segmentHitsBox(q.lead[0], q.lead[1], grow(p.box, GAP / 2))) return false;
    if (!p.lead) return true;
    if (segmentHitsBox(p.lead[0], p.lead[1], grow(q.box, GAP / 2))) return false;
    if (!q.lead) return true;
    // two from one place (a wall of two storeys): apart from there on
    if (Math.hypot(p.lead[0][0] - q.lead[0][0], p.lead[0][1] - q.lead[0][1]) < GAP) return Math.min(toSeg(p.lead[1], ...q.lead), toSeg(q.lead[1], ...p.lead)) >= GAP * 2;
    return !(crosses(p.lead[0], p.lead[1], q.lead[0], q.lead[1]) || Math.min(toSeg(p.lead[0], ...q.lead), toSeg(p.lead[1], ...q.lead), toSeg(q.lead[0], ...p.lead), toSeg(q.lead[1], ...p.lead)) < GAP);
  };
  type Plan = Map<string, Place>;
  const best = (w: Word, plan: Plan) => w.places.find((p) => { for (const q of plan.values()) if (!apart(p, q)) return false; return true; });
  /** a word with no place, or with a bad one, moves one or two others aside — when all of them together stand better so */
  const shift = (w: Word, plan: Plan, byKey: ReadonlyMap<string, Word>) => {
    const had = plan.get(w.key);
    for (const p of w.places) {
      if (p.cost >= (had?.cost ?? Infinity) || looks > effort.looks) return;
      const off: [string, Place][] = [];
      for (const [k0, q] of plan) if (k0 !== w.key && !apart(p, q) && off.push([k0, q]) > 2) break;
      if (off.length > 2) continue;
      for (const [k0] of off) plan.delete(k0);
      plan.set(w.key, p);
      let n = p.cost - (had?.cost ?? lostOf(w));
      const put: string[] = [];
      for (const [k0, q] of off) { const at0 = best(byKey.get(k0)!, plan); if (at0) { plan.set(k0, at0); put.push(k0); } n += (at0?.cost ?? lostOf(byKey.get(k0)!)) - q.cost; }
      if (n < -0.01) return;
      for (const k0 of put) plan.delete(k0);
      for (const [k0, q] of off) plan.set(k0, q);
      if (had) plan.set(w.key, had); else plan.delete(w.key);
    }
  };
  const costOf = (words: readonly Word[], plan: Plan) => words.reduce((n, w) => n + (plan.get(w.key)?.cost ?? lostOf(w)), 0);
  /** whose turn is first decides who gives way: a few fixed orders, each put right by looking at every word once more; the best one stays, its bad places moved */
  const settle = (words: readonly Word[]): Plan => {
    const ds = words.filter((w) => w.what === "ds"), of = words.filter((w) => w.what !== "ds"), long = (w: Word) => byRun.get(w.of)!.L;
    const tight = [...of].sort((p, q) => p.places.length - q.places.length);
    const byKey = new Map(words.map((w) => [w.key, w]));
    let top: Plan = new Map(), least = Infinity;
    for (const order of [[...ds, ...of], [...ds, ...tight], [...tight, ...ds], [...ds, ...[...of].sort((p, q) => long(p) - long(q))], [...ds, ...[...of].reverse()]].slice(0, effort.orders)) {
      const plan: Plan = new Map();
      for (const w of order) { const p = best(w, plan); if (p) plan.set(w.key, p); }
      for (let round = 0; round < 3; round++) {
        let moved = false;
        for (const w of order) { const was = plan.get(w.key); plan.delete(w.key); const p = best(w, plan); if (p) plan.set(w.key, p); moved ||= p !== was; }
        if (!moved) break;
      }
      const n = costOf(words, plan);
      if (n < least) [top, least] = [plan, n];
    }
    looks = 0;
    const costAt = (w: Word) => top.get(w.key)?.cost ?? lostOf(w);
    for (let round = 0; round < 3; round++) for (const w of [...words].sort((p, q) => costAt(q) - costAt(p))) if (costAt(w) > 5) shift(w, top, byKey);
    return top;
  };

  // a length with no place says its line's number, the length is in the table; still no place for a number or a D — the lines round it say numbers too (they are
  // narrower), a few more each time, at last all of them. The page kept is the one with the fewest words that have no place at all, then with the shortest table
  const nos = pipes.map((d) => dsWord(d)), long = new Map(lines.map((l) => [l.r.id, lineWord(l, clientLength(l.r, opts.fmt, show?.feet?.get(l.r.id)), "length")])), short = new Map<string, Word>();
  const numbered = (l: (typeof lines)[number]) => { let w = short.get(l.r.id); if (!w) short.set(l.r.id, (w = lineWord(l, String(l.no), "no"))); return w; };
  const spotOf = (w: Word): Pt => { const l = byRun.get(w.of); return l ? [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2] : pipes.find((d) => d.x.id === w.of)!.p; };
  const only = new Set<string>();
  let words: Word[] = [], plan: Plan = new Map(), least = Infinity;
  for (let round = 0; round < effort.rounds; round++) {
    const ws = [...nos, ...lines.map((l) => (only.has(l.r.id) ? numbered(l) : long.get(l.r.id)!))], now = settle(ws), lost = ws.filter((w) => !now.has(w.key));
    const n = lost.reduce((x, w) => x + (w.what === "ds" ? 1e6 : 1e3), 0) + only.size;
    if (n < least) [words, plan, least] = [ws, now, n];
    if (!lost.length || only.size === lines.length) break;
    // (a word of a big house that found no place among its best ones looks at all of them)
    if (big) for (const w of lost) if (w.what === "ds") { const i = nos.findIndex((x) => x.key === w.key); nos[i] = dsWord(pipes[i]!, true); } else if (w.what === "no") short.set(w.of, lineWord(byRun.get(w.of)!, w.s, "no", true));
    for (const w of lost) {
      if (w.what === "length") { only.add(w.of); continue; }
      const c = spotOf(w), free = lines.filter((l) => !only.has(l.r.id)).map((l) => ({ id: l.r.id, d: toSeg(c, l.a, l.b) })).sort((p, q) => p.d - q.d);
      for (const l of free.slice(0, 3)) only.add(l.id);
    }
    if (round === effort.rounds - 2) for (const l of lines) only.add(l.r.id);
  }
  // …and back: some of those lines gave their lengths for nothing. Each takes it again where it fits — moving others aside, if nobody loses his place by it
  looks = 0;
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!;
      if (w.what !== "no") continue;
      const full = long.get(w.of)!, next = words.map((x, j) => (j === i ? full : x)), now = new Map(plan);
      now.delete(w.key);
      const p = best(full, now);
      if (p) now.set(full.key, p); else shift(full, now, new Map(next.map((x) => [x.key, x])));
      if (!now.has(full.key) || now.size < plan.size) continue;
      [words, plan, again] = [next, now, true];
    }
  }

  // ---- the page: the lower storeys first, the leaders, the marks, the words on top ----
  const label = (w: Word): PhotoItem[] => { const p = plan.get(w.key); return p ? [{ t: "label", of: w.of, what: w.what, x: r1(p.box.x0), y: r1(p.box.y0), w: w.w, h: w.h, s: w.s, fs, ink: w.ink, ...opt(w.of) }] : []; };
  const items: PhotoItem[] = [
    ...[...lines].sort((p, q) => p.story - q.story).map((l): PhotoItem => ({ t: "gutter", id: l.r.id, x1: r1(l.a[0]), y1: r1(l.a[1]), x2: r1(l.b[0]), y2: r1(l.b[1]), sw: l.sw, edge: r2(sheet.line * EDGE), ink: inkOf(l.story), look: STORY_LOOK[l.story], ...opt(l.r.id) })),
    ...words.flatMap((w): PhotoItem[] => { const q = plan.get(w.key)?.lead; return q ? [{ t: "lead", of: w.of, x1: r1(q[0][0]), y1: r1(q[0][1]), x2: r1(q[1][0]), y2: r1(q[1][1]) }] : []; }),
    ...circles.map((c): PhotoItem => ({ t: "corner", id: c.id, x: r1(c.p[0]), y: r1(c.p[1]), r: sheet.corner, ink: "corner", ...opt(c.id) })),
    ...pipes.map((d): PhotoItem => ({ t: "downspout", id: d.x.id, x: r1(d.p[0]), y: r1(d.p[1]), r: sheet.ds, ink: "downspout", ...opt(d.x.id) })),
    ...words.flatMap(label),
  ];
  const unplaced = words.flatMap((w): Unplaced[] => {
    if (w.what === "ds") return plan.has(w.key) ? [] : [{ what: "ds", id: w.of, no: w.s, text: w.s, story: pipes.find((d) => d.x.id === w.of)!.l.story, marked: false, ...opt(w.of) }];
    const l = byRun.get(w.of)!;
    return w.what === "no" || !plan.has(w.key) ? [{ what: "length", id: w.of, no: String(l.no), text: long.get(w.of)!.s, story: l.story, marked: plan.has(w.key), ...opt(w.of) }] : [];
  });
  return { w: W, h: H, items, unplaced };
}
