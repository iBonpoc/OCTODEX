/**
 * #5522: the signed house of the change tests — nine gutters with a plain downspout each, the demo prices of the stage 0 table — and a change of it counted
 * and agreed. The test file mocks the platform and the cloud client itself.
 */
import { expect } from "vitest";
import { computeCustomOption, computeGutterParts, GUTTER_PARTS_VERSION, type CustomLine, type CustomSettings } from "@octo/estimating-engine";
import { changeOrderCount, changeOrderLinesOk, changeOrderTax } from "../../src/data/changeOrders";
import { makeSeed } from "../../src/data/seed";
import type { CatalogItem, ChangeOrder, DB, Estimate, Job } from "../../src/data/types";
import { withAddons } from "../../src/features/estimateDoc";
import { tFor } from "../../src/i18n/translate";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, toElements } from "../../src/modules/gutters/canvas/model";
import { linesFromParts, type LineSource } from "../../src/modules/gutters/estimate";
import { toMeasurement, type Drawing, type DrawnDownspout } from "../../src/modules/gutters/geometry";
import { matchKey, missingItems, partName } from "../../src/modules/gutters/prices";
import { rulesOfVersion } from "../../src/modules/gutters/settings";
import { gutterSignedChange, type DrawingEdit } from "../../src/modules/gutters/signedChange";

export type Ds = Partial<DrawnDownspout>;
const V = GUTTER_PARTS_VERSION, en = tFor("en");
export const drain: Ds = { bottom: { kind: "drain" } };
/** nine gutters of 40 ft with a downspout each: «d0» … «d8»; `more` — by index */
export const house = (n = 9, more: Record<number, Ds> = {}): Drawing => ({
  runs: Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, a: [0, i * 600], b: [480, i * 600], attrs: { ...DEFAULT_RUN_ATTRS, story: 1 } })),
  downspouts: Array.from({ length: n }, (_, i) => ({ ...DEFAULT_DS_ATTRS, dsStyle: "corrugated", ...more[i], id: `d${i}`, runId: `r${i % 9}`, atIn: i < 9 ? 60 : 300 })),
}) as Drawing;
export const less = (d: Drawing, ...ids: string[]): Drawing => ({ ...d, downspouts: d.downspouts.filter((x) => !ids.includes(x.id)) });
export const NINE = house();

export const partsOf = (d: Drawing, settings: object = {}, v: string | number = V) => computeGutterParts(toMeasurement(d), rulesOfVersion(settings, v)).parts;
export const PRICE: [RegExp, number][] = [[/part=gutter\|/, 300], [/part=downspout\|/, 700], [/part=elbow\|/, 900], [/part=(end_)?outlet\|/, 800], [/part=(ds_)?strap/, 350], [/work=downspout/, 3600], [/part=(offset|drain)/, 1100]];
export const priceOf = (key: string) => PRICE.find(([re]) => re.test(`${key}|`))?.[1] ?? 0;
export const catalogOf = (...ds: Drawing[]): CatalogItem[] => {
  const ps = ds.flatMap((d) => partsOf(d)).filter((p) => p.use !== "purchase"), keys = [...new Map(ps.map((p) => [matchKey(p), p])).entries()];
  return missingItems("co", keys.map(([key, part]) => ({ key, part })), [], (p) => partName(en, p, "ftin"));
};
/** the price of a line by its key: the items are the module's own, the prices the table's */
export const CATALOG = catalogOf(NINE, house(9, { 3: drain, 4: { size: "3x4" } }));
let n = 0; // the lines' ids
export const make = (d: Drawing, o: { m?: string; v?: string; settings?: object; catalog?: CatalogItem[] } = {}): CustomLine[] =>
  (linesFromParts(partsOf(d, o.settings, o.v), o.catalog ?? CATALOG, (p) => partName(en, p, "ftin"), () => `l${++n}`, `rev-${o.m ?? "m"}`, o.m ?? "m", "2026-12-20T00:00:00Z", o.v ?? V) as CustomLine[])
    .map((l) => { const unitPriceCents = priceOf(key(l)); return { ...l, unitPriceCents, source: { ...l.source!, priceCents: unitPriceCents } }; });
export const key = (l: { source?: unknown }) => (l.source as LineSource | undefined)?.key ?? "";
export const word = (k: string) => /(?:part|work)=([a-z_]+)/.exec(k)?.[1] ?? k;
export const settingsOf = (over: Partial<CustomSettings> = {}): CustomSettings => ({ discount: null, deposit: { kind: "none" }, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, ...over });
export const TAX = { enabled: true, rateBps: 1025, ratePpm: 102500, groups: { service: true, labor: true, material: true } };
export const NO_LABOR = { ...TAX, groups: { ...TAX.groups, labor: false } };
export const TEN = { kind: "pct", value: "0.1" } as const;

export interface World { lines?: CustomLine[]; settings?: Partial<CustomSettings>; options?: { id: string; name: string; lines: CustomLine[] }[]; approval?: object; signed?: Record<string, Drawing>; company?: object; revisions?: boolean; changeOrders?: ChangeOrder[]; catalog?: CatalogItem[]; est?: Partial<Estimate> }
export const world = (w: World = {}): DB => {
  const seed = makeSeed(), signed = w.signed ?? { m: NINE };
  return { ...seed, catalog: w.catalog ?? CATALOG, purchaseOrders: [], jobMaterials: [], changeOrders: w.changeOrders ?? [],
    company: { ...seed.company!, modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings: w.company ?? {} } } },
    estimates: [{ ...seed.estimates[0]!, id: "E", status: "approved", doc: { settings: settingsOf(w.settings), options: w.options ?? [{ id: "o", name: "O", lines: w.lines ?? make(NINE) }] }, approval: { optionId: "o", addonIds: [], ...w.approval }, ...w.est } as unknown as Estimate],
    jobs: [{ ...(seed.jobs[0] as Job), id: "J", estimateId: "E", status: "in_progress" }],
    moduleData: { gutters: { measurements: Object.keys(signed).map((id) => ({ id, status: "ready" })), elements: Object.entries(signed).flatMap(([id, d]) => toElements(d, id)),
      revisions: w.revisions === false ? [] : Object.entries(signed).map(([id, d]) => ({ id: `rev-${id}`, measurementId: id, elements: toElements(d, id), parts: partsOf(d) })) } } } as unknown as DB;
};
export const edit = (now: Drawing, before = NINE, measurementId = "m"): DrawingEdit => ({ measurementId, before, now });
export const D3 = [edit(less(NINE, "d3"))];
export type Got = NonNullable<ReturnType<typeof gutterSignedChange>>;
/** what the document says, by the word of the part: how much and at which price ($0 fasteners apart) */
export const said = (g: Got | null) => Object.fromEntries((g?.lines ?? []).filter((l) => l.unitPriceCents !== 0).map((l) => [l.made?.role === "part" ? word(l.made.key) : l.made!.role + (l.taxable ? "" : "0"), [l.unitPriceCents < 0 ? -Number(l.quantity) : Number(l.quantity), Math.abs(l.unitPriceCents)]]));
export const run = (db: DB, edits = D3, o: Parameters<typeof gutterSignedChange>[3] = {}): Got => {
  const g = gutterSignedChange(db, "J", edits, o)!;
  expect(g).not.toBeNull();
  // the sum is the server's of these very lines, and the server takes them
  expect(changeOrderLinesOk(g.lines)).toBe(true);
  const c = changeOrderCount(g.lines, changeOrderTax(db, "J"));
  expect({ amountCents: c.amountCents || 0, taxCents: c.taxCents || 0 }).toEqual({ amountCents: g.amountCents, taxCents: g.taxCents });
  return g;
};
export const agree = (db: DB, g: Pick<Got, "id" | "lines" | "amountCents" | "taxCents">, over: Partial<ChangeOrder> = {}): DB =>
  ({ ...db, changeOrders: [...(db.changeOrders ?? []), { id: g.id, jobId: "J", lines: g.lines, amountCents: g.amountCents, taxCents: g.taxCents, status: "approved", approvedAt: `2026-12-2${(db.changeOrders ?? []).length}T00:00:00Z`, ...over } as ChangeOrder] });
export const total = (db: DB) => computeCustomOption(withAddons(db.estimates[0]!.doc!.options[0]!, []), db.estimates[0]!.doc!.settings).total;
