/**
 * The crew's cut list (#5173, founder 23.12.2026: «скомпоновать… или на одну, или на две… не обязательно делать их такими огромными
 * картинки»): one small plan with the numbers, then a card per DIFFERENT gutter — two in a row, a card never breaks between pages.
 * - pieces that are cut the same (the stock, the length, both ends, the outlets, the storey and side) are one card «№ 21, 22, 23 × 3»;
 * - a card is the gutter seen from its face: the thick line — the wall, the thin one — the face; the ends as they are cut (a mitre's slant, a
 *   cap), an outlet by its distance to the nearer end; a gutter longer than `plainFt` has a break mark, it is not drawn small;
 * - cards stand by stock (what is on the machine), its material and gauge once over them.
 * Pure. Shapes are the core's (docPages), sizes — tokens `cutSheet` in points: the text prints at its size.
 */
import { cutSheet as C, print } from "@octo/design-tokens";
import type { DictKey } from "@/i18n";
import { sheetSvg, type DocPrim } from "@/features/docPages";
import { esc } from "@/features/docSheet";
import { partNos } from "../canvas/partNo";
import { fmtLen, type LenFormat } from "../canvas/format";
import { deg1 } from "../canvas/cornerAngle";
import { manyStories, storyOf } from "../canvas/scene";
import { facadeKey, isFacade } from "../draw/facade";
import { outletOf } from "../draw/outletPick";
import { capSide, cornerChoiceOf, cornerCut, cutAngleDeg, findCorners, houseSides, runEnds, runLengthIn, sixteenth, withoutDuplicates, type CornerChoice, type Drawing, type DrawnRun, type FoundCorner, type P } from "../geometry";
import { sizeText } from "../prices";
import { contours } from "./blueprint";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;
const word = (t: Tr, key: string, raw: string) => {
  const v = t(key as DictKey);
  return v === key ? raw : v;
};
const NB = "\u00a0";

/* ---------- what is cut ---------- */

export interface CutEnd {
  kind: "cap" | "corner" | "join";
  hand?: "L" | "R";
  corner?: FoundCorner["kind"];
  angleDeg?: number;
  /** the slant of the end, degrees (a box miter: the gutter ends straight — 0) */
  cutDeg: number;
  outward?: boolean;
  method?: CornerChoice["method"];
  /** the gutters it meets — one for each number of the card */
  to: number[];
}
export interface CutOutlet {
  /** «D1» / «O1» — one for each number of the card */
  names: string[];
  /** the hole's size; none — a rain chain */
  size?: string;
  round: boolean;
  only: boolean;
  /** along the wall from the left end, inches */
  leftIn: number;
}
export interface CutCard {
  ns: number[];
  wallIn: number;
  faceIn: number;
  /** seen from the face: left, right */
  ends: [CutEnd, CutEnd];
  outlets: CutOutlet[];
  story: number;
  facade?: string;
  run: DrawnRun;
  /** the stock it is made of: profile, size, material, gauge, finish, colour */
  stock: string;
}

/** every gutter that is put up, the same ones on one card; by stock, then in the drawing's order */
export function cutCards(d0: Drawing, t: Tr, corner: CornerChoice["method"] = "cut"): CutCard[] {
  // a gutter lying on another is one gutter (#1256): the estimate counts it once, so it is cut once
  const d = withoutDuplicates(d0);
  const nos = partNos(d0);
  const side = houseSides(d);
  const corners = findCorners(d);
  const ends = runEnds(d, corners);
  const out = new Map<string, CutCard>();
  const chunks = new Map<string, number>();
  for (const r of d.runs) {
    // a gutter that only comes off is not made
    if (r.attrs.install === false) continue;
    const s = side(r);
    const len = sixteenth(runLengthIn(r));
    const cut = cornerCut(d, { runs: [{ id: r.id, end: 0 }, { id: r.id, end: 0 }] }, corners).runs[0]!;
    // from outside the house: its left end is the start when the house is on the left of a→b
    const startLeft = capSide(0, s) === "L";
    const end = (e: 0 | 1): CutEnd => {
      const x = ends[r.id]![e];
      if (x.kind === "cap") return { kind: "cap", hand: capSide(e, s), cutDeg: 0, to: [] };
      const c = x.kind === "corner" ? corners.find((k) => k.id === x.cornerId) : undefined;
      if (!c) return { kind: "join", cutDeg: 0, to: [] };
      const method = d.corners?.[c.id]?.method ?? cornerChoiceOf(d, c)?.method ?? corner;
      const other = c.runs.find((y) => y.id !== r.id)!;
      return { kind: "corner", corner: c.kind, angleDeg: deg1(180 - c.turnDeg), cutDeg: method === "prefab" ? 0 : deg1(cutAngleDeg(c.turnDeg)), outward: !!c.outward, method, to: [nos.run.get(other.id) ?? 0] };
    };
    const outlets = d.downspouts.filter((x) => x.runId === r.id).map((x): CutOutlet => {
      const at = Math.min(len, Math.max(0, x.atIn));
      const own = outletOf(x);
      return {
        names: [x.outletOnly ? t("mod.gutters.outlet.no", { n: nos.outlet.get(x.id) ?? 0 }) : t("mod.gutters.ds", { n: nos.ds.get(x.id) ?? 0 })],
        ...(x.chain ? {} : { size: String(own?.size ?? x.size) }),
        round: (own?.shape ?? x.shape) === "round",
        only: !!x.outletOnly,
        leftIn: sixteenth(startLeft ? at : len - at),
      };
    }).sort((a, b) => a.leftIn - b.leftIn);
    const a = r.attrs;
    const stock = JSON.stringify([a.profile, a.size, a.material, a.gauge, a.finish, a.color].map((v) => v ?? ""));
    const card: CutCard = {
      ns: [nos.run.get(r.id)!], wallIn: len, faceIn: cut.frontIn, ends: startLeft ? [end(0), end(1)] : [end(1), end(0)], outlets,
      story: storyOf(a.story), ...(isFacade(a.facade) ? { facade: a.facade } : {}), run: r, stock,
    };
    const same = JSON.stringify([stock, card.wallIn, card.faceIn, card.story, card.facade, card.ends.map(({ to: _to, ...e }) => e), outlets.map(({ names: _n, ...o }) => o)]);
    // a very long row of numbers would not fit its card: a new card after `chunk` of them
    let k = chunks.get(same) ?? 0;
    if ((out.get(`${same}#${k}`)?.ns.length ?? 0) >= C.chunk) chunks.set(same, ++k);
    const had = out.get(`${same}#${k}`);
    if (!had) {
      out.set(`${same}#${k}`, card);
      continue;
    }
    had.ns.push(...card.ns);
    had.ends.forEach((e, i) => e.to.push(...card.ends[i]!.to));
    had.outlets.forEach((o, i) => o.names.push(...card.outlets[i]!.names));
  }
  const cards = [...out.values()];
  const order = [...new Set(cards.map((c) => c.stock))];
  return order.flatMap((s) => cards.filter((c) => c.stock === s));
}

/* ---------- shapes ---------- */

const r2 = (x: number) => Math.round(x * 100) / 100;
/** a text's width in points (docPages has no measuring; wide enough for Inter) */
const textW = (s: string, fs: number) => Array.from(s).length * fs * (s.length < 9 ? 0.58 : 0.5);
class Pen {
  items: DocPrim[] = [];
  line(a: P, b: P, sw: number, dash?: number) {
    this.items.push({ t: "l", x1: r2(a[0]), y1: r2(a[1]), x2: r2(b[0]), y2: r2(b[1]), sw, ink: "ink", ...(dash ? { dash } : {}) });
  }
  text(x: number, y: number, s: string, fs: number, anchor: "start" | "middle" | "end" = "middle") {
    this.items.push({ t: "x", x: r2(x), y: r2(y + fs * 0.35), s, fs, anchor });
  }
  /** a text on white: the line under it is broken */
  label(x: number, y: number, s: string, fs: number) {
    const w = textW(s, fs) + 4;
    this.items.push({ t: "r", x: r2(x - w / 2), y: r2(y - fs * 0.6), w: r2(w), h: r2(fs * 1.2) });
    this.text(x, y, s, fs);
  }
  circle(c: P, r: number, sw: number) {
    this.items.push({ t: "c", cx: r2(c[0]), cy: r2(c[1]), r, sw, fill: "paper" });
  }
  dot(c: P, r: number) {
    this.items.push({ t: "c", cx: r2(c[0]), cy: r2(c[1]), r, sw: 0, fill: "ink" });
  }
  square(c: P, r: number, sw: number) {
    this.items.push({ t: "r", x: r2(c[0] - r), y: r2(c[1] - r), w: 2 * r, h: 2 * r });
    const q: P[] = [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]];
    q.forEach((p, i) => this.line(p, q[(i + 1) % 4]!, sw));
  }
  /** a dimension line with slash ticks */
  dim(x0: number, x1: number, y: number) {
    this.line([x0, y], [x1, y], C.thinW);
    for (const x of [x0, x1]) this.line([x - C.tick, y + C.tick], [x + C.tick, y - C.tick], C.faceW);
  }
}

const bothText = (t: Tr, c: CutCard, fmt: LenFormat) => (c.wallIn === c.faceIn ? fmtLen(c.wallIn, fmt) : t("mod.gutters.cut.both", { wall: fmtLen(c.wallIn, fmt), face: fmtLen(c.faceIn, fmt) }));
const outletText = (o: CutOutlet, c: CutCard, fmt: LenFormat) => `${o.names.join(", ")}${o.size ? ` ${sizeText(o.size)}` : ""} · ${fmtLen(Math.min(o.leftIn, sixteenth(c.wallIn - o.leftIn)), fmt)}`;

/** the gutter of a card, seen from its face: the wall over the face, dimensions over and under it */
export function cutStrip(c: CutCard, t: Tr, fmt: LenFormat): { w: number; h: number; items: DocPrim[] } {
  const p = new Pen();
  const room = C.cardW - 2 * C.edge;
  const long = c.wallIn > C.plainFt * 12;
  // never shorter than its own words with the ticks at their sides
  const W = long ? room : Math.min(room, Math.max(C.minLen, textW(bothText(t, c, fmt), C.font) + 8 * C.tick, (room * c.wallIn) / (C.plainFt * 12)));
  const x0 = (C.cardW - W) / 2, x1 = x0 + W;
  const yw = C.dimH, yf = yw + C.bodyH;
  // a mark at the very end stands inside the gutter, clear of its cap: its place is the number, not the scale
  const in0 = C.outletH / 2 + C.capW;
  const px = (inches: number) => Math.min(x1 - in0, Math.max(x0 + in0, x0 + (W * inches) / (c.wallIn || 1)));
  // the mitre: the face goes further than the wall at an outside corner, stops short of it at an inside one
  const slant = (e: CutEnd) => (e.cutDeg ? C.bodyH * Math.tan((e.cutDeg * Math.PI) / 180) * (e.outward ? 1 : -1) : 0);
  const f0 = x0 - slant(c.ends[0]), f1 = x1 + slant(c.ends[1]);
  p.line([f0, yf], [f1, yf], C.faceW);
  ([[x0, f0, c.ends[0]], [x1, f1, c.ends[1]]] as const).forEach(([a, b, e]) => p.line([a, yw], [b, yf], e.kind === "cap" ? C.capW : C.faceW, e.kind === "join" ? C.tick : undefined));
  p.line([x0, yw], [x1, yw], C.wallW);
  // the break of a long one: in its longest stretch with no outlet
  if (long) {
    const xs = [x0, ...c.outlets.map((o) => px(o.leftIn)), x1];
    let k = 0;
    for (let i = 1; i < xs.length - 1; i++) if (xs[i + 1]! - xs[i]! > xs[k + 1]! - xs[k]!) k = i;
    const m = (xs[k]! + xs[k + 1]!) / 2, g = C.breakW / 2, s = C.breakW / 2;
    p.items.push({ t: "r", x: r2(m - g), y: r2(yw - 2), w: C.breakW, h: C.bodyH + 4 });
    for (const q of [m - g, m + g]) p.line([q + s, yw - 3], [q - s, yf + 3], C.thinW);
  }
  // the length
  const yd = C.dimH / 2 - 1;
  p.dim(x0, x1, yd);
  for (const x of [x0, x1]) p.line([x, yd - C.tick], [x, yw - C.wallW], C.thinW);
  p.label((x0 + x1) / 2, yd, bothText(t, c, fmt), C.font);
  // the outlets: a mark in the gutter, its distance to the nearer end under it; dimensions that would meet take the next row
  const lanes: { a: number; b: number }[][] = [];
  const ym = (yw + yf) / 2;
  for (const o of c.outlets) {
    const x = px(o.leftIn);
    const fromLeft = o.leftIn <= c.wallIn - o.leftIn;
    const e = fromLeft ? x0 : x1;
    const s = outletText(o, c, fmt), tw = textW(s, C.minPt) + 4;
    const inside = Math.abs(x - e) > tw + 4 * C.tick;
    // too short for its words: they stand beside it, on the side of the gutter's middle
    let tx = inside ? (x + e) / 2 : fromLeft ? Math.max(x, e) + C.tick * 2 + tw / 2 : Math.min(x, e) - C.tick * 2 - tw / 2;
    tx = Math.min(C.cardW - tw / 2, Math.max(tw / 2, tx));
    const a = Math.min(x, e, tx - tw / 2) - C.tick, b = Math.max(x, e, tx + tw / 2) + C.tick;
    let i = lanes.findIndex((l) => l.every((q) => b < q.a || a > q.b));
    if (i < 0) i = lanes.push([]) - 1;
    lanes[i]!.push({ a, b });
    const y = yf + C.laneH * (i + 0.5) + 2;
    p.line([x, ym], [x, y + C.tick], C.thinW);
    p.line([e, yf], [e, y + C.tick], C.thinW);
    p.dim(Math.min(x, e), Math.max(x, e), y);
    p.label(tx, y, s, C.minPt);
  }
  for (const o of c.outlets) {
    const q: P = [px(o.leftIn), ym];
    if (o.round) p.circle(q, C.outletH / 2, C.faceW);
    else p.square(q, C.outletH / 2, C.faceW);
  }
  return { w: C.cardW, h: yf + (lanes.length ? C.laneH * lanes.length + 3 : 4), items: p.items };
}

const cornerWord = (t: Tr, k: FoundCorner["kind"]) => t(k === "in" ? "mod.gutters.draw.cornerIn" : k === "out" ? "mod.gutters.draw.cornerOut" : "mod.gutters.draw.cornerBay");
const numbers = (ns: readonly number[]) => `№${NB}${ns.join(`,${NB}`)}`;
export function endText(t: Tr, e: CutEnd): string {
  if (e.kind === "cap") return t("mod.gutters.shop.endCap", { s: e.hand! });
  if (e.kind === "join") return t("mod.gutters.shop.join");
  const p = { k: cornerWord(t, e.corner!), deg: e.angleDeg! };
  const how = e.method && e.method !== "cut" ? t(`mod.gutters.attr.cm.${e.method}` as DictKey) : "";
  const cut = e.cutDeg ? `${t("mod.gutters.cut.miter", { ...p, cut: e.cutDeg })}${how ? ` · ${how}` : ""}` : t("mod.gutters.cut.miterHow", { ...p, how });
  return `${cut} →${NB}${numbers(e.to)}`;
}
const gutterText = (t: Tr, r: DrawnRun) => `${sizeText(String(r.attrs.size))} ${word(t, `mod.gutters.pr.prof.${r.attrs.profile}`, String(r.attrs.profile))}`;
const colorText = (t: Tr, r: DrawnRun) => (r.attrs.color ? word(t, `mod.gutters.attr.c.${r.attrs.color}`, String(r.attrs.color)) : "");

const materialText = (t: Tr, r: DrawnRun) => (r.attrs.material ? word(t, `mod.gutters.attr.m.${r.attrs.material}`, String(r.attrs.material)) : "");
const finishText = (t: Tr, r: DrawnRun) => (r.attrs.finish ? word(t, `mod.gutters.attr.f.${r.attrs.finish}`, String(r.attrs.finish)) : "");
const gaugeText = (r: DrawnRun) => (r.attrs.gauge ? `${String(r.attrs.gauge).replace(/^\./, "0.")}″` : "");

/**
 * The cards in rows of two, by stock; a row never breaks between pages. What every gutter shares of its metal is said once in the heading,
 * a difference stands on the card — so no card of its own stock leaves half a row empty.
 */
export function cutCardsHtml(cards: CutCard[], t: Tr, fmt: LenFormat, many: boolean): string {
  const facts = [(r: DrawnRun) => gaugeText(r), (r: DrawnRun) => materialText(t, r), (r: DrawnRun) => finishText(t, r)];
  const one = (f: (r: DrawnRun) => string) => new Set(cards.map((c) => f(c.run))).size === 1;
  const own = facts.filter((f) => !one(f));
  const n = cards.reduce((s, c) => s + c.ns.length, 0);
  const sum = cards.reduce((s, c) => s + c.ns.length * c.wallIn, 0);
  const shared = facts.filter(one).map((f) => f(cards[0]!.run));
  const head = [...shared, t("mod.gutters.cut.sum", { n, k: cards.length, len: fmtLen(sum, fmt) })].filter(Boolean).join(" · ");
  const card = (c: CutCard | undefined) => {
    if (!c) return "<td></td>";
    const what = [gutterText(t, c.run), ...own.map((f) => f(c.run)), colorText(t, c.run), many ? t("mod.gutters.story", { n: c.story }) : "", c.facade ? t(facadeKey(c.facade as never)) : ""].filter(Boolean).join(" · ");
    return `<td class="cut-c"><div class="cut-h"><b>${esc(numbers(c.ns))}${c.ns.length > 1 ? `${NB}${NB}×${NB}${c.ns.length}` : ""}</b><span>${esc(what)}</span></div>${sheetSvg(cutStrip(c, t, fmt))}<div class="cut-e"><span>${esc(endText(t, c.ends[0]))}</span><span>${esc(endText(t, c.ends[1]))}</span></div></td>`;
  };
  let rows = "";
  for (let i = 0; i < cards.length; i += 2) rows += `<tr>${card(cards[i])}<td></td>${card(cards[i + 1])}</tr>`;
  return `<h2>${esc(t("mod.gutters.view.runs"))}<span class="cut-n">${esc(head)}</span></h2><p class="cut-l">${esc(t("mod.gutters.cut.legend"))}</p><table class="cut"><colgroup><col><col class="cut-g"><col></colgroup>${rows}</table>`;
}

interface CutCell { title: string; qty?: string; lines: string[]; /** what must not be missed */ strong?: string[] }
/** short rows in three columns: a name with its quantity at the right, what it is under it */
export function cutCols(groups: { head?: string; cells: CutCell[] }[]): string {
  const cell = (c?: CutCell) => (c ? `<td>${c.qty ? `<span class="cut-q">${esc(c.qty)}</span>` : ""}<b>${esc(c.title)}</b>${c.lines.filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join("")}${(c.strong ?? []).map((l) => `<div class="cut-w">${esc(l)}</div>`).join("")}</td>` : "<td></td>");
  return `<table class="cut-d"><colgroup><col><col><col></colgroup>${groups
    .map((g) => `${g.head ? `<tr class="grp"><td colspan="3">${esc(g.head)}</td></tr>` : ""}${Array.from({ length: Math.ceil(g.cells.length / 3) }, (_, i) => `<tr>${[0, 1, 2].map((k) => cell(g.cells[i * 3 + k])).join("")}</tr>`).join("")}`)
    .join("")}</table>`;
}

/* ---------- the plan ---------- */

type Box = [number, number, number, number];
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * The plan of the numbers: every storey on its own (one over the other they are not read), gutters far apart side by side — all in one
 * scale, at most `planH` high. A number stands by its gutter, «D1» by its mark; the lengths — when every one of them has a place (the cards
 * have them all anyway).
 */
export function keyPlan(d0: Drawing, t: Tr, fmt: LenFormat): { w: number; h: number; items: DocPrim[] } | null {
  const d = withoutDuplicates(d0);
  if (!d.runs.length) return null;
  const many = manyStories(d.runs);
  const span = (rs: DrawnRun[]) => {
    const xs = rs.flatMap((r) => [r.a[0], r.b[0]]), ys = rs.flatMap((r) => [r.a[1], r.b[1]]);
    return { x: Math.min(...xs), y: Math.max(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  /** `spots`: small parts drawn beside the house — their real place on it is a dot with the number */
  type Group = { runs: DrawnRun[]; own?: boolean; spots?: DrawnRun[] };
  type Tile = Group & { k: number; story: number; x: number; y: number; w: number; h: number; head: number };
  const titleH = many ? C.font * 1.4 : 0;
  const area = (g: Group) => span([...g.runs, ...(g.spots ?? [])]);
  const most = (rs: DrawnRun[]) => Math.max(span(rs).w, span(rs).h) || 1;
  // rows of tiles in a scale; null — higher than the plan may be. A part that would be a dot is drawn at its own, larger scale.
  const pack = (groups: Group[], k: number, max: number): { tiles: Tile[]; h: number } | null => {
    const tiles: Tile[] = [];
    let x = 0, y = 0, rowH = 0, row = 0;
    const centre = () => { for (const tl of tiles.slice(row)) tl.x += (C.sheetW - x) / 2; row = tiles.length; };
    for (const g of groups) {
      const kg = g.own ? Math.max(k, C.planMin / most(g.runs)) : k;
      const pad = g.own ? C.planPadOne : C.planPad;
      const s = area(g), w = s.w * kg + 2 * pad, h = s.h * kg + 2 * pad;
      const story = storyOf(g.runs[0]!.attrs.story);
      // small parts of a storey stand one under another, while they are no higher than the house beside them
      const over = tiles[tiles.length - 1];
      if (g.own && over?.own && over.story === story && over.y + over.h + h <= y + rowH) {
        const more = Math.max(0, w - over.w);
        if (x + more <= C.sheetW) {
          tiles.push({ ...g, k: kg, story, x: over.x, y: over.y + over.h, w: over.w + more, h, head: 0 });
          x += more;
          continue;
        }
      }
      if (w > C.sheetW) return null;
      if (x + w > C.sheetW) { centre(); y += rowH; x = 0; rowH = 0; }
      tiles.push({ ...g, k: kg, story, x, y, w, h: h + titleH, head: titleH });
      x += w;
      rowH = Math.max(rowH, h + titleH);
    }
    centre();
    return y + rowH <= max ? { tiles, h: y + rowH } : null;
  };
  const best = (groups: Group[], max: number) => {
    let lo = 0, hi = 2;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (pack(groups, m, max)) lo = m; else hi = m; }
    return lo;
  };
  const stories = [...new Set(d.runs.map((r) => storyOf(r.attrs.story)))].sort((a, b) => a - b);
  const whole = stories.map((s) => d.runs.filter((r) => storyOf(r.attrs.story) === s));
  // a few gutters do not take half a page: the plan is as high as they need
  let max = Math.min(C.planH, C.planBase + C.planPer * d.runs.length);
  // gutters keep their places while each part is seen; a part too small for its number and marks (a porch far from a big house) stands
  // beside, after the houses
  const kWhole = best(whole.map((runs) => ({ runs })), max);
  const houses: Group[] = [], parts: Group[] = [];
  for (const runs of whole) {
    const cs = contours({ runs, downspouts: [] }).map((ix) => [...ix].sort((a, b) => a - b).map((i) => runs[i]!));
    const tiny = cs.slice(1).filter((c) => most(c) * kWhole < C.planMin);
    const house = cs.filter((c) => !tiny.includes(c)).flat(), spots = tiny.flat();
    // a scatter of separate lines has no house to show the places on: its dots would only shrink it
    houses.push({ runs: house, ...(spots.length && spots.length <= Math.max(C.planSpots, house.length) ? { spots } : {}) });
    parts.push(...tiny.map((c) => ({ runs: c, own: true })));
  }
  const groups = [...houses, ...parts];
  let packed = pack(groups, best(groups, max) * 0.999, max);
  // so many parts that they do not fit at all: the plan grows, the text does not shrink
  const seen = (q: typeof packed) => !!q && q.tiles.every((tl) => most(tl.runs) * tl.k >= C.planMin * 0.9);
  while (!seen(packed) && max < C.sheetW) { max += C.planPad; packed = pack(groups, best(groups, max) * 0.999, max); }
  if (!packed) return null;
  const planH = packed.h;
  const p = new Pen();
  const boxes: Box[] = [];
  const free = (b: Box) => b[0] >= 0 && b[2] <= C.sheetW && b[1] >= 0 && b[3] <= planH && !boxes.some((x) => hit(x, b));
  const box = (c: P, w: number, h: number): Box => [c[0] - w / 2, c[1] - h / 2, c[0] + w / 2, c[1] + h / 2];
  const nos = partNos(d0);
  const spots: { n: number; a: P; b: P }[] = [];
  const geo = packed.tiles.flatMap((tl) => {
    const s = area(tl), k = tl.k;
    const dx = tl.x + (tl.w - s.w * k) / 2, dy = tl.y + tl.head + (tl.h - tl.head - s.h * k) / 2;
    if (tl.head) {
      const w = t("mod.gutters.story", { n: tl.story });
      p.text(tl.x, tl.y + C.font * 0.7, w, C.font, "start");
      boxes.push([tl.x, tl.y, tl.x + textW(w, C.font), tl.y + tl.head]);
    }
    for (const r of tl.spots ?? []) {
      const q = (z: P): P => [dx + (z[0] - s.x) * k, dy + (s.y - z[1]) * k];
      spots.push({ n: nos.run.get(r.id) ?? 0, a: q(r.a), b: q(r.b) });
    }
    return tl.runs.map((r) => ({ r, a: [dx + (r.a[0] - s.x) * k, dy + (s.y - r.a[1]) * k] as P, b: [dx + (r.b[0] - s.x) * k, dy + (s.y - r.b[1]) * k] as P }));
  }).map((g) => {
    const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) || 1;
    return { ...g, L, u: [(g.b[0] - g.a[0]) / L, (g.b[1] - g.a[1]) / L] as P };
  });
  const side = houseSides(d), corners = findCorners(d), ends = runEnds(d, corners);
  const out = (g: (typeof geo)[number]): P => { const s = side(g.r) === "L" ? 1 : -1; return [-g.u[1] * s, g.u[0] * s]; };
  const at = (g: (typeof geo)[number], f: number, away: number): P => { const o = out(g); return [g.a[0] + (g.b[0] - g.a[0]) * f + o[0] * away, g.a[1] + (g.b[1] - g.a[1]) * f + o[1] * away]; };
  for (const g of geo) {
    p.line(g.a, g.b, C.planRunW);
    const n = Math.ceil(g.L / 2);
    for (let i = 0; i <= n; i++) boxes.push(box(at(g, i / (n || 1), 0), 1.5, 1.5));
    ([0, 1] as const).forEach((e) => {
      if (ends[g.r.id]?.[e]?.kind === "cap") p.line(at(g, e, -C.dsR), at(g, e, C.dsR), C.faceW);
    });
  }
  for (const s of spots) {
    p.line(s.a, s.b, C.planRunW);
    const c: P = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    p.dot(c, C.dotR);
    boxes.push(box(c, Math.abs(s.a[0] - s.b[0]) + 2 * C.dotR, Math.abs(s.a[1] - s.b[1]) + 2 * C.dotR));
  }
  // the marks first: a word never lies on one
  const marks = d.downspouts.flatMap((x) => {
    const g = geo.find((q) => q.r.id === x.runId);
    if (!g) return [];
    const f = Math.min(1, Math.max(0, x.atIn / (runLengthIn(g.r) || 1)));
    const c = at(g, f, 0), r = x.outletOnly ? C.dsR * 0.7 : C.dsR;
    if (x.shape === "round" || x.chain) p.circle(c, r, C.faceW);
    else p.square(c, r, C.faceW);
    boxes.push(box(c, 2 * r + 1, 2 * r + 1));
    return [{ g, f, c, name: x.outletOnly ? t("mod.gutters.outlet.no", { n: nos.outlet.get(x.id) ?? 0 }) : t("mod.gutters.ds", { n: nos.ds.get(x.id) ?? 0 }) }];
  });
  // the nearest free place round a point, with a thin leader when it had to go far
  const place = (c: P, first: P[], w: number, h: number, far: number): P => {
    const near = first.find((q) => free(box(q, w, h)));
    if (near) return near;
    for (let r = far; r < far * 7; r += 2) for (let deg = 0; deg < 360; deg += 15) {
      const q: P = [c[0] + r * Math.cos((deg * Math.PI) / 180), c[1] + r * Math.sin((deg * Math.PI) / 180)];
      if (!free(box(q, w, h))) continue;
      const l = Math.hypot(q[0] - c[0], q[1] - c[1]), cut = Math.min(l, Math.max(w, h) / 2);
      p.line(c, [q[0] - ((q[0] - c[0]) / l) * cut, q[1] - ((q[1] - c[1]) / l) * cut], C.thinW);
      return q;
    }
    return first[0]!;
  };
  // numbers: shortest gutters first — they have the least room
  for (const g of [...geo].sort((a, b) => a.L - b.L)) {
    const w = 2 * C.numR + 1, off = C.numR + 3;
    const c = place(at(g, 0.5, 0), [-1, 1].flatMap((s) => [0.5, 0.4, 0.6, 0.3, 0.7].map((f) => at(g, f, s * off))), w, w, off);
    boxes.push(box(c, w, w));
    p.circle(c, C.numR, C.thinW);
    p.text(c[0], c[1], String(nos.run.get(g.r.id)), C.minPt);
  }
  for (const s of spots) {
    const w = 2 * C.numR + 1, off = C.numR + 3;
    const c: P = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    const at = place(c, [[0, -off], [0, off], [-off, 0], [off, 0]].map(([x, y]): P => [c[0] + x!, c[1] + y!]), w, w, off);
    boxes.push(box(at, w, w));
    p.circle(at, C.numR, C.thinW);
    p.text(at[0], at[1], String(s.n), C.minPt);
  }
  for (const m of marks) {
    const w = textW(m.name, C.minPt) + 2, h = C.minPt * 1.15;
    const o = out(m.g), gap = C.dsR + 2;
    // clear of its gutter whatever way it goes: half the word across the line
    const away = gap + Math.abs(o[0]) * (w / 2) + Math.abs(o[1]) * (h / 2);
    const along = w / 2 + gap;
    const c = place(m.c, [-1, 1].flatMap((s) => [0, 1, -1].map((a): P => { const q = at(m.g, m.f, s * away); return [q[0] + m.g.u[0] * a * along, q[1] + m.g.u[1] * a * along]; })), w, h, away);
    boxes.push(box(c, w, h));
    p.text(c[0], c[1], m.name, C.minPt);
  }
  // the lengths: all of them or none
  const lens: { c: P; s: string }[] = [];
  const before = boxes.length;
  const all = geo.every((g) => {
    const s = fmtLen(runLengthIn(g.r), fmt), w = textW(s, C.minPt) + 2, h = C.minPt * 1.15, o = out(g);
    const away = C.planLenOff - C.dsR + Math.abs(o[0]) * (w / 2) + Math.abs(o[1]) * (h / 2);
    const c = [1, -1].flatMap((x) => [0.5, 0.35, 0.65, 0.22, 0.78].map((f) => at(g, f, x * away))).find((q) => free(box(q, w, h)));
    if (!c) return false;
    boxes.push(box(c, w, h));
    lens.push({ c, s });
    return true;
  });
  if (all) lens.forEach((l) => p.text(l.c[0], l.c[1], l.s, C.minPt));
  else boxes.length = before;
  // no empty paper over and under what is drawn
  const ys = p.items.flatMap((i) => (i.t === "l" ? [i.y1, i.y2] : i.t === "c" ? [i.cy - i.r, i.cy + i.r] : i.t === "r" ? [i.y, i.y + i.h] : i.t === "x" ? [i.y - i.fs, i.y + i.fs * 0.3] : []));
  const top = Math.min(...ys) - 2, bottom = Math.max(...ys) + 2;
  const up = (i: DocPrim): DocPrim => (i.t === "l" ? { ...i, y1: r2(i.y1 - top), y2: r2(i.y2 - top) } : i.t === "c" ? { ...i, cy: r2(i.cy - top) } : i.t === "r" || i.t === "x" ? { ...i, y: r2(i.y - top) } : i);
  return { w: C.sheetW, h: r2(bottom - top), items: p.items.map(up) };
}

const INK = print.doc.work.ink;
/** the sheet's own rules: sizes are tokens; black on white, nothing by colour */
export const cutCss = `<style>
.cut-l { font-size: ${C.minPt}pt; margin: 0 0 ${C.padV}pt; }
.attach table.cut { margin: 0; table-layout: fixed; }
.attach table.cut td { padding: 0; border: 0; }
.cut col.cut-g { width: ${C.cardGap}pt; }
.attach table.cut td.cut-c { border-top: ${C.thinW}pt solid ${INK}; padding: ${C.padV}pt 0; }
.cut-h, .cut-e { display: flex; justify-content: space-between; column-gap: ${C.padH}pt; line-height: 1.2; }
.cut-h { font-size: ${C.font}pt; align-items: baseline; } .cut-h b { font-size: ${C.title}pt; }
.cut-e { font-size: ${C.minPt}pt; } .cut-e span + span, .cut-h span { text-align: right; }
.cut svg { display: block; }
.cut-n { float: right; font-size: ${C.font}pt; font-weight: 400; line-height: ${C.title * 1.3}pt; }
.block.cut-b { margin-top: ${C.blockTop}pt; padding-top: ${C.blockPad}pt; }
.block.cut-b h2 { margin-bottom: ${C.padV}pt; }
@supports (-webkit-app-region: drag) { @media print { .room { height: ${C.footGap}pt; } } }
.attach table.cut-d { margin: 0; table-layout: fixed; }
.attach table.cut-d td { font-size: ${C.font}pt; line-height: 1.2; padding: ${C.padV / 2}pt ${C.cardGap}pt ${C.padV / 2}pt 0; }
.attach table.cut-d tr:last-child td { border-bottom: 0; }
.attach table.cut-d td div { font-size: ${C.minPt}pt; }
.attach table.cut-s td { padding-top: ${C.padV}pt; padding-bottom: ${C.padV}pt; }
.attach table.cut-d td div.cut-w { font-size: ${C.font}pt; font-weight: 600; }
.attach table.cut-t { table-layout: fixed; } .cut-t col { width: ${C.specSidePct}%; } .cut-t col:nth-child(2) { width: auto; }
.attach table.cut-d .grp { break-after: avoid; page-break-after: avoid; }
.attach table.cut-d .grp td { border-bottom: ${C.thinW}pt solid ${INK}; padding-top: ${C.padV}pt; }
.cut-q { float: right; padding-left: ${C.padH}pt; font-weight: 600; white-space: nowrap; }
</style>`;
