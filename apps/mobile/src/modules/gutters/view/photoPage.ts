/**
 * #5555: the page of the client's estimate with the drawing over the photo of the house — the module's words for the core's page (features/photoPage.ts). The numbers are
 * `layoutFacts` (the estimate's lines alone), the picture — `photoLayout`, both widths of it. Nothing of the inside goes out: no ids of lines, gutters and downspouts, no
 * differences between the drawing and the lines. A name is the estimate line's own (already in the client's language), its first word the title, the rest — small, in brackets.
 */
import { PAGE_LIMITS } from "@/features/docPages";
import type { PhotoPage, PhotoPart, PhotoRow, PhotoShape, PhotoSheet, PhotoSign } from "@/features/photoPage";
import type { DictKey } from "@/i18n";
import { partWord } from "../prices";
import { storyWord } from "../storyWord";
import { dsRange, type Choice, type CountFact, type Facts, type KindFact, type LayoutFacts } from "./layoutFacts";
import { STORY_LOOK, type PhotoItem, type PhotoLayout, type Story, type Unplaced } from "./photoLayout";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;
const DOT = " · ";
/** between facts of one line: a new line never starts with the dot */
const SEP = "\u00a0· ";
/** a fact that is not broken: «3rd story: D8–D9» goes to the next line whole */
const whole = (s: string) => s.replace(/ /g, "\u00a0").replace(/–/g, "\u2060–\u2060");
const signOf = (s: Story): PhotoSign => ({ t: "line", ink: `story${s}`, look: STORY_LOOK[s] });

/** a shape of the layout without the drawing's ids */
function shapeOf(i: PhotoItem): PhotoShape {
  switch (i.t) {
    case "gutter": return { t: "line", x1: i.x1, y1: i.y1, x2: i.x2, y2: i.y2, sw: i.sw, edge: i.edge, ink: i.ink, look: i.look };
    case "lead": return { t: "lead", x1: i.x1, y1: i.y1, x2: i.x2, y2: i.y2 };
    case "corner": return { t: "dot", x: i.x, y: i.y, r: i.r, ink: i.ink };
    case "downspout": return { t: "box", x: i.x, y: i.y, r: i.r, ink: i.ink };
    // (a number in place of a length is filled: «7» on white would be read as seven feet)
    case "label": return { t: "word", x: i.x, y: i.y, w: i.w, h: i.h, s: i.s, fs: i.fs, ink: i.ink, ...(i.what === "length" ? {} : { full: true as const }) };
  }
}

/** what had no place on the drawing: lengths by the numbers that stand there, and apart from them — what nothing on the drawing points to */
function unplacedParts(t: Tr, us: readonly Unplaced[]): PhotoPart[] {
  const row = (u: Unplaced): PhotoRow => (u.what === "ds" ? { sign: { t: "box", ink: "downspout" }, title: u.no, sub: storyWord(t, u.story) } : { sign: signOf(u.story), title: t("mod.gutters.photoPage.line", { n: u.no }), value: u.text });
  return ([["byNo", true], ["off", false]] as const).flatMap(([k, marked]) => {
    const rows = us.filter((u) => u.marked === marked).map(row);
    return rows.length ? [{ title: t(`mod.gutters.photoPage.${k}`), rows }] : [];
  });
}
const sheetOf = (t: Tr, l: PhotoLayout): PhotoSheet => {
  const parts = unplacedParts(t, l.unplaced);
  return { w: l.w, h: l.h, items: l.items.map(shapeOf), ...(parts.length ? { parts } : {}) };
};

function tables(t: Tr, f: Facts): PhotoPart[] {
  const ft = (n: number) => `${n} ${t("mod.gutters.view.u.ft")}`;
  /** the value of a row: none, when not all of its lines are said */
  const val = (n: number | undefined) => (n === undefined ? {} : { value: ft(n) });
  // (whether the client has ticked it is not said: he ticks after the page is made, the estimate's own line shows it)
  const choice = (c: Choice) => (c.optional ? { sub: t("mod.gutters.photoPage.optionalRow") } : {});
  /** «3 more — optional»: said beside what is in the estimate, never added to it */
  const more = (c: Partial<CountFact>): string[] => (c.optional ? [t("mod.gutters.photoPage.optional", { q: c.optional })] : []);
  /** a line's name: its first word and the rest of it. One that was replaced or renamed is said whole */
  const named = (k: KindFact) => { const [head, ...rest] = k.name.replace(/\u00a0/g, " ").split(DOT); return Object.keys(k.attrs).length && rest.length ? { title: head!, note: rest.join(DOT) } : { title: k.name }; };
  /** the only kind goes in brackets of the total's row; several — a row each */
  const total = (title: string, kinds: readonly KindFact[]): { head: Pick<PhotoRow, "title" | "note">; rows: PhotoRow[] } => {
    const k = kinds.length === 1 && !kinds[0]!.optional ? named(kinds[0]!) : undefined;
    return k ? { head: { title, note: k.note ?? k.title }, rows: [] } : { head: { title }, rows: kinds.map((x) => ({ title: named(x).note ?? x.name, ...val(x.ft), ...choice(x) })) };
  };

  const left: PhotoRow[] = [], right: PhotoRow[] = [], also: PhotoRow[] = [];
  if (f.gutter) {
    const g = total(partWord(t, "gutter", ""), f.gutter.kinds);
    left.push({ ...g.head, ...val(f.gutter.ft), b: true }, ...g.rows);
  }
  for (const x of f.floors) left.push({ sign: signOf(x.story), title: storyWord(t, x.story), ...val(x.ft) });
  if (f.downspouts) {
    const d = f.downspouts, g = total(t("mod.gutters.photoPage.ds"), d.kinds), n = d.count;
    // (many numbers with gaps between them: past what a document's text may hold — how many, not which)
    const floorsBy = (nos: boolean) => d.floors.filter((x) => x.count + (x.optional ?? 0) > 0).map((x) => whole(`${storyWord(t, x.story)}: ${nos && x.nos?.length ? dsRange(x.nos) : x.count + (x.optional ?? 0)}`)).join(SEP);
    const floors = floorsBy(true).length > PAGE_LIMITS.str / 2 ? floorsBy(false) : floorsBy(true);
    const sub = [floors, ...more(d)].filter(Boolean).join(SEP);
    right.push({ sign: { t: "box", ink: "downspout" }, ...g.head, ...(n !== undefined ? { value: String(n), ...(d.ft ? { more: ft(d.ft) } : {}) } : d.ft ? val(d.ft) : {}), ...(sub ? { sub } : {}), b: true }, ...g.rows);
  }
  if (f.rainChain) right.push({ sign: { t: "box", ink: "downspout" }, title: partWord(t, "rain_chain", ""), ...val(f.rainChain.ft), sub: [f.rainChain.nos.length > 20 ? "" : dsRange(f.rainChain.nos), choice(f.rainChain).sub].filter(Boolean).join(SEP), b: true });
  if (f.corners) {
    const c = f.corners, kinds = [c.outside ? t("mod.gutters.photoPage.out", { n: c.outside }) : "", c.inside ? t("mod.gutters.photoPage.in", { n: c.inside }) : ""], sub = [...kinds, ...more(c)].filter(Boolean).join(SEP);
    right.push({ sign: { t: "dot", ink: "corner" }, title: t("mod.gutters.photoPage.corners"), ...(c.count === undefined ? {} : { value: String(c.count) }), ...(sub ? { sub } : {}), b: true });
  }
  if (f.removal) also.push({ title: t("mod.gutters.pr.w.system_removal"), ...choice(f.removal), b: true });
  for (const g of f.guard) {
    const n = named(g), note = [n.note, ...(g.stories ?? []).map((s) => storyWord(t, s))].filter(Boolean).join(SEP);
    also.push({ title: n.title, ...(note ? { note } : {}), ...val(g.ft), ...choice(g), b: true });
  }
  if (f.splashGuard) { const sub = more(f.splashGuard).join(SEP); also.push({ title: partWord(t, "splash_guard", ""), ...(f.splashGuard.count === undefined ? {} : { value: String(f.splashGuard.count) }), ...(sub ? { sub } : {}), b: true }); }
  return [...(left.length ? [{ rows: left }] : []), ...(right.length ? [{ rows: right }] : []), ...(also.length ? [{ title: t("mod.gutters.photoPage.also"), rows: also, wide: true as const }] : [])];
}

/** the page. `t` — the client's language; `rough` — a length was read off the photo; `source` — whose photo it is, as its owner asks to be named */
export function photoPage(t: Tr, facts: LayoutFacts, layout: { phone: PhotoLayout; paper: PhotoLayout }, o: { where?: string; rough?: boolean; source?: string } = {}): PhotoPage {
  const all = facts.same ? facts.options.slice(0, 1) : facts.options;
  return {
    title: t("mod.gutters.photoPage.title"),
    ...(o.where ? { where: o.where } : {}),
    phone: sheetOf(t, layout.phone),
    paper: sheetOf(t, layout.paper),
    // options that differ (good / better): the name of each over its own tables
    parts: all.flatMap((f): PhotoPart[] => [...(all.length > 1 ? [{ rows: [{ title: f.name, b: true as const }], wide: true as const }] : []), ...tables(t, f)]),
    notes: [t("mod.gutters.photoPage.only"), ...(o.rough ? [`${t("mod.gutters.pdf.byPhoto")}.`] : []), ...(o.source ? [o.source] : [])],
  };
}
