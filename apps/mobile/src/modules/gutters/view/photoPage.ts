/**
 * #5555: the page of the client's estimate with the drawing over the photo of the house — the module's words for the core's page (features/photoPage.ts). The numbers are
 * `layoutFacts` (the estimate's lines alone), the picture — `photoLayout`, both widths of it. Nothing of the inside goes out: no ids of lines, gutters and downspouts, no
 * differences between the drawing and the lines. A name is the estimate line's own (already in the client's language), its first word the title, the rest — small, in brackets.
 */
import { restName } from "@/features/clientLayout";
import { PAGE_LIMITS } from "@/features/docPages";
import type { EstimateDoc } from "@/data/types";
import { FACT_SEP, photoRoom, type PhotoPage, type PhotoPart, type PhotoRow, type PhotoShape, type PhotoSheet, type PhotoSign } from "@/features/photoPage";
import type { DictKey } from "@/i18n";
import type { Drawing } from "../geometry";
import { partWord } from "../prices";
import { storyWord } from "../storyWord";
import { dsRange, layoutFacts, type Counted, type Facts, type KindFact, type OnPage, type PartFacts } from "./layoutFacts";
import { isBig, PHOTO_SHEETS, photoLayout, STORY_LOOK, type Show, type PhotoSheet as LayoutSheet, type PhotoFrame, type PhotoItem, type PhotoLayout, type Story, type Unplaced } from "./photoLayout";
import { remembered } from "./remembered";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;
/** the words of a storey: the fourth of a house with a fifth is «4th story and up» */
type StoryOf = (s: Story) => string;
type Opt = { opt?: true };
const opt = (x: Opt): Opt => (x.opt ? { opt: true } : {});
const signOf = (s: Story, x: Opt = {}): PhotoSign => ({ t: "line", ink: `story${s}`, look: STORY_LOOK[s], ...opt(x) });

/** where everything stands, by the drawing and what of it is shown: a price or a name changed in the estimate lays nothing out anew */
const layouts = remembered<PhotoLayout>(32);
const layoutOf = (drawing: Drawing, frame: PhotoFrame, sheet: LayoutSheet, show: Show): PhotoLayout =>
  layouts(JSON.stringify([drawing, frame, sheet, [...show.runs], [...show.ds], [...show.corners], [...show.optional], [...(show.feet ?? [])]]), () => photoLayout(drawing, frame, sheet, { show }));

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
function rowsOf(t: Tr, st: StoryOf, f: PartFacts, on: OnPage, x: Opt): [PhotoRow[], PhotoRow[], PhotoRow[]] {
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
  // a sign only for what stands on the drawing: a line that does not say which of them are his has no marks there
  const mine = (ids: ReadonlySet<string>) => [...ids].filter((id) => on.optional.has(id) === !!x.opt).length, chains = f.rainChain?.nos.length ?? 0;
  const sign = (t0: "box" | "dot", is: boolean) => (is ? { sign: { t: t0, ink: t0 === "box" ? "downspout" : "corner", ...opt(x) } satisfies PhotoSign } : {});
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
    right.push({ ...sign("box", mine(on.ds) > chains), ...g.head, ...(d.count !== undefined ? { ...pcs(d.count), ...(d.ft ? { more: ft(d.ft) } : {}) } : val(d.ft)), ...sub(said), b: true }, ...g.rows);
  }
  if (f.rainChain) right.push({ ...sign("box", chains > 0), title: partWord(t, "rain_chain", ""), ...val(f.rainChain.ft), ...sub([chains > 20 || !chains ? "" : dsRange(f.rainChain.nos)]), b: true });
  if (f.corners) {
    const c = f.corners;
    right.push({ ...sign("dot", mine(on.corners) > 0), title: t("mod.gutters.photoPage.corners"), ...pcs(c.count), ...sub([c.outside ? t("mod.gutters.photoPage.out", { n: c.outside }) : "", c.inside ? t("mod.gutters.photoPage.in", { n: c.inside }) : ""]), b: true });
  }
  if (f.removal) rest.push({ title: t("mod.gutters.pr.w.system_removal"), b: true });
  for (const g of f.guard) {
    const k = named(g), note = [k.note, ...(g.stories ?? []).map(st)].filter(Boolean).join(FACT_SEP);
    rest.push({ title: k.title, ...(note ? { note } : {}), ...val(g.ft), b: true });
  }
  if (f.splashGuard) rest.push({ title: partWord(t, "splash_guard", ""), ...pcs(f.splashGuard.count), b: true });
  // #5571: what the client does not read by name — the word, once; the drawing stays as it is
  for (const g of f.rest ?? []) rest.push({ title: restName(g, t), b: true });
  return [left, right, rest];
}
function tables(t: Tr, st: StoryOf, f: Facts, on: OnPage): PhotoPart[] {
  const [left, right, also] = rowsOf(t, st, f.in, on, {}), more = rowsOf(t, st, f.optional, on, { opt: true }).flat();
  return [
    ...(left.length ? [{ rows: left }] : []), ...(right.length ? [{ rows: right }] : []),
    ...(also.length ? [{ title: t("mod.gutters.photoPage.also"), rows: also, wide: true as const }] : []),
    // what the client may add himself: apart from all that is in the estimate, whatever it is
    ...(more.length ? [{ title: t("mod.gutters.photoPage.optional"), rows: more, wide: true as const }] : []),
  ];
}

/** the picture on paper is not lower than this, pt: the tables of a very long list go over to the next sheet rather than the house gets unreadable */
const LEAST_H = 216;
/** …nor narrower: with less, most of the lengths have no place on it, and the tables with them take more than it gave */
const LEAST_W = 150;
/** the widths tried, shares of the widest one */
const WIDTHS = [1, 0.92, 0.85, 0.78, 0.7, 0.62] as const;
/** the same words in one line: «7: 4′ · 8: 6′» — for a sheet with no room for a row each. Too long for one text — as they were */
function inLine(t: Tr, st: StoryOf, us: readonly Unplaced[]): PhotoPart[] {
  const one = ([["byNo", true], ["off", false]] as const).flatMap(([k, marked]): PhotoPart[] => {
    const own = us.filter((u) => u.marked === marked);
    return own.length ? [{ rows: [{ title: t(`mod.gutters.photoPage.${k}`), sub: own.map((u) => (u.what === "ds" ? `${u.no} (${st(u.story)})` : `${u.no}: ${u.text}`)).join(FACT_SEP) }] }] : [];
  });
  return one.some((p) => p.rows[0]!.sub!.length > PAGE_LIMITS.str) ? unplacedParts(t, st, us) : one;
}
/** the paper: as wide as it goes while the title, the picture and the tables stay on one sheet — laid out for that width, so its words are not made smaller */
function onePaper(parts: PhotoPart[], said: { only?: string; notes: string[] }, frame: PhotoFrame, layout: (w: number) => PhotoLayout, t: Tr, st: StoryOf, /** the phone's sheet of a big house (`isBig`): each layout takes a while, so the widths that will not do by what had no place there are not tried */ like?: PhotoLayout): PhotoSheet {
  const k = frame.w / frame.h, room = (more: readonly PhotoPart[]) => photoRoom({ parts: [...parts, ...more], ...said });
  const most = Math.min(PHOTO_SHEETS.paper.w, Math.max(LEAST_W, Math.floor(Math.max(LEAST_H, room([])) * k)));
  let best: PhotoSheet | undefined, over = Infinity;
  const widths = [...new Set(WIDTHS.map((x) => Math.max(Math.min(LEAST_W, most), Math.floor(most * x))))];
  let guess = like?.unplaced;
  for (const [i, w] of widths.entries()) {
    if (guess && i < widths.length - 1 && w / k > room(guess.length ? inLine(t, st, guess) : [])) continue;
    const l = layout(w);
    if (guess) guess = l.unplaced;
    for (const more of l.unplaced.length ? [unplacedParts(t, st, l.unplaced), inLine(t, st, l.unplaced)] : [[]]) {
      const n = l.h - room(more);
      if (n < over) [best, over] = [{ ...sheetOf(t, st, l), ...(more.length ? { parts: more } : {}) }, n];
      if (n <= 0) return best!;
    }
  }
  return best!;
}

/**
 * The pages of an estimate: one, or — when its options have different work (good / better / best) — one for each. An option with nothing of the drawing, or whose lines do not say
 * which of its gutters are in it, has none: why — `noPage` of `layoutDiffs`, for whoever sends the estimate. `t` — the client's language; `rough` — a length was read off
 * the photo; `source` — whose photo it is, as its owner asks to be named; `counted` — how the lines were.
 */
export function photoPages(t: Tr, doc: Pick<EstimateDoc, "options">, measurementId: string, drawing: Drawing, frame: PhotoFrame, o: { where?: string; rough?: boolean; source?: string; counted?: Counted } = {}): PhotoPage[] {
  const facts = layoutFacts(doc, measurementId, drawing, o.counted), st: StoryOf = (s) => (s === 4 && facts.up ? t("mod.gutters.photoPage.story4up") : storyWord(t, s));
  return (facts.same ? facts.options.slice(0, 1) : facts.options).flatMap((f): PhotoPage[] => {
    const on = f.page;
    if (!on) return [];
    const show = { runs: on.runs, ds: on.ds, optional: on.optional, corners: on.corners, feet: on.feet }, parts = tables(t, st, f, on);
    const some = (is: boolean) => [...on.runs].some((id) => on.optional.has(id) === is);
    const only = on.proven && some(false) ? { only: t(some(true) ? "mod.gutters.photoPage.onlyFilled" : "mod.gutters.photoPage.only") } : {};
    const notes = [...(o.rough ? [`${t("mod.gutters.pdf.byPhoto")}.`] : []), ...(o.source ? [o.source] : [])];
    const phone = layoutOf(drawing, frame, PHOTO_SHEETS.phone, show);
    const paper = onePaper(parts, { ...only, notes }, frame, (w) => layoutOf(drawing, frame, { ...PHOTO_SHEETS.paper, w }, show), t, st, isBig(on.runs.size) ? phone : undefined);
    return [{
      title: t("mod.gutters.photoPage.title"),
      ...(facts.same ? {} : { option: { id: f.optionId, name: f.name } }),
      ...(on.proven ? {} : { unproven: true as const }),
      ...(o.where ? { where: o.where } : {}),
      phone: sheetOf(t, st, phone),
      paper,
      parts, ...only, notes,
    }];
  });
}
