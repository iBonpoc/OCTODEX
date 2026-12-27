/**
 * #4472 (#4461, founder 16.12: «после замера непонятно, как сделать смету»): the estimate of a drawing, made or brought up to it — one
 * way for every place that does it: the card's step and its «Готово» arrival (ViewScreen) and any way out of the canvas («‹», the
 * system or browser «назад», DrawScreen). Everything the estimate carries is built here in the CLIENT's language (rule 7): its lines'
 * names, its title and section, the drawing's sheet (#739) and the «Materials» appendix (#4338). The writing is `makeEstimate`.
 */
import { APP_NAME } from "@/config/product";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { drawingPrint as DP } from "@octo/design-tokens";
import type { DB } from "@/data/types";
import type { DictKey } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { companyForPortal } from "@/cloud/portal";
import { docDay } from "@/features/docPdf";
import type { ModuleEstimateStore } from "../../registry";
import type { ElementRow, MeasurementRow } from "../canvas/model";
import { drawnNow } from "../canvas/readDrawing";
import { appendixIdOf, appendixPage } from "../docAppendix";
import { gutterData } from "../data";
import { docWho } from "../docWho";
import { clientLangOf, makeEstimate, pageIdOf, type MakeInput, type MakeResult } from "../estimateLink";
import { toMeasurement } from "../geometry";
import { lineDescribe } from "../lineDescribe";
import { moduleNamed } from "../moduleNamed";
import { partName } from "../prices";
import { readLenFormat, readRules, readUse, toRulesOverride } from "../settings";
import { blueprint, sheetPage } from "./blueprint";

/** the store this needs: the module's estimate writes, the company's name, who presses */
export type EstimateStore = ModuleEstimateStore & { db: DB; companyName?: string | null; role: import("@/data/types").Role };

/** the drawing's parts as the engine counts them with the company's rules (the same the card shows) */
export function partsOfElements(db: Pick<DB, "company">, elements: readonly ElementRow[], m?: Pick<MeasurementRow, "underlay">): PartQty[] {
  const drawing = drawnNow(m, elements);
  if (!drawing.runs.length) return [];
  const settings = db.company?.modules?.gutters?.settings;
  return computeGutterParts(toMeasurement(drawing, { method: readRules(settings).corner }), toRulesOverride(settings)).parts;
}

/** where the job is, on the sheet's title block: the address (the object's, else the lead's), else the name, else «Черновик · без адреса» */
export function placeOf(db: DB, m: Pick<MeasurementRow, "leadId" | "propertyId">, tt: (k: DictKey) => string): string | undefined {
  const d = docWho(db, m, tt("mod.gutters.pdf.draft"));
  return d.address ?? d.who;
}

/** what the estimate says of the place: the drawing's sheet (#739, S6g #705 — with the address in its title block) and the title (#4495) */
export function headOfEstimate(store: Pick<EstimateStore, "db" | "companyName">, m: MeasurementRow, elements: readonly ElementRow[]) {
  const db = store.db;
  const settings = db.company?.modules?.gutters?.settings;
  const fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  const drawing = drawnNow(gutterData(db).measurements.find((x) => x.id === m.id) ?? m, elements); // the plan of now: the canvas's copy of the row does not carry it
  const tc = tFor(clientLangOf(db, m));
  const company = companyForPortal(db, store.companyName ?? APP_NAME);
  const today = docDay(new Date().toISOString(), company.timezone);
  const where = placeOf(db, m, tc);
  // the drawing as on paper (#739), in the client's language: the estimate's page on /p/ and in its PDF; one sheet for the phone (/p/) and
  // the paper: built for the narrow one (pageW), the PDF scales it up
  const page = drawing.runs.length
    ? sheetPage(pageIdOf(m.id), tc("mod.gutters.pdf.title"), blueprint(drawing, tc, { company: company.name, address: where, date: today, rough: m.accuracy !== "tape", fmt, rules: toRulesOverride(settings) }, DP.pageW))
    : undefined;
  // never named by its lines — «Gutters — address / name», else «Gutters» (founder 16.12: the title said «5″ K-Style Gutter · Aluminum · …»)
  const title = where ? tc("mod.gutters.est.title", { name: tc("mod.gutters.title"), place: where }) : tc("mod.gutters.title");
  return { page, title, today, tc, drawing, fmt };
}

/** make the estimate of this drawing, or bring its own up to it. `parts` — when the caller has counted them already (the card) */
export function estimateFromDrawing(store: EstimateStore, m: MeasurementRow, elements: readonly ElementRow[], parts?: readonly PartQty[], answer?: MakeInput["answer"], byItself?: true): MakeResult {
  const db = store.db;
  const settings = db.company?.modules?.gutters?.settings;
  const { page, title, today, tc, drawing, fmt } = headOfEstimate(store, m, elements);
  const ps = parts ?? partsOfElements(db, elements, gutterData(db).measurements.find((x) => x.id === m.id) ?? m);
  // #4338: the «Materials» appendix — what goes on the house, no prices; the company's setting «in the estimate» (on by default)
  const appendix = readUse(settings).appendixEstimate ? appendixPage(appendixIdOf(m.id), tc, ps, fmt, drawing.runs) ?? null : null;
  return makeEstimate(store, {
    m,
    elements,
    parts: ps,
    catalog: db.catalog,
    name: (p) => partName(tc, p, fmt),
    // #4495: what the «Materials» appendix added (the end caps' sides, the downspout's sticks) is the line's own description
    describe: lineDescribe(tc, fmt),
    autoNamed: moduleNamed,
    fallbackTitle: tc("mod.gutters.title"),
    title,
    // #3027 (spec 70 §4.3): the measurement's own section in the estimate, in the client's language — «Gutters · по замеру 11/26»
    section: tc("mod.gutters.est.section", { d: today }),
    who: { role: store.role, me: db.me },
    ...(page ? { page } : {}),
    appendix,
    ...(answer ? { answer } : {}),
    ...(byItself ? { byItself } : {}),
  });
}
