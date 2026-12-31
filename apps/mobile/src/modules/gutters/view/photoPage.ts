/**
 * #5555: the page of the client's estimate with the drawing over the photo of the house — the module's words for the core's page (features/photoPage.ts). The numbers are
 * `layoutFacts` (the estimate's lines alone), the picture — `photoLayout`, both widths of it. Nothing of the inside goes out: no ids of lines, gutters and downspouts, no
 * differences between the drawing and the lines. A name is the estimate line's own (already in the client's language), its first word the title, the rest — small, in brackets.
 */
import { PAGE_LIMITS } from "@/features/docPages";
import type { EstimateDoc } from "@/data/types";
import { FACT_SEP, photoRoom, type PhotoPage, type PhotoPart, type PhotoRow, type PhotoShape, type PhotoSheet, type PhotoSign } from "@/features/photoPage";
import type { DictKey } from "@/i18n";
import type { Drawing } from "../geometry";
import { partWord } from "../prices";
import { storyWord } from "../storyWord";
import { dsRange, layoutFacts, type Facts, type KindFact, type PartFacts } from "./layoutFacts";
import { PHOTO_SHEETS, photoLayout, STORY_LOOK, type PhotoFrame, type PhotoItem, type PhotoLayout, type Story, type Unplaced } from "./photoLayout";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;
/** the words of a storey: the fourth of a house with a fifth is «4th story and up» */
type StoryOf = (s: Story) => string;
type Opt = { opt?: true };
const opt = (x: Opt): Opt => (x.opt ? { opt: true } : {});
const signOf = (s: Story, x: Opt = {}): PhotoSign => ({ t: "line", ink: `story${s}`, look: STORY_LOOK[s], ...opt(x) });

/** a shape of the layout without the drawing's ids */
function shapeOf(i: PhotoItem): PhotoShape {
  switch (i.t) {
    case "gutter": return { t: "line", x1: i.x1, y1: i.y1, x2: i.x2, y2: i.y2, sw: i.sw, edge: i.edge, ink: i.ink, look: i.look, ...opt(i) };
    case "lead": return { t: "lead", x1: i.x1, y1: i.y1, x2: i.x2, y2: i.y2 };
    case "corner": return { t: "dot", x: i.x, y: i.y, r: i.r, ink: i.ink, ...opt(i) };
    case "downspout": return { t: "box", x: i.x, y: i.y, r: i.r, ink: i.ink, ...opt(i) };
    // (a number in place of a length is filled: «7» on white would be read as seven feet; the D of a hollow mark is on white — a letter is no length)
    case "label": return { t: "word", x: i.x, y: i.y, w: i.w, h: i.h, s: i.s, fs: i.fs, ink: i.ink, ...(i.what === "length" || (i.what === "ds" && i.opt) ? {} : { full: true as const }) };
  }
}

/** what had no place on the drawing: lengths by the numbers that stand there, and apart from them — what nothing on the drawing points to */
function unplacedParts(t: Tr, st: StoryOf, us: readonly Unplaced[]): PhotoPart[] {
  const row = (u: Unplaced): PhotoRow => (u.what === "ds" ? { sign: { t: "box", ink: "downspout", ...opt(u) }, title: u.no, sub: st(u.story) } : { sign: signOf(u.story, u), title: t("mod.gutters.photoPage.line", { n: u.no }), value: u.text });
  return ([["byNo", true], ["off", false]] as const).flatMap(([k, marked]) => {
    const rows = us.filter((u) => u.marked === marked).map(row);
    return rows.length ? [{ title: t(`mod.gutters.photoPage.${k}`), rows }] : [];
  });
}
const sheetOf = (t: Tr, st: StoryOf, l: PhotoLayout): PhotoSheet => {
  const parts = unplacedParts(t, st, l.unplaced);
  return { w: l.w, h: l.h, items: l.items.map(shapeOf), ...(parts.length ? { parts } : {}) };
};

/** the rows of the gutters, of the downspouts and corners, and of the rest */
function rowsOf(t: Tr, st: StoryOf, f: PartFacts, x: Opt): [PhotoRow[], PhotoRow[], PhotoRow[]] {
  const ft = (n: number) => `${n} ${t("mod.gutters.view.u.ft")}`;
  /** the value of a row: none, when not all of its lines are said */
  const val = (n: number | undefined) => (n === undefined ? {} : { value: ft(n) }), pcs = (n: number | undefined) => (n === undefined ? {} : { value: String(n) });
  const sub = (xs: (string | undefined)[]) => { const s = xs.filter(Boolean).join(FACT_SEP); return s ? { sub: s } : {}; };
  /** a line's name: its first word and the rest of it. One that was replaced or renamed is said whole */
  const named = (k: KindFact) => { const [head, ...rest] = k.name.replace(/\u00a0/g, " ").split(FACT_SEP); return Object.keys(k.attrs).length && rest.length ? { title: head!, note: rest.join(FACT_SEP) } : { title: k.name }; };
  /** the only kind is said under the title of the total's row; several — a row each */
  const total = (title: string, ks: readonly KindFact[]): { head: Pick<PhotoRow, "title" | "note">; rows: PhotoRow[] } => {
    const k = ks.length === 1 ? named(ks[0]!) : undefined, note = k?.note ?? k?.title;
    return k ? { head: { title, ...(note && note !== title ? { note } : {}) }, rows: [] } : { head: { title }, rows: ks.map((y) => ({ title: named(y).note ?? y.name, ...val(y.ft) })) };
  };
  const left: PhotoRow[] = [], right: PhotoRow[] = [], rest: PhotoRow[] = [], name = partWord(t, "gutter", "");
  if (f.gutter) {
    const g = total(name, f.gutter.kinds);
    left.push({ ...g.head, ...val(f.gutter.ft), b: true }, ...g.rows);
  } else if (f.floors.length) left.push({ title: name, b: true });
  for (const y of f.floors) left.push({ sign: signOf(y.story, x), title: st(y.story), ...val(y.ft) });
  if (f.downspouts) {
    const d = f.downspouts, g = total(t("mod.gutters.photoPage.ds"), d.kinds);
    // (many numbers with gaps between them: past what a document's text may hold — how many, not which)
    const floors = (nos: boolean) => d.floors.map((y) => `${st(y.story)}: ${nos && y.nos?.length ? dsRange(y.nos) : y.count}`), said = floors(true).join(FACT_SEP).length > PAGE_LIMITS.str / 2 ? floors(false) : floors(true);
    right.push({ sign: { t: "box", ink: "downspout", ...opt(x) }, ...g.head, ...(d.count !== undefined ? { ...pcs(d.count), ...(d.ft ? { more: ft(d.ft) } : {}) } : val(d.ft)), ...sub(said), b: true }, ...g.rows);
  }
  if (f.rainChain) right.push({ sign: { t: "box", ink: "downspout", ...opt(x) }, title: partWord(t, "rain_chain", ""), ...val(f.rainChain.ft), ...sub([f.rainChain.nos.length > 20 ? "" : dsRange(f.rainChain.nos)]), b: true });
  if (f.corners) {
    const c = f.corners;
    right.push({ sign: { t: "dot", ink: "corner", ...opt(x) }, title: t("mod.gutters.photoPage.corners"), ...pcs(c.count), ...sub([c.outside ? t("mod.gutters.photoPage.out", { n: c.outside }) : "", c.inside ? t("mod.gutters.photoPage.in", { n: c.inside }) : ""]), b: true });
  }
  if (f.removal) rest.push({ title: t("mod.gutters.pr.w.system_removal"), b: true });
  for (const g of f.guard) {
    const k = named(g), note = [k.note, ...(g.stories ?? []).map(st)].filter(Boolean).join(FACT_SEP);
    rest.push({ title: k.title, ...(note ? { note } : {}), ...val(g.ft), b: true });
  }
  if (f.splashGuard) rest.push({ title: partWord(t, "splash_guard", ""), ...pcs(f.splashGuard.count), b: true });
  return [left, right, rest];
}
function tables(t: Tr, st: StoryOf, f: Facts): PhotoPart[] {
  const [left, right, also] = rowsOf(t, st, f.in, {}), more = rowsOf(t, st, f.optional, { opt: true }).flat();
  return [
    ...(left.length ? [{ rows: left }] : []), ...(right.length ? [{ rows: right }] : []),
    ...(also.length ? [{ title: t("mod.gutters.photoPage.also"), rows: also, wide: true as const }] : []),
    // what the client may add himself: apart from all that is in the estimate, whatever it is
    ...(more.length ? [{ title: t("mod.gutters.photoPage.optional"), rows: more, wide: true as const }] : []),
  ];
}

/** the picture on paper is not lower than this, pt: the tables of a very long list go over to the next sheet rather than the house gets unreadable */
const LEAST_H = 216;

/**
 * The pages of an estimate: one, or — when its options have different work (good / better / best) — one for each. `t` — the client's language; `rough` — a length was read off
 * the photo; `source` — whose photo it is, as its owner asks to be named.
 */
export function photoPages(t: Tr, doc: Pick<EstimateDoc, "options">, measurementId: string, drawing: Drawing, frame: PhotoFrame, o: { where?: string; rough?: boolean; source?: string } = {}): PhotoPage[] {
  const facts = layoutFacts(doc, measurementId, drawing), st: StoryOf = (s) => (s === 4 && facts.up ? t("mod.gutters.photoPage.story4up") : storyWord(t, s));
  return (facts.same ? facts.options.slice(0, 1) : facts.options).map((f): PhotoPage => {
    const on = f.page, show = { runs: on.runs, ds: on.ds, optional: on.optional, corners: on.corners }, parts = tables(t, st, f);
    const some = (is: boolean) => [...on.runs].some((id) => on.optional.has(id) === is);
    const only = on.proven && some(false) ? { only: t(some(true) ? "mod.gutters.photoPage.onlyFilled" : "mod.gutters.photoPage.only") } : {};
    const notes = [...(o.rough ? [`${t("mod.gutters.pdf.byPhoto")}.`] : []), ...(o.source ? [o.source] : [])];
    // the paper: as wide as it goes while the title, the picture and the tables stay on one sheet — laid out for that width, so its words are not made smaller
    const at = (w: number) => sheetOf(t, st, photoLayout(drawing, frame, { ...PHOTO_SHEETS.paper, w }, { show }));
    let w = PHOTO_SHEETS.paper.w as number, paper: PhotoSheet | undefined;
    for (let i = 0; i < 4; i++) {
      const most = Math.min(PHOTO_SHEETS.paper.w, Math.floor((Math.max(LEAST_H, photoRoom({ parts: [...parts, ...(paper?.parts ?? [])], ...only, notes })) * frame.w) / frame.h));
      if (paper && most >= w) break;
      w = Math.min(w, most);
      paper = at(w);
    }
    return {
      title: t("mod.gutters.photoPage.title"),
      ...(facts.same ? {} : { option: { id: f.optionId, name: f.name } }),
      ...(on.proven ? {} : { unproven: true as const }),
      ...(o.where ? { where: o.where } : {}),
      phone: sheetOf(t, st, photoLayout(drawing, frame, PHOTO_SHEETS.phone, { show })),
      paper: paper!,
      parts, ...only, notes,
    };
  });
}
