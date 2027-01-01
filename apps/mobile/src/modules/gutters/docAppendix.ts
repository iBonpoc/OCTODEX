/**
 * The «Materials» appendix of the client's estimate and invoice (#4338, founder 13.12: «полный список материалов должен быть в смете, в
 * эстимейте, в инвойсе»; #4319 PR-7). What goes on the house — the gutters, the downspouts, the fasteners — as words and quantities: no
 * prices, no cost, and not the parts bought only for the supplier's order (the coil, rivets, screws, paint: `buy`). The rows are the
 * measurement's own list (`partGroups`, view/spec.ts); this file only turns them into the core's attached page (features/docPages): a
 * table of words, the group's name on a row of its own. The core knows nothing of what is in it.
 *
 * Two ways in (the page /p/ has no phone data, an invoice has): the ESTIMATE's page is written into its document when the estimate is
 * made or updated (`makeEstimate`, the setting «in the estimate»); the INVOICE's pages are asked by the core when it prints
 * (`ModuleDef.docPages`, the setting «in the invoice»). Both are on by default.
 */
import { computeGutterParts, isBundled, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, Job } from "@/data/types";
import { restName } from "@/features/clientLayout";
import { PAGE_LIMITS, type DocAttachPage } from "@/features/docPages";
import type { DictKey } from "@/i18n";
import { DOC_LANGS, tFor, type DocLang } from "@/i18n/translate";
import type { LenFormat } from "./canvas/format";
import { drawingOf, rowsIn } from "./canvas/readDrawing";
import { countable } from "./canvas/undecided";
import { wordsOf } from "./autoNames";
import { toMeasurement, type DrawnRun } from "./geometry";
import { partViewBefore, partViewBoxEra } from "./prices/legacyNames";
import { aboutOf } from "./photoParts";
import { linesVersion } from "./estimateVersion";
import { countsIn, sourceOf } from "./deletedLines";
import { bandKeyOf, matchAttrs, matchKey } from "./prices";
import { jobMeasurements, signedOption } from "./purchase";
import { readLenFormat, readRules, readUse, rulesOfVersion } from "./settings";
import { partGroups, stickKey } from "./view/spec";
import { KEY } from "./data";
import { moduleActive } from "../registry";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** the id of a measurement's appendix page in the estimate's document (next to its drawing's page, `pageIdOf`) */
export const appendixIdOf = (measurementId: string) => `${KEY}:materials:${measurementId}`;

/** what part a line's key names; a work — none */
const partOfKey = (key: string): string | undefined => key.split("|").find((x) => x.startsWith("part="))?.slice(5);
/** the materials of this measurement kept from the client with a price (#5571), by their lines' keys. One hidden at $0 stays on the list: it is the full list of
 *  what goes on the house (#4338), and «one price for the job» hides every material at $0 */
export const keptKeys = (lines: readonly CustomLine[], measurementId: string): string[] =>
  [...new Set(lines.filter((l) => isBundled(l) && countsIn(l, measurementId)).map((l) => sourceOf(l)?.key).filter((k): k is string => typeof k === "string" && !!partOfKey(k)))].sort();
/**
 * #5571: the part is of a line hidden with its price — its name is not on the list either. Hidden in one option is hidden: the list is one for all of them. A line whose
 * very part the drawing has no more (another size since, a colour chosen) keeps back every part of its kind that no other line is of: a name too few, never one too many.
 */
function keptPart(parts: readonly PartQty[], lines: readonly CustomLine[], measurementId: string): ((p: PartQty) => boolean) | undefined {
  const keys = new Set(keptKeys(lines, measurementId));
  if (!keys.size) return undefined;
  const has = (p: PartQty) => { const k = matchKey(p), band = bandKeyOf(k); return keys.has(k) || (!!band && keys.has(band)); };
  const there = new Set(parts.flatMap((p) => { const k = matchKey(p); return [k, bandKeyOf(k) ?? k]; }));
  const kinds = new Set([...keys].filter((k) => !there.has(k)).map(partOfKey));
  const read = new Set(lines.filter((l) => !isBundled(l) && countsIn(l, measurementId)).map((l) => sourceOf(l)?.key));
  const pipes = new Set(parts.filter((p) => has(p) && p.section === "downspouts" && !p.attrs.part).map((p) => stickKey(p.attrs)));
  return (p) => has(p) || (kinds.has(matchAttrs(p).part) && !read.has(matchKey(p))) || (!!p.attrs.stickIn && pipes.has(stickKey(p.attrs)));
}

/** the page of what goes on the house, or none when there is nothing to say; no order-only part, no price. What is kept from the client (`kept`) is one «Other materials»
 *  with no number (#5571); nothing else is on the list — no page */
export function appendixPage(id: string, t: Tr, parts: readonly PartQty[], fmt: LenFormat = "ftin", /** the gutters drawn: read off a photo — «≈» at their feet and one line (#3557) */ runs: readonly DrawnRun[] = [], view?: Parameters<typeof partGroups>[4], kept?: (p: PartQty) => boolean): DocAttachPage | undefined {
  // materials only: the work (install, haul) is the estimate's lines, never a part that goes on the house
  const said = (ps: readonly PartQty[]) => partGroups(t, ps, fmt, aboutOf(runs), view)
    .map((g) => ({ ...g, rows: g.rows.filter((r) => !r.buy) }))
    .filter((g) => g.rows.length);
  const goods = parts.filter((p) => p.kind !== "labor" && p.section !== "labor");
  const groups = said(kept ? goods.filter((p) => !kept(p)) : goods);
  const rest = kept && said(goods.filter(kept)).length ? [[restName("material", t), "", ""]] : [];
  if (!groups.length) return undefined;
  return {
    id,
    title: t("mod.gutters.docAppx.title"),
    ...(runs.some((r) => r.byPhoto) ? { note: t("mod.gutters.pdf.byPhoto") } : {}),
    w: 1,
    h: 1,
    items: [],
    head: [t("mod.gutters.docAppx.item"), t("mod.gutters.docAppx.details"), t("mod.gutters.docAppx.qty")],
    rows: [...groups.flatMap((g) => [[g.title], ...g.rows.map((r) => [r.title, r.props.join(" · "), r.qty])]), ...rest],
  };
}
/** …of a measurement, by the lines of the estimate */
export const appendixOfLines = (id: string, t: Tr, parts: readonly PartQty[], lines: readonly CustomLine[], ...[fmt, runs, view]: [LenFormat?, (readonly DrawnRun[])?, Parameters<typeof partGroups>[4]?]): DocAttachPage | undefined =>
  appendixPage(appendixIdOf(id), t, parts, fmt, runs, view, keptPart(parts, lines, id));
/** the list already says «Other materials» */
export const saysRest = (page: Pick<DocAttachPage, "rows">): boolean => (page.rows ?? []).some((r) => r.length === 3 && !r[1] && !r[2] && DOC_LANGS.some((l) => r[0] === restName("material", tFor(l))));

/** the invoice's pages (`ModuleDef.docPages`): one appendix page for each measurement of the job's estimate, in the client's language */
export function gutterDocPages(x: { job: Job; lang: DocLang; invoiceKind?: string }, db: DB, data: unknown): DocAttachPage[] {
  if (!moduleActive(db.company, KEY)) return [];
  // a deposit invoice asks for money up front: the list of what goes on the house is for the progress and the final ones
  if (x.invoiceKind === "deposit") return [];
  const settings = db.company?.modules?.[KEY]?.settings;
  if (!readUse(settings).appendixInvoice) return [];
  const ids = jobMeasurements(db, x.job);
  if (!ids.length) return [];
  const g = rowsIn(data);
  const method = readRules(settings).corner;
  // #5149: counted by the norms of the version that wrote the estimate's lines — the invoice's list stays what the client signed
  const est = db.estimates.find((e) => e.id === x.job.estimateId);
  const t = tFor(x.lang) as Tr;
  // the same length format as in the estimate's page (ViewScreen)
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  return ids.flatMap((id) => {
    const d = drawingOf(g, id);
    if (!d.runs.length) return [];
    // #5457, #5538: what was signed before a renaming is listed in the words it was signed with
    const words = wordsOf((est?.doc?.options ?? []).flatMap((o) => o.lines).filter((l) => (l.source as { measurementId?: unknown } | undefined)?.measurementId === id));
    const page = appendixOfLines(id, t, countable(computeGutterParts(toMeasurement(d, { method }), rulesOfVersion(settings, linesVersion(est, id))).parts), signedOption(est)?.lines ?? [], fmt, d.runs,
      words === "now" ? undefined : words === "box" ? partViewBoxEra(x.lang) : partViewBefore(x.lang));
    return page ? [page] : [];
  });
}

/**
 * #4338: the estimate's document holds 4 pages at most (the server's rule): the drawings and the appendixes together. A measurement whose
 * appendix did not fit is never dropped in silence — the estimate says so (`ModuleDef.estimateNotes`, rule 33): the first such measurement,
 * or none. Only while the setting «in the estimate» is on.
 */
export function appendixDropped(e: Pick<Estimate, "doc">, db: Pick<DB, "company">): string | undefined {
  if (!readUse(db.company?.modules?.[KEY]?.settings).appendixEstimate) return undefined;
  const pages = Array.isArray(e.doc?.pages) ? e.doc!.pages! : [];
  if (pages.length < PAGE_LIMITS.pages) return undefined;
  const have = new Set(pages.map((pg) => pg?.id));
  const ids = new Set<string>();
  for (const o of e.doc?.options ?? []) for (const l of o.lines) {
    const src = (l as { source?: { module?: unknown; measurementId?: unknown } }).source;
    if (src?.module === KEY && typeof src.measurementId === "string") ids.add(src.measurementId);
  }
  // (#5571: all its materials are kept from the client — there is no list of them, and nothing did not fit)
  const all = (e.doc?.options ?? []).flatMap((o) => o.lines);
  const silent = (id: string) => keptKeys(all, id).length > 0 && !all.some((l) => countsIn(l, id) && !isBundled(l) && partOfKey(String(sourceOf(l)?.key)));
  return [...ids].find((id) => !have.has(appendixIdOf(id)) && !silent(id));
}
