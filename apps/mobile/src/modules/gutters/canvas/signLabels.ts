/**
 * The words of the drawing (#5521, DS §19а «Знаки чертежа»): each finds a clean place by its own thing or waits for the zoom — on no sign, line, band, leader or other
 * word, ever. By importance: what is in the hand, the gutters' lengths, the splash guards, the groups «2 DS», the downspouts, the ends' L / R, the degrees. A word first
 * gives up its details («D1 · 10′ · drain» → «D1»), then steps off with a thin leader, only then hides. The screen's frame (signs.ts). Pure.
 */
import { drawSign as S, radius } from "@octo/design-tokens";
import { clipSegment, crosses, segmentHitsBox, textWidth, work } from "./labels";
import type { SignRun, Signs } from "./signs";
import { along, boxAt, boxesMeet, boxOf, dist, mix, polyMeetsBox, unit, type Pt, type SignBox } from "./signShapes";

/** a word as it may be said, the fullest first; `storey` — with its «эт 2» */
export interface WordForm { rows: readonly string[]; storey?: true; /** the rows start (end) together at the word's left (right) side; none — each in the middle */ align?: "start" | "end"; /** … but these `n` rows from `row` on stay in the middle of where they stood, `dx` off the word's middle */ own?: { row: number; n: number; dx: number } }
interface Base { id: string; forms: readonly WordForm[]; fs: number; /** the greater — the earlier it finds its place */ rank: number; /** in the hand: said even where there is no clean place */ held?: true; /** more to say of a picked part, once every word stands: about the row that is there, which does not move (#5521: the second tap found another thing under the finger) */ swell?: (said: WordForm) => readonly string[]; /** px for a pencil after the words */ icon?: number }
/** along a line: a gutter's length, the ruler's */
export interface LineWord extends Base { line: { a: Pt; b: Pt }; /** its gutter */ run?: SignRun; /** its group's «эт 2» is said by the first of the list that finds room for it */ storeyOf?: number }
/** by a point: a downspout, a splash guard, an end, a corner */
export interface PointWord extends Base { at: Pt; /** half of the sign it stands by */ r: number; /** where it wants to stand */ out: Pt; /** the sign it belongs to */ own: string; /** the gutter its leader may cross */ gid?: string; /** `ring` — beside it, else off with a leader; `near` — beside it or not at all; `lead` — always off, by a leader; `tight` — one place */ way: "ring" | "near" | "lead" | "tight" }
export type Word = LineWord | PointWord;
export interface PlacedWord { id: string; x: number; y: number; w: number; h: number; form: WordForm; fs: number; /** a thin line to its own sign: it had to step off */ lead?: [Pt, Pt]; at: number; /** stepped off by so much from the middle of its thing */ by?: Pt }

/** where a word stood: the number of its place by its thing (`places`), or how far from its thing it had to step off (`nearest`) */
export type Kept = number | Pt;

export interface LabelsIn {
  signs: Signs; words: readonly Word[];
  /** the canvas and what lies over it on each side: a word there is not seen */
  viewport: { w: number; h: number }; clear?: { t: number; r: number; b: number; l: number };
  padX: number;
  /** where each word stood the last time: it stays there while the place is clean — no word jumps about under a moving finger */
  kept?: ReadonlyMap<string, Kept>;
  /** a thing is under the finger: a word that had no place a frame ago is not looked for all over the screen again — it is when the thing is put down */
  moving?: boolean;
  /** the speed bench: every word, wherever it falls */
  all?: boolean;
}

/** the least height of a plate: its corners stay corners, not a capsule (DS §2.2а) */
const FAR = 120, NET = 16, EDGE = 2, GAP = 2, LEAST_H = 4 * radius.canvasLabel;
const RUN_AT = [0.5, 0.36, 0.64, 0.22, 0.78, 0.1, 0.9], TURNS = [0, 30, -30, 60, -60, 180, 150, -150, 120, -120];
const RING = [0, 45, -45, 90, -90, 25, -25, 70, -70, 135, -135, 180], RING_LEAD = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180], GROUP = [45, -45, 90, -90, 70, -70, 135, -135, 180, 25, -25];
/** a gutter shorter than this may be named from aside, by a leader */
const SHORT = 60;

/** the boxes no word may touch, by the sign they are of (`ring` — of a picked downspout: its own word stands as it stood, #5521) */
function obstacles({ corners, caps, ds, groups, handles, warns }: Signs): (SignBox & { own: string; id: string; ring?: true })[] {
  return [
    ...ds.filter((x) => !x.hidden).map((x) => ({ ...boxAt(x.at, x.size, x.size), id: x.id, own: x.group ?? x.id })),
    ...ds.filter((x) => !x.hidden && x.src.selected).map((x) => ({ ...boxAt(x.at, x.size + S.ring + 2, x.size + S.ring + 2), id: x.id, own: x.group ?? x.id, ring: true as const })),
    ...groups.map((g) => ({ ...g.box, id: g.id, own: g.id })),
    ...corners.flatMap((c) => [
      ...(c.mark ? [{ ...boxOf(c.mark, 1), id: c.id, own: c.id }] : []), ...(c.shield ? [{ ...boxOf(c.shield.q, 1), id: `splash-${c.id}`, own: `splash:${c.id}` }] : []),
      ...(c.src.picked || c.src.lifted ? [{ ...boxAt(c.at, 2 * S.zone + 4, 2 * S.zone + 4), id: c.id, own: c.id }] : []),
    ]),
    ...caps.map((c) => ({ ...boxOf(c.bar, 1.5), id: c.id, own: c.id })),
    ...handles.map((h) => ({ ...boxAt(h.at, 2 * S.handle + 2, 2 * S.handle + 2), id: `handle-${h.id}`, own: h.runId })),
    ...warns.map((w) => ({ ...boxAt(w.at, 2 * S.warn, 2 * S.warn), id: `warn-${w.id}`, own: "" })),
  ];
}

export function placeWords(q: LabelsIn): PlacedWord[] {
  work.layouts++;
  const { signs: s, viewport: vp } = q, cl = q.clear ?? { t: 0, r: 0, b: 0, l: 0 }, view: SignBox = { x0: cl.l + EDGE, y0: cl.t + EDGE, x1: vp.w - cl.r - EDGE, y1: vp.h - cl.b - EDGE };
  const boxes = obstacles(s), out: PlacedWord[] = [], /** … the boxes of the same */ taken: SignBox[] = [], leads: [Pt, Pt][] = [], said = new Set<number>();
  /** the strips no word lies in: the house's side, the guard and the old gutter on the face's */
  const strips = s.runs.flatMap((r) => {
    const face = (r.mesh ? mix([8, 12], s.near) : 0) + (r.gone && r.src.work === "replace" ? 11 : 0);
    return [{ q: r.band as readonly Pt[], b: boxOf(r.band) }, ...(face ? [along(r.a, r.n, 2)].map((p) => { const t = [p, along(r.b, r.n, 2), along(r.b, r.n, face), along(r.a, r.n, face)]; return { q: t as readonly Pt[], b: boxOf(t) }; }) : [])];
  });
  const signOf = new Set([...s.ds.map((x) => x.id), ...s.groups.map((g) => g.id)]);
  const named = (w: Word) => ("own" in w ? w.way !== "tight" && signOf.has(w.own) : !!w.run && dist(w.line.a, w.line.b) < SHORT);
  const grow = (b: SignBox, g: number) => ({ x0: b.x0 - g, y0: b.y0 - g, x1: b.x1 + g, y1: b.y1 + g });
  const off = (p: Pt, a: Pt, b: Pt) => { const v = [b[0] - a[0], b[1] - a[1]] as const, l = v[0] ** 2 + v[1] ** 2 || 1, t = Math.min(1, Math.max(0, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / l)); const x = p[0] - a[0] - v[0] * t, y = p[1] - a[1] - v[1] * t; return Math.sqrt(x * x + y * y); };
  const lineOf = (w: Word) => ("line" in w ? w.line : undefined), runId = (w: Word) => ("line" in w ? w.run?.id : undefined);

  const clean = (w: Word, x: number, y: number, W: number, H: number, lead?: [Pt, Pt], anyWay = false): boolean => {
    work.tries++;
    const b = boxAt([x, y], W, H), own = "own" in w ? w.own : undefined, line = lineOf(w), id = runId(w);
    if (b.x0 < view.x0 || b.y0 < view.y0 || b.x1 > view.x1 || b.y1 > view.y1) return false;
    if (taken.some((o) => boxesMeet(b, o, GAP))) return false;
    if (boxes.some((o) => !(o.ring && o.own === own) && boxesMeet(b, o, o.own === own ? 0 : 1))) return false;
    const wide = grow(b, 3);
    if (s.runs.some((r) => segmentHitsBox(r.a, r.b, wide))) return false;
    if (strips.some((t) => boxesMeet(t.b, b) && polyMeetsBox(t.q, b))) return false;
    if (leads.some((l) => segmentHitsBox(l[0], l[1], b))) return false;
    if (!lead) {
      // it is read as its own: nearer to its thing than to any other of the kind
      if (line && id) { const d = off([x, y], line.a, line.b); if (s.runs.some((r) => r.id !== id && off([x, y], r.a, r.b) < d - 1)) return false; }
      else if ("at" in w) { const d = dist([x, y], w.at); if (s.ds.some((o) => o.id !== own && o.group !== own && !o.hidden && dist(o.at, [x, y]) < d)) return false; }
      return true;
    }
    if (anyWay) return true;
    if (taken.some((o) => segmentHitsBox(lead[0], lead[1], o))) return false;
    if (boxes.some((o) => o.own !== own && !(id && s.ds.some((d) => d.id === o.id && d.run.id === id)) && segmentHitsBox(lead[0], lead[1], grow(o, 1)))) return false;
    if (leads.some((l) => crosses(l[0], l[1], lead[0], lead[1]))) return false;
    const gid = "gid" in w ? w.gid : id;
    return !s.runs.some((r) => r.id !== gid && crosses(r.a, r.b, lead[0], lead[1]));
  };

  /** the places to try, the best first; from `from` on — with a leader out of `mid` */
  const places = (w: Word, W: number, H: number): { at: [number, number][]; from: number; mid: Pt; r: number } => {
    const at: [number, number][] = [], reach = (n: Pt) => Math.min(W / 2 / (Math.abs(n[0]) || 1e-6), H / 2 / (Math.abs(n[1]) || 1e-6));
    const ring = (c: Pt, a0: number, gaps: readonly number[], turns: readonly number[]) => { for (const g of gaps) for (const deg of turns) { const a = a0 + (deg * Math.PI) / 180, n: Pt = [Math.cos(a), Math.sin(a)], k = reach(n) + g; at.push([c[0] + n[0] * k, c[1] + n[1] * k]); } };
    if ("line" in w) {
      const r = w.run, seen = clipSegment([...w.line.a], [...w.line.b], view);
      if (!seen) return { at, from: 0, mid: w.line.a, r: 0 }; // (a gutter out of sight says nothing)
      const [a, b] = seen, L = dist(w.line.a, w.line.b), u = unit([b[0] - a[0], b[1] - a[1]]), n: Pt = r?.n ?? [-u[1], u[0]];
      const face = r ? (r.mesh ? mix([5, 9], s.near) : 0) + (r.gone ? (r.src.work === "replace" ? 9 : 2) : 0) : 0, back = r ? dist(r.band[0], r.band[3]) + 1 : 0;
      for (const row of r ? [0, 1] : [0, 1, 2, 3]) for (const sd of [1, -1]) for (const t of RUN_AT) {
        const v: Pt = [n[0] * sd, n[1] * sd], k = Math.abs(v[0]) * (W / 2) + Math.abs(v[1]) * (H / 2) + (sd > 0 ? face : back) + 7 + row * 17;
        at.push([a[0] + (b[0] - a[0]) * t + v[0] * k, a[1] + (b[1] - a[1]) * t + v[1] * k]);
      }
      const from = at.length, mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (r && L < SHORT) ring(mid, Math.atan2(n[1], n[0]), [14, 24, 36, 52], TURNS);
      return { at, from, mid, r: 4 };
    }
    const a0 = Math.atan2(w.out[1], w.out[0]);
    if (w.way === "tight") ring(w.at, a0, [w.r + 1], [0]);
    else if (w.way === "lead") ring(w.at, a0, [12, 20, 30, 42].map((g) => g + w.r), GROUP);
    else ring(w.at, a0, [4, 9].map((g) => g + w.r), RING);
    const from = w.way === "lead" ? 0 : at.length;
    if (w.way === "ring") ring(w.at, a0, [16, 26, 38, 52, 68].map((g) => g + w.r), RING_LEAD);
    return { at, from, mid: w.at, r: w.r };
  };
  const size = (w: Word, f: WordForm) => ({ W: Math.max(...f.rows.map((x) => textWidth(x, w.fs, 0))) + 2 * q.padX + (w.icon ?? 0), H: Math.max(LEAST_H, (w.fs + 3) * f.rows.length) });

  const nearest = (w: Word, forms: readonly WordForm[], far = Infinity): PlacedWord | undefined => {
    for (const form of forms) {
      const { W, H } = size(w, form), p = places(w, W, H), at0 = p.at[0];
      if (!at0 || p.mid[0] < view.x0 || p.mid[0] > view.x1 || p.mid[1] < view.y0 || p.mid[1] > view.y1) return undefined;
      const e = (n: Pt) => Math.min(W / 2 / (Math.abs(n[0]) || 1e-6), H / 2 / (Math.abs(n[1]) || 1e-6));
      const stand = (x: number, y: number, anyWay: boolean): PlacedWord | undefined => {
        const n = unit([x - p.mid[0], y - p.mid[1]]), k = e(n), lead: [Pt, Pt] = [along(p.mid, n, p.r), along([x, y], n, -k)];
        return dist([x, y], p.mid) > k + p.r && clean(w, x, y, W, H, lead, anyWay) ? { id: w.id, x, y, w: W, h: H, form, fs: w.fs, at: -1, by: [x - p.mid[0], y - p.mid[1]], lead } : undefined;
      };
      const was = q.kept?.get(w.id);
      if (typeof was === "object") { const still = stand(p.mid[0] + was[0], p.mid[1] + was[1], false); if (still) return still; }
      const spots: [number, number, number][] = [];
      for (let x = view.x0 + W / 2; x <= view.x1 - W / 2; x += NET) for (let y = view.y0 + H / 2; y <= view.y1 - H / 2; y += NET) { const d = dist([x, y], at0); if (d <= far) spots.push([x, y, d]); }
      spots.sort((a, b) => a[2] - b[2]);
      // (gutters close by on every side: its leader may cross them, the word itself lies on none)
      for (const anyWay of far < Infinity ? [false] : [false, true]) for (const [x, y] of spots) { const it = stand(x, y, anyWay); if (it) return it; }
    }
    return undefined;
  };

  // where each downspout's word stands across its gutter, by its mark: a gutter's length has the whole gutter to stand along and leaves it — «D1» was pushed off its mark by a
  // length that happened to be in the middle (e2e 4161)
  const wish = q.words.flatMap((w): (SignBox & { gid?: string })[] => {
    if (!("own" in w) || w.way !== "ring" || !w.gid || !s.ds.some((x) => x.id === w.own && !x.group)) return [];
    const { W, H } = size(w, w.forms[0]!), p = places(w, W, H).at[0]!;
    return [{ ...boxAt(p, W, H), gid: w.gid }];
  });
  for (const w of [...q.words].sort((a, b) => b.rank - a.rank)) {
    const group = "line" in w ? w.storeyOf : undefined, forms = group === undefined ? w.forms : w.forms.filter((f) => !f.storey || !said.has(group));
    // (its thing is far past the screen: no place is even tried)
    if ("at" in w && !q.all && (w.at[0] < view.x0 - FAR || w.at[0] > view.x1 + FAR || w.at[1] < view.y0 - FAR || w.at[1] > view.y1 + FAR)) continue;
    const put = (): PlacedWord | undefined => {
      for (const form of forms) {
        const { W, H } = size(w, form), p = places(w, W, H), order = [...p.at.keys()], was = q.kept?.get(w.id);
        if ("line" in w && w.run) { const free = (i: number) => +(i >= RUN_AT.length || wish.some((b) => b.gid === w.run!.id && boxesMeet(b, boxAt(p.at[i]!, W, H), GAP))), near = order.slice(0, RUN_AT.length); order.splice(0, near.length, ...near.sort((a, b) => free(a) - free(b))); }
        if (typeof was === "number" && was < order.length) { order.splice(was, 1); order.unshift(was); }
        for (const i of order) {
          const [x, y] = p.at[i]!;
          let lead: [Pt, Pt] | undefined;
          if (i >= p.from) { const n = unit([x - p.mid[0], y - p.mid[1]]), e = Math.min(W / 2 / (Math.abs(n[0]) || 1e-6), H / 2 / (Math.abs(n[1]) || 1e-6)); lead = [along(p.mid, n, p.r), along([x, y], n, -e)]; }
          if (clean(w, x, y, W, H, lead)) return { id: w.id, x, y, w: W, h: H, form, fs: w.fs, at: i, ...(lead ? { lead } : {}) };
        }
      }
      // every downspout is named, and a short gutter says its length, however small they are on the screen: the nearest clean place round about, by a leader that crosses nothing
      if (!w.held && !q.all) return named(w) && !(q.moving && q.kept && !q.kept.has(w.id)) ? nearest(w, forms.slice(-1), FAR) : undefined;
      // in the hand and no clean place by it (its thing is at the screen's edge, others all round): the nearest clean place on the screen, by a leader — a word lies on
      // nothing even then; its thing is out of sight — nothing is said (#5521)
      if (!q.all) return nearest(w, forms);
      const form = forms[0]!, { W, H } = size(w, form), at0 = places(w, W, H).at[0], fit = (v: number, a: number, b: number) => (a > b ? v : Math.min(b, Math.max(a, v)));
      if (!at0) return undefined;
      return { id: w.id, x: fit(at0[0], view.x0 + W / 2, view.x1 - W / 2), y: fit(at0[1], view.y0 + H / 2, view.y1 - H / 2), w: W, h: H, form, fs: w.fs, at: 0 };
    };
    const done = put();
    if (!done) continue;
    if (group !== undefined && done.form.storey) said.add(group);
    out.push(done);
    taken.push(boxAt([done.x, done.y], done.w, done.h));
    if (done.lead) leads.push(done.lead);
  }
  // what a picked part says more, about its own first row: that row stays under the finger, no other word gives way
  const more: [Word & PointWord, readonly string[]][] = [];
  for (const [i, o] of out.entries()) {
    const w = q.words.find((x) => x.id === o.id)!, rows = w.swell?.(o.form);
    if (!rows || rows.join() === o.form.rows.join()) continue;
    const [mine] = taken.splice(i, 1), n = o.form.rows.length, tries: PlacedWord[] = [];
    for (const down of rows.length > n ? [true, false] : [true]) for (const align of [undefined, "start", "end"] as const) {
      const said = { ...o.form, rows: down ? rows : [...rows.slice(n), ...rows.slice(0, n)] }, { W, H } = size(w, said);
      const x = o.x + (align === "start" ? (W - o.w) / 2 : align === "end" ? (o.w - W) / 2 : 0), form: WordForm = { ...said, ...(align && rows[0] !== o.form.rows[0] ? { align } : align ? { align, own: { row: down ? 0 : rows.length - n, n, dx: o.x - x } } : {}) }, line = w.fs + 3, y = o.y + ((down ? 1 : -1) * (H - line * n)) / 2;
      tries.push({ ...o, x, y, w: W, h: H, form });
    }
    const best = tries.find((t) => clean(w, t.x, t.y, t.w, t.h, o.lead)) ?? o;
    if (best === o && rows.length > n && "own" in w) more.push([w, rows.slice(n)]); // no room about it: as a word of its own, close by
    out[i] = best;
    taken.splice(i, 0, best === o ? mine! : boxAt([best.x, best.y], best.w, best.h));
  }
  for (const [w, rows] of more) { const it = nearest({ ...w, id: `fit:${w.own}` }, [{ rows }], FAR); if (it) out.push(it); }
  return out;
}
