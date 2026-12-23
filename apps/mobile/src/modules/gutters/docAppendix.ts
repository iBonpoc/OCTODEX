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
import { computeGutterParts, type GutterRulesOverride, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, Job } from "@/data/types";
import { PAGE_LIMITS, type DocAttachPage } from "@/features/docPages";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import type { LenFormat } from "./canvas/format";
import { fromElements, type ElementRow } from "./canvas/model";
import { toMeasurement } from "./geometry";
import { jobMeasurements } from "./purchase";
import { readLenFormat, readRules, readUse, rulesOfVersion } from "./settings";
import { partGroups } from "./view/spec";
import { KEY } from "./data";
import { moduleActive } from "../registry";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** the id of a measurement's appendix page in the estimate's document (next to its drawing's page, `pageIdOf`) */
export const appendixIdOf = (measurementId: string) => `${KEY}:materials:${measurementId}`;

/** the page of what goes on the house, or none when there is nothing to say; no order-only part, no price */
export function appendixPage(id: string, t: Tr, parts: readonly PartQty[], fmt: LenFormat = "ftin"): DocAttachPage | undefined {
  // materials only: the work (install, haul) is the estimate's lines, never a part that goes on the house
  const groups = partGroups(t, parts.filter((p) => p.kind !== "labor" && p.section !== "labor"), fmt)
    .map((g) => ({ ...g, rows: g.rows.filter((r) => !r.buy) }))
    .filter((g) => g.rows.length);
  if (!groups.length) return undefined;
  return {
    id,
    title: t("mod.gutters.docAppx.title"),
    w: 1,
    h: 1,
    items: [],
    head: [t("mod.gutters.docAppx.item"), t("mod.gutters.docAppx.details"), t("mod.gutters.docAppx.qty")],
    rows: groups.flatMap((g) => [[g.title], ...g.rows.map((r) => [r.title, r.props.join(" · "), r.qty])]),
  };
}

/** the version of the parts rule that wrote this measurement's lines in the estimate — of the option the client signed first; none — older than the mark */
function linesVersion(est: Pick<Estimate, "doc" | "approval"> | undefined, measurementId: string): unknown {
  const options = [...(est?.doc?.options ?? [])].sort((a, b) => Number(b.id === est?.approval?.optionId) - Number(a.id === est?.approval?.optionId));
  for (const o of options) for (const l of o.lines) {
    const src = l.source as { module?: unknown; measurementId?: unknown; engineVersion?: unknown } | undefined;
    if (src?.module === KEY && src.measurementId === measurementId && src.engineVersion !== undefined) return src.engineVersion;
  }
  return undefined;
}

/**
 * #5149: the rules for what the CLIENT is given of a measurement (its drawing's PDF): counted as the estimate they signed — else the one they
 * were sent — says it; a finished estimate's papers never change by themselves. No such estimate (none, a draft, declined) — none: today's.
 */
export function clientRules(db: Pick<DB, "estimates" | "company">, measurementId: string): GutterRulesOverride | undefined {
  const mine = db.estimates.filter((e) => e.status !== "draft" && e.status !== "declined" && (e.doc?.options ?? []).some((o) => o.lines.some((l) => {
    const src = l.source as { module?: unknown; measurementId?: unknown } | undefined;
    return src?.module === KEY && src.measurementId === measurementId;
  })));
  const est = mine.find((e) => e.status === "approved" || e.status === "awaiting_countersign") ?? mine[mine.length - 1];
  return est ? rulesOfVersion(db.company?.modules?.[KEY]?.settings, linesVersion(est, measurementId)) : undefined;
}

/** the invoice's pages (`ModuleDef.docPages`): one appendix page for each measurement of the job's estimate, in the client's language */
export function gutterDocPages(x: { job: Job; lang: DocLang; invoiceKind?: string }, db: DB, data: unknown): DocAttachPage[] {
  if (!moduleActive(db.company, KEY)) return [];
  // a deposit invoice asks for money up front: the list of what goes on the house is for the progress and the final ones
  if (x.invoiceKind === "deposit") return [];
  const settings = db.company?.modules?.[KEY]?.settings;
  if (!readUse(settings).appendixInvoice) return [];
  const ids = jobMeasurements(db, x.job);
  if (!ids.length) return [];
  const all = (data as { elements?: unknown } | undefined)?.elements;
  const els = (Array.isArray(all) ? all : []) as ElementRow[];
  const method = readRules(settings).corner;
  // #5149: counted by the norms of the version that wrote the estimate's lines — the invoice's list stays what the client signed
  const est = db.estimates.find((e) => e.id === x.job.estimateId);
  const t = tFor(x.lang) as Tr;
  // the same length format as in the estimate's page (ViewScreen)
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  return ids.flatMap((id) => {
    const d = fromElements(els.filter((e) => e.measurementId === id));
    if (!d.runs.length) return [];
    const page = appendixPage(`${KEY}:materials:${id}`, t, computeGutterParts(toMeasurement(d, { method }), rulesOfVersion(settings, linesVersion(est, id))).parts, fmt);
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
  return [...ids].find((id) => !have.has(appendixIdOf(id)));
}
