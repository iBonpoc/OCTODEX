/**
 * The company's prices of the Gutters module (docs/specs/33-gutters-settings.md П22.10, M7d). Pure.
 *
 * A price lives in the company's price list (catalog_items), never in the module's settings: one truth for the estimate
 * (M8), the $ under the drawing and the core's catalog. A part finds its item by the item's properties (catalogMatch,
 * C3): the properties that matter for the kind of part (`matchAttrs`) and the same unit. Labor is an item too
 * (kind = labor, properties work / story — founder О4: labor on its own lines).
 *
 * «Создать позиции сразу» makes the missing items with sample prices only (rule 9: `placeholder` — the company changes them;
 * no «test» mark anywhere, only one reminder before the first sending). Each made item's id is fixed by the company and the part (`stableItemId`) and goes to the server as
 * «insert, or nothing if it is there» (catalog.save onlyNew): a second press, a second phone, the queue sending twice —
 * one item, and a price someone already set is never overwritten by the test one.
 */
import { bendOf, catalogPrice, computeGutterParts, dec, DEFAULT_GUTTER_RULES, metalOf, type CustomLine, type MeasurementInput, type PartQty, type PreviewRates } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import type { GuardedUndo } from "@/data/undo";
import { catalogMatch, mergedInto } from "@/features/catalogMatch";
import { lineName } from "@/features/estimate/lineCard";
import { catalogUnitCost, catalogUnitPrice } from "@/features/estimateDoc";
import type { DictKey } from "@/i18n";
import { fmtLen, type LenFormat } from "./canvas/format";
import { OPEN_COLOR, openInPart } from "./canvas/undecided";
import { SAMPLE_PART_CENTS, TEST_RATES } from "./canvas/testRates";
import { STANDARD_TAX_BPS } from "@/features/purchaseTax";
import { asPlainDs, founderCostCents } from "./founderPrices";
import { choicesFor, newDsAttrs, newRunAttrs, readRules, toRulesOverride } from "./settings";
import { uuidV5 } from "./uuid5";
import { priceGroupKey } from "./prices/groups";

/** what a part is, for the parts the engine leaves without `part` (their key's first word says it) */
const PART_BY_KEY: Record<string, string> = { gutter: "gutter", ds: "downspout", guard: "guard_run", coil: "gutter", section: "gutter", dsstick: "downspout" };
/** properties that never change the price: an end cap left or right is one item (the founder's lists: one SKU) */
const NOT_PRICED = new Set(["side"]);

/**
 * The properties a part's item must have (spec П22.10 №2). Labor: work and storey. A part: what it is plus what the
 * engine says about it (profile, size, metal, colour…) — a hanger carries no colour, a gutter does (the engine decides
 * what it writes); `side` is dropped. Never empty.
 */
export function matchAttrs(p: Pick<PartQty, "key" | "kind" | "attrs">): Record<string, string> {
  if (p.kind === "labor") return { ...p.attrs };
  const out: Record<string, string> = { part: p.attrs.part ?? PART_BY_KEY[p.key.split(".")[0]!] ?? p.key.split(".")[0]! };
  for (const [k, v] of Object.entries(p.attrs)) if (k !== "part" && !NOT_PRICED.has(k)) out[k] = v;
  return out;
}
/** one line per item: the same properties and unit are one item (end caps L and R) */
export const matchKey = (p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">) => {
  const a = matchAttrs(p);
  return [p.unit, ...Object.keys(a).sort().map((k) => `${k}=${a[k]}`)].join("|");
};

const live = (it: CatalogItem) => it.kind !== "kit";
/** the company's item for a part: its properties and its unit; the closest first (catalogMatch), else undefined */
export function findItem(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): CatalogItem | undefined {
  const unit = p.unit.trim().toLowerCase();
  const want = matchAttrs(p);
  // a fastener of another metal is never this one's (review PR-2 №1): an aluminum job's screw never takes the copper screw's item
  const metalOk = (it: CatalogItem) => !METAL_FALLBACK_PARTS.has(want.part ?? "") || !it.attributes?.metal || it.attributes.metal === want.metal;
  // #5457: the removal of the old system is of no storey — a storey's price of before (its item stays in the list) is never taken for it in silence
  const storeyOk = (it: CatalogItem) => want.work !== "system_removal" || !!want.story || !it.attributes?.story;
  const pool = catalog.filter((it) => live(it) && it.unit.trim().toLowerCase() === unit && metalOk(it) && storeyOk(it));
  const own = plainFirst(want, catalogMatch(pool, want));
  // #5470: a strap made of the coil sells by its own price once the company has set it; until then by the bought band's
  const band = own && !own.placeholder ? undefined : bandOf(pool, want);
  if (own && !(band && !band.placeholder)) return own;
  if (band) return band;
  // #871: before the fix the engine counted «A» for a round downspout's elbows by default, and a company priced that row
  // («колено A round»). The 45° elbow takes that price until the company prices its own — nothing to move, no $0 line
  for (const alt of ROUND_ELBOW_FALLBACK(want)) {
    const it = catalogMatch(pool, alt)[0];
    if (it) return it;
  }
  // #5445: the leader head the window picks is priced as one since version 17; the price a company saved under its old name serves until it prices it
  for (const alt of LEADER_HEAD_FALLBACK(want)) {
    const it = catalogMatch(pool, alt)[0];
    if (it) return it;
  }
  // С5 (spec 33-consumption §2.4, spec 73): before v8 the tear-off had no storey — a company's «Tear-off» item without a storey prices
  // every storey until the company prices one of its own (the storey's own item wins above); nothing is moved
  if (want.work === "tearoff" && want.story) {
    const { story: _s, ...plain } = want;
    const it = catalogMatch(pool.filter((x) => !x.attributes?.story), plain)[0];
    if (it) return it;
  }
  // М8 («Расход v2» PR-2): a copper or zinc job's screw, anchor or strap strip carries its metal; a company that priced the same fastener
  // without a metal keeps that price until it prices the metal's own (no mark — the director's decision on §5а №2, as #2000). Only an
  // item WITHOUT a metal: a stainless screw never prices a copper one
  if (want.metal && METAL_FALLBACK_PARTS.has(want.part ?? "")) {
    const { metal: _m, ...plain } = want;
    const it = catalogMatch(pool.filter((x) => !x.attributes?.metal), plain)[0];
    if (it) return it;
  }
  return undefined;
}

/**
 * #2262 (spec 33-price-key §11.10, founder №48, 20.11): parts without a finish — the colour of a tube of sealant or a can of touch-up
 * paint is only its specification. They follow the one rule of #2227 (one item for every colour, the colour is the line's variant),
 * but their item without colour is never «painted»: the company's plain «Sealant» item is that one item, no second one is made
 */
export const FINISHLESS_PARTS: ReadonlySet<string> = new Set(["sealant", "touch_up_paint"]);
/**
 * #4164: parts the engine never writes a finish for (a downspout's extension: its colour is the downspout's — `toMeasurement`). Their
 * item without colour is one item for every colour as it is (no «painted» asked or added: the company's item made by «Создать позиции»
 * has no finish); an item a person marked «mill» is never a coloured one's. Not FINISHLESS_PARTS: no price groups of their own
 */
export const NO_FINISH_ATTR_PARTS: ReadonlySet<string> = new Set(["extension"]);
/** the property of a Gutters item's variant (the core never names it: registry variantWord) */
export const VARIANT_ATTR = "color";

/** a coloured part whose item may be one for every colour (any of the module's parts but labor; #2262: sealant and paint too) */
export function colourVariantPart(p: Pick<PartQty, "key" | "kind" | "attrs">): boolean {
  if (p.kind === "labor" || !p.attrs.color?.trim()) return false;
  const part = matchAttrs(p).part ?? "";
  return PART_WORDS.has(part);
}

/**
 * #2262 (review №1 of the second reviewer): a company that already prices a part without a finish per colour (an older build made
 * «Sealant White» in its price group) and has a plain «Sealant» item outside that group (made while `sealantByColor` was off — spec
 * §4 №9: outside groups) keeps the old way for that part until its transition: a new colour gets its own item in the group (one
 * price for the product), never the plain item's other price. Only when no coloured item of the group is left (merged or none), or
 * an item without colour is in the group already, is that part one item for every colour.
 */
function perColourStays(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): boolean {
  const want = matchAttrs(p);
  if (!FINISHLESS_PARTS.has(want.part ?? "")) return false;
  const unit = p.unit.trim().toLowerCase();
  const g = priceGroupKey({ unit: p.unit, attributes: want });
  const ofGroup = catalog.filter((it) => live(it) && !mergedInto(it) && it.unit.trim().toLowerCase() === unit && it.attributes?.part === want.part);
  if (!ofGroup.some((it) => !!it.attributes?.color?.trim() && priceGroupKey(it) === g)) return false;
  return !ofGroup.some((it) => !it.attributes?.color?.trim() && it.attributes?.priceGroup === g);
}

/** a coloured part priced by one item for every colour in this catalog (`colourVariantPart`, less the case of `perColourStays`) */
function oneForAll(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): boolean {
  return colourVariantPart(p) && !perColourStays(catalog, p);
}

/** #2227: the part as its one item for every colour sees it: no colour, «painted» when it had a colour and no finish */
export function colourlessPart<P extends Pick<PartQty, "key" | "kind" | "attrs">>(p: P): P {
  const { color, ...attrs } = p.attrs;
  const part = matchAttrs(p).part ?? "";
  const finishless = FINISHLESS_PARTS.has(part) || NO_FINISH_ATTR_PARTS.has(part);
  return { ...p, attrs: color?.trim() && !attrs.finish && !finishless ? { ...attrs, finish: "painted" } : attrs };
}

/**
 * #2227: the item of a part and the variant of its line (spec §11.3.4, редакция 5 — review #2249 №1, №3). Step by step, the
 * part's own properties first, then the old fallbacks of `findItem` (a round elbow's other degree, a fastener without metal):
 *   in each step the item of the SAME colour (the old way, before the company's transition), then the item WITHOUT a colour
 *   (a coloured part without a finish takes only a «painted» one — never «mill» or a company's plain item), its colour the
 *   line's variant. A placeholder of the same colour gives way to a priced item without colour (an old build made it while the
 *   colourless one has the company's price). Never another colour's item. `matchAttrs` / `matchKey` are not changed.
 */
export function findPriced(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): { it?: CatalogItem; variant?: { attr: string; value: string } } {
  if (!oneForAll(catalog, p)) {
    const it = findItem(catalog, p);
    return it ? { it } : {};
  }
  const unit = p.unit.trim().toLowerCase();
  const want = matchAttrs(p);
  const value = want.color!.trim().toLowerCase();
  const metalOk = (it: CatalogItem) => !METAL_FALLBACK_PARTS.has(want.part ?? "") || !it.attributes?.metal || it.attributes.metal === want.metal;
  const base = catalog.filter((it) => live(it) && it.unit.trim().toLowerCase() === unit);
  const steps: { w: Record<string, string>; pool: CatalogItem[] }[] = [
    { w: want, pool: base.filter(metalOk) },
    ...[...ROUND_ELBOW_FALLBACK(want), ...LEADER_HEAD_FALLBACK(want)].map((w) => ({ w, pool: base.filter(metalOk) })),
    ...(want.metal && METAL_FALLBACK_PARTS.has(want.part ?? "") ? [{ w: (({ metal: _m, ...x }) => x)(want), pool: base.filter((x) => !x.attributes?.metal) }] : []),
  ];
  // #2262 (second review №1): of a part without a finish, the item without colour in the part's price group before a plain one
  const g = FINISHLESS_PARTS.has(want.part ?? "") ? priceGroupKey({ unit: p.unit, attributes: want }) : undefined;
  const inGroupFirst = (a: CatalogItem, b: CatalogItem) => (g ? Number(b.attributes?.priceGroup === g) - Number(a.attributes?.priceGroup === g) : 0);
  // #2262: a part without a finish (sealant, paint) takes its item without colour as it is — there is no «mill» one to keep apart
  const itFinish = (it: CatalogItem) => it.attributes?.finish?.trim().toLowerCase();
  // #4164: an extension's item without a finish, or a «painted» one — never one a person marked «mill»
  const painted = (it: CatalogItem) => !!want.finish || FINISHLESS_PARTS.has(want.part ?? "") || itFinish(it) === "painted" || (NO_FINISH_ATTR_PARTS.has(want.part ?? "") && !itFinish(it));
  for (const { w, pool } of steps) {
    const own = plainFirst(w, catalogMatch(pool, w));
    const { color: _c, ...plain } = w;
    const one = plainFirst(w, catalogMatch(pool.filter((it) => !it.attributes?.color?.trim()), plain).filter(painted).sort(inGroupFirst));
    if (own && !(own.placeholder && one && !one.placeholder)) return { it: own };
    if (one) return { it: one, variant: { attr: VARIANT_ATTR, value } };
  }
  return {};
}
/** #5314: a part whose colour is not chosen has no price only because the company prices each colour apart (one of them has the price) */
export function pricedByColour(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): boolean {
  if (p.attrs.color !== OPEN_COLOR) return false;
  const colours = new Set(catalog.map((it) => it.attributes?.color?.trim()).filter((c): c is string => !!c));
  return [...colours].some((color) => (findPriced(catalog, { ...p, attrs: { ...p.attrs, color } }).it?.priceCents ?? 0) > 0);
}
/**
 * #495 (б): a downspout part (and its fittings) of a drawing made before the kind was asked (no `dsStyle` — the demo, an old drawing) is
 * plain, as the canvas shows it (`dsKindOf`): of the items that match, one that is not CORRUGATED goes first (before: either, by name — a
 * corrugated price on a plain downspout). Only when the company has nothing else the corrugated one still prices it, as before (no «Без
 * цены» on an old estimate). Its key and properties stay as they are (rule 16): only the order. A part with a kind of its own — as before.
 */
export const styleOk = (want: Readonly<Record<string, string>>, it: Pick<CatalogItem, "attributes">): boolean =>
  !want.shape || !!want.dsStyle || !it.attributes?.dsStyle || it.attributes.dsStyle.trim().toLowerCase() === "plain";
/** the first of the matches (closest first) — a plain-or-no-kind item first for a part without its kind (#495 б) */
const plainFirst = (want: Readonly<Record<string, string>>, hits: readonly CatalogItem[]): CatalogItem | undefined => hits.find((it) => styleOk(want, it)) ?? hits[0];
/** the fasteners whose metal follows the gutter's (the engine's METAL_FASTENERS) */
const METAL_FALLBACK_PARTS = new Set(["screw", "anchor", "flat_coil"]);

/**
 * The round elbow of the engine's DEFAULT degree (75°, «Расход v2») the company has not priced takes its round elbow of the same
 * size and metal at 45°, then under its old name «A»; the 45° one takes «A» (#871; spec 33-gutters-consumption §2.7: the default
 * changed under a company that priced 45°). Its own degree always wins. A degree set by hand (30°, 60°, 90°) never borrows: it shows
 * «нет цены», as before (review of PR-1б).
 */
const ROUND_DEFAULT_STYLES = new Set(DEFAULT_GUTTER_RULES.defaultElbowsRound.map((e) => e.style).filter((s) => s !== "45"));
const ROUND_ELBOW_FALLBACK = (w: Record<string, string>): Record<string, string>[] =>
  w.part !== "elbow" || w.shape !== "round" ? [] : w.style === "45" ? [{ ...w, style: "A" }] : ROUND_DEFAULT_STYLES.has(w.style ?? "") ? [{ ...w, style: "45" }, { ...w, style: "A" }] : [];
/** the leader head with no kind of its own had the part `conductor_head` before version 17 (#5445) */
const LEADER_HEAD_FALLBACK = (w: Record<string, string>): Record<string, string>[] => (w.part === "leader_head" && !w.head ? [{ ...w, part: "conductor_head" }] : []);
/** the piece made of the coil (#5457) and the band bought in its place: another item, its price serves until the strap has one */
const STRAP_MADE = "ds_strap_made";
/** the key (`matchKey`) of the band a strap of the coil stood as before version 17 — the line a draft of then has of it; another part — none */
export const bandKeyOf = (key: string): string | undefined => (key.split("|").includes(`part=${STRAP_MADE}`) ? key.replace(`part=${STRAP_MADE}`, "part=ds_strap") : undefined);
const bandOf = (pool: readonly CatalogItem[], w: Record<string, string>): CatalogItem | undefined => (w.part === STRAP_MADE ? catalogMatch(pool, { ...w, part: "ds_strap" })[0] : undefined);
/** the strap's own item of the price list, priced or a sample — the price list's row is about it, never about the band behind it */
export const ownStrap = (catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): CatalogItem | undefined =>
  p.attrs.part === STRAP_MADE ? catalogMatch(catalog.filter((it) => live(it) && it.unit.trim().toLowerCase() === p.unit), matchAttrs(p))[0] : undefined;

/** of the coil a strap takes, inches of its length: it is cut across the coil (spec 33-gutters-consumption §2.13: «straps cut from coil, 1″ per strap») */
const STRAP_COIL_IN = 1;
/** #5470: what a part costs us: a strap made of the coil — the cost a person typed for it, else its inch of
 *  the drawing's coil of that metal (not known — not known), never the band's; any other — its item's cost */
export function partCost(catalog: readonly CatalogItem[], p: PartQty, it: CatalogItem | undefined, parts: readonly PartQty[]): number | undefined {
  const typed = it && (p.attrs.part !== STRAP_MADE || it.attributes?.part === STRAP_MADE) ? knownUnitCost(it) : undefined;
  if (typed !== undefined || p.attrs.part !== STRAP_MADE) return typed;
  for (const g of parts) {
    if (g.use === "purchase" || matchAttrs(g).part !== "gutter" || metalOf(g.attrs.material ?? "") !== p.attrs.metal) continue;
    const coil = findPriced(catalog, g).it;
    const foot = coil && knownUnitCost(coil);
    // rounded up, as a price of the list (`rowCostCents`): never understated
    if (foot !== undefined) return Math.ceil(dec(foot).mul(STRAP_COIL_IN).div(12).toNumber() - 1e-9);
  }
  return undefined;
}

/** #5470: «Gutter fabrication on site» is a line only for a company with a price of its own for it — no price or a sample: no line, nothing waits */
export const pricedWork = (parts: readonly PartQty[], catalog: readonly CatalogItem[]): PartQty[] =>
  parts.filter((p) => {
    if (p.kind !== "labor" || p.attrs.work !== "fabricate") return true;
    const it = findItem(catalog, p);
    return !!it && !it.placeholder;
  });

/** the line's item is another degree's (see findItem): the estimate says «проверьте цену» for it */
export function priceFromOtherDegree(catalog: readonly CatalogItem[], p: Pick<PartQty, "key" | "kind" | "attrs" | "unit">): boolean {
  // #2227 (review #2249 №3): the item the line really takes — of its colour or the one for every colour, by the same steps
  const it = findPriced(catalog, p).it;
  if (!it) return false;
  // М8 (review PR-2): a copper fastener priced by the same fastener without a metal borrows its price too — its own name in the line, and
  // the price list still shows its own item missing («Создать позиции сразу» makes it; its price is then its own)
  if (p.attrs.metal && METAL_FALLBACK_PARTS.has(p.attrs.part ?? "") && it.attributes?.metal !== p.attrs.metal) return true;
  // С5 (spec 73): a storey's tear-off priced by the old item without a storey borrows it — the line keeps its own name, the price list
  // shows the storey's own item missing (its price may differ: §2.15 п.8)
  if (p.attrs.work === "tearoff" && p.attrs.story && !it.attributes?.story) return true;
  // #5470: a strap of the coil on the band's price — its own name in the line; the price list has a row for its own price
  if (p.attrs.part === STRAP_MADE && it.attributes?.part !== STRAP_MADE) return true;
  // the #871 «A» name of the 45° elbow is the same elbow under its old name — not another degree
  return p.attrs.part === "elbow" && p.attrs.shape === "round" && ROUND_DEFAULT_STYLES.has(p.attrs.style ?? "") && it.attributes?.style !== p.attrs.style;
}

/** parts with a word of their own; any other part (a kit's) shows its code — data, like an item's name */
export const PART_WORDS = new Set([
  "gutter", "downspout", "end_cap", "hanger", "ds_strap", "ds_strap_made", "elbow", "outlet", "end_outlet", "extension", "splash_block", "flex", "drain", "drain_adapter", "splash_pan", "sealant",
  "shank", "spike", "circle", "bolt", "screw", "anchor", "ferrule", "flat_coil",
  "rivet", "touch_up_paint", "flux", "solder", "soldering_kit", "strip_miter", "wedge", "guard",
  "slip_joint", "miter", "splash_guard", "expansion_joint", "guard_run", "offset", "reducer", "funnel", "conductor_head", "y_funnel", "leader_head", "diverter", "eave_box", "outlet_screen", "wye", "rain_chain", "rain_chain_adapter",
  // a downspout's wall fasteners: the kit is named by its part (#1805: they were shown as codes)
  "sickle_hook", "u_bracket", "conductor_bracket", "brick_hook", "brick_hook_hd", "conductor_band", "hinged_hook", "pipe_cleat",
]);
export const WORK_WORDS = new Set(["install", "downspout", "outlet_cut", "corner_cut", "bend", "solder", "tearoff", "tile", "cleaning", "flush", "guard_install", "tearoff_ds", "guard_remove", "system_removal", "haul", "fabricate"]);

/* ---------- the parts the company prices ---------- */

export type PriceRow = { key: string; part: PartQty };

/** the labor lines a gutter job has (spec П22.10 №1): install by storey (ft), a downspout by storey (each), the rest */
export const LABOR_STORIES = ["1", "2", "3", "4"] as const;
const labor = (key: string, unit: PartQty["unit"], attrs: Record<string, string>): PartQty => ({ key, section: "labor", qty: "1", unit, use: "estimate", kind: "labor", attrs });
export const LABOR_PARTS: readonly PartQty[] = [
  ...LABOR_STORIES.map((s) => labor(`labor.install.story${s}`, "ft", { work: "install", story: s })),
  ...LABOR_STORIES.map((s) => labor(`labor.downspout.story${s}`, "ea", { work: "downspout", story: s })),
  // #5457: the gutter made from the coil on site, ft. Cutting an outlet is no line of the client's any more (the word stays for the old ones)
  labor("labor.fabricate", "ft", { work: "fabricate" }),
  labor("labor.corner_cut", "ea", { work: "corner_cut" }),
  // «Гиб по месту» (Р4, «Расход v2»): a plain rectangular downspout's elbows bent on site, each
  labor("labor.bend", "ea", { work: "bend" }),
  // «Пайка швов» (М7, «Расход v2» PR-2): a copper or zinc job's solder points, each
  labor("labor.solder", "ea", { work: "solder" }),
  // the old system off: one service a job, of no storey (#5457; by its highest storey in version 18, three works by the foot before — a company's items of
  // them stay in its price list and price what an older version wrote; their prices are never this one's). The haul, one a job
  labor("labor.system_removal", "ea", { work: "system_removal" }),
  labor("labor.haul", "ea", { work: "haul" }),
  labor("labor.tile", "ft", { work: "tile" }),
  // the starter estimates (#1323): a cleaning, a downspout flush and a guard installation are priced like the rest of the labor
  labor("labor.cleaning", "ft", { work: "cleaning" }),
  labor("labor.flush", "ea", { work: "flush" }),
  labor("labor.guard_install", "ft", { work: "guard_install" }),
];

/**
 * A sample job of the company's defaults (spec П22.10 №3): three runs of a new run's stock around an outside and an
 * inside corner (the company's corner method), two end caps, one new downspout. What the client pays for — the
 * engine's estimate and both parts; supplier-only parts (coil, sticks, rivets) are the supplier order's (C7).
 */
export function sampleJob(raw: unknown): MeasurementInput {
  const ch = choicesFor(raw);
  const method = readRules(raw).corner;
  const ra = newRunAttrs(ch);
  const stock = { profile: ra.profile, size: ra.size, material: ra.material, gauge: ra.gauge, finish: ra.finish, color: ra.color };
  const run = (id: string, lengthIn: number, ends: MeasurementInput["runs"][number]["ends"]) => ({ ...ra, id, lengthIn, ends, houseSide: "R" as const });
  // the downspout's elbow is in the price list whatever its kind: a plain rectangular one is bent on site by default («Расход v2»,
  // the bend is a labor row), so the sample makes its elbow ready — a company that puts ready elbows on a plain one finds them priced
  const ds1 = newDsAttrs(ch) as Omit<MeasurementInput["downspouts"][number], "id" | "runId">;
  // a new downspout has nothing at the bottom (G2, founder 23.11 05:25), but the sample keeps a bottom to price: the extension
  const ds0 = ds1.bottom.kind === "none" ? { ...ds1, bottom: { kind: "extension" as const } } : ds1;
  const sampleDs = ds0.shape !== "round" && !ds0.elbows && bendOf(ds0) === "field" ? { ...ds0, elbows: [{ style: "A", qty: 1 }], elbowBend: "ready" as const } : ds0;
  return {
    runs: [
      // guards on the first run: the price list gets the guard row too (the starter «Только guards», #1323)
      { ...run("a", 480, [{ kind: "cap" }, { kind: "corner", cornerId: "c1" }]), guardsIn: 480 },
      run("b", 360, [{ kind: "corner", cornerId: "c1" }, { kind: "corner", cornerId: "c2" }]),
      run("c", 240, [{ kind: "corner", cornerId: "c2" }, { kind: "cap" }]),
    ],
    corners: [
      { ...stock, id: "c1", kind: "out", method, story: 1 },
      { ...stock, id: "c2", kind: "in", method, story: 1 },
    ],
    downspouts: [{ ...sampleDs, id: "d", runId: "a" }],
  };
}

/**
 * #1336: which item a starter estimate's line means for THIS company: the line's `match` ({part: "gutter"}) with the company's own default stock
 * (profile, size, metal, colour… of a new run) — the very properties a drawing's estimate line asks for, so the starter and the drawing take
 * the same item. A line with no part (labor: work, storey) or a part the sample job has no row for stays as it is.
 */
export function starterWant(settings: unknown, match: Record<string, string>): Record<string, string> {
  // a labor by storey a starter names without one (the tear-off of «Замена», spec 73): the 1st storey's item first; a company's old item
  // without a storey still serves (the line's wider match), never one of another storey
  // the removal of the old system is of no storey (#5457): an item of one (kept since before) says another thing and is not taken
  if (match.work === "system_removal" && !match.story) return { ...match, story: "" };
  if (!match.part) return match.work && !match.story && LABOR_PARTS.some((x) => x.attrs.work === match.work && x.attrs.story) ? { ...match, story: "1" } : match;
  const row = materialRows(settings).find((r) => matchAttrs(r.part).part === match.part);
  return row ? { ...matchAttrs(row.part), ...match } : match;
}

/** the material parts of the sample job, one row per item (labor is LABOR_PARTS) */
export function materialRows(raw: unknown): PriceRow[] {
  const { parts } = computeGutterParts(sampleJob(raw), toRulesOverride(raw));
  const seen = new Map<string, PriceRow>();
  for (const p of parts) {
    if (p.kind === "labor" || p.use === "purchase") continue;
    const key = matchKey(p);
    if (!seen.has(key)) seen.set(key, { key, part: p });
    // the band bought ready too: the strap sells by its price until it has its own, and a downspout may be put on bands
    if (p.attrs.part === STRAP_MADE) {
      const band: PartQty = { ...p, key: p.key.replace(STRAP_MADE, "ds_strap"), attrs: { ...p.attrs, part: "ds_strap" }, use: "both", made: undefined };
      seen.set(matchKey(band), { key: matchKey(band), part: band });
    }
  }
  return [...seen.values()];
}
export const laborRows = (): PriceRow[] => LABOR_PARTS.map((p) => ({ key: matchKey(p), part: p }));

/* ---------- making the missing items ---------- */

/**
 * A fixed id for the company's item of one part: UUID v5 in the company's id as the namespace, name «gutters:<part key>»
 * — the same company and part give the same id on every phone, another company another id. Not a secret and not a
 * guard: the server's row-level security decides who writes. A company id that is not a UUID (demo data) gets the
 * module's own namespace with the company id in the name.
 */
const MODULE_NS = "6f1d6c0e-2a8b-5c47-9d0e-4b7a1f3c9e52";
export function stableItemId(companyId: string, key: string): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companyId);
  return uuid ? uuidV5(companyId, `gutters:${key}`) : uuidV5(MODULE_NS, `${companyId}:gutters:${key}`);
}

/** the sample price of a part (rule 9): the $ under the drawing's rate of its section and unit, else the part's own sample (#4704); none → $0 */
export const testPriceCents = (p: Pick<PartQty, "section" | "unit"> & { attrs?: Record<string, string> }, rates: PreviewRates = TEST_RATES) =>
  // #5457: a removal for the whole job has no sample — it starts with no price and the estimate says so
  p.attrs?.work === "system_removal" ? 0 : rates[`${p.section}.${p.unit}`] || (p.unit === "ea" ? SAMPLE_PART_CENTS[p.attrs?.part ?? ""] : undefined) || 0;

/**
 * #5146: what a line costs us by its item. A material still a sample (`placeholder`) has no known cost: builds before #5146 wrote the sample
 * price (or $0) as its cost, and anything a person types takes the mark off. Labor and services — as the core counts them.
 */
export const knownUnitCost = (it: CatalogItem): number | undefined => (it.kind === "material" && it.placeholder ? undefined : catalogUnitCost(it));
/**
 * #5146: the cost of a line is the made-up one an older build took from its sample item — not one a person typed into the line. The item may
 * have lost it already (migration 20261226180000): then the part's own sample price tells it, with the item's supplier tax. $0 on such an
 * item stays: a person may have typed it, and it can not be told from the made-up one.
 * A typed cost that is exactly the part's sample price is taken for the made-up one: the line says «нет себестоимости» again, never a wrong sum.
 */
export const madeUpCost = (catalog: readonly CatalogItem[], l: { catalogItemId?: string; unitCostCents?: number; unit: string; source?: object }): boolean => {
  const it = catalog.find((c) => c.id === l.catalogItemId);
  if (!it || l.unitCostCents === undefined || knownUnitCost(it) !== undefined || it.kind !== "material") return false;
  if (it.costCents !== undefined) return catalogUnitCost(it) === l.unitCostCents;
  const sample = testPriceCents({ section: (l.source as { section?: PartQty["section"] } | undefined)?.section ?? ("" as PartQty["section"]), unit: it.unit as PartQty["unit"], attrs: it.attributes });
  return sample > 0 && catalogPrice(sample, it.vendorTaxBps ?? 0, 0) === l.unitCostCents;
};

/** #5288: the section of a part with a sample price — for a line that lost its `source` (one made from a template); as migration 20261226190000 */
const SAMPLE_SECTION: Readonly<Record<string, PartQty["section"]>> = Object.fromEntries(
  (
    [
      ["gutter", ["gutter"]],
      ["corners_caps", ["end_cap", "miter", "strip_miter", "slip_joint", "expansion_joint"]],
      ["downspouts", ["downspout", "rain_chain", "elbow", "offset"]],
      ["adapters", ["splash_guard", "end_outlet", "outlet", "reducer", "funnel", "conductor_head", "y_funnel", "leader_head", "diverter", "eave_box", "wye", "rain_chain_adapter"]],
      ["guards", ["guard_run", "guard"]],
      ["ds_bottom", ["drain", "extension", "splash_block", "flex", "drain_adapter", "splash_pan"]],
    ] as [PartQty["section"], string[]][]
  ).flatMap(([section, parts]) => parts.map((p) => [p, section])),
);

/**
 * #5288: «Сохранить как шаблон» — the line's cost is an older build's sample price, by the rule of migration 20261226190000 (what it cleared from
 * the templates must not come back from a sent estimate). Only a line that was on a sample: its own mark (`source.testPrice` — the item may have
 * got a real cost since, or be gone from the price list) or the item still marked. The sum is the part's sample, as it is or with the supplier's
 * tax of now; $0 only where the part's sample is $0 (hangers, screws, sealant). Accepted as there: a typed cost that is exactly the sample goes too.
 */
export const sampleCostInLine = (catalog: readonly CatalogItem[], l: Pick<CustomLine, "group" | "unit" | "unitCostCents" | "catalogItemId" | "source">): boolean => {
  if (l.group !== "material" || l.unitCostCents === undefined) return false;
  const src = l.source?.module === "gutters" ? (l.source as { section?: PartQty["section"]; testPrice?: true }) : undefined;
  const it = catalog.find((c) => c.id === l.catalogItemId);
  const part = it?.attributes?.part;
  if (!src?.testPrice && !(it?.placeholder && it.kind === "material" && part)) return false;
  const section = src?.section ?? SAMPLE_SECTION[part ?? ""] ?? ("" as PartQty["section"]);
  const sample = testPriceCents({ section, unit: (it?.unit ?? l.unit) as PartQty["unit"], attrs: it?.attributes });
  return l.unitCostCents === sample || l.unitCostCents === catalogPrice(sample, it?.vendorTaxBps ?? 0, 0) || (part === "anchor" && l.unitCostCents === 0); // an anchor was $0 before #4704
};

/**
 * The items to make for the rows without one (spec П22.10 №3): kind, unit and properties of the part, its name, a TEST
 * price marked `placeholder`. A row whose fixed id is already on the phone is skipped (made before, maybe renamed or
 * re-bound since); two rows of one item make it once.
 */
export function missingItems(companyId: string, rows: readonly PriceRow[], catalog: readonly CatalogItem[], name: (p: PartQty) => string, supplierOf?: (p: PartQty) => string | undefined): CatalogItem[] {
  const ids = new Set(catalog.map((it) => it.id));
  const out = new Map<string, CatalogItem>();
  for (const { key, part } of rows) {
    // a part priced only by another degree's item (§2.7) still gets its own: the price list shows it missing until there is one
    if (findPriced(catalog, part).it && !priceFromOtherDegree(catalog, part)) continue;
    // #5314: a part not chosen yet is no item of the price list; its colour alone open — the one item for every colour is, one per colour is not
    if (openInPart(part).length || (part.attrs.color === OPEN_COLOR && !oneForAll(catalog, part))) continue;
    // #2227 (§11.3.4.1, §11.8): a coloured part gets ONE item for every colour — its properties less the colour, «painted» when
    // it has a colour and no finish; its id from that key, so every colour and every build make the same id (no duplicates)
    const plain = oneForAll(catalog, part) ? colourlessPart(part) : undefined;
    const id = stableItemId(companyId, plain ? matchKey(plain) : key);
    if (ids.has(id) || out.has(id)) continue;
    const founder = part.kind === "labor" ? undefined : founderCostCents(asPlainDs(matchAttrs(part)), part.unit);
    // #5470: a strap of the coil is no row of the supplier's list: a sample at the band's price, to be set by the company
    const w = matchAttrs(part), band = w.part === STRAP_MADE ? bandOf(catalog, w) : undefined;
    const sample = w.part !== STRAP_MADE ? testPriceCents(part) : (band ? catalogUnitPrice(band) : founderCostCents({ ...w, part: "ds_strap" }, part.unit)) ?? testPriceCents(part);
    const made: CatalogItem = {
      id,
      kind: part.kind === "labor" ? "labor" : "material",
      name: name(plain ?? part).slice(0, 200),
      unit: part.unit,
      // #4178: the founder's price list is the starting COST (without the tax: the standard one on top, #5482; the supplier's, when it has one — makeMissing.ts); made with markup 0, then put on the
      // company's markup by `makeItems` (#4376, #2437); an item with no row keeps the sample price, marked as one
      priceCents: founder === undefined ? sample : catalogPrice(founder, STANDARD_TAX_BPS, 0),
      // #5146: no row in the list — the cost is not known, and the estimate says so («нет себестоимости»): a sample price is never a cost
      ...(founder === undefined ? {} : { costCents: founder, vendorTaxBps: STANDARD_TAX_BPS, markupBps: 0 }),
      placeholder: founder === undefined,
      // review #2249 №1 (§11.6): the item for every colour is in the price group of the old per-colour items — one price for all
      attributes: plain ? { ...matchAttrs(plain), priceGroup: priceGroupKey({ unit: part.unit, attributes: withGroup(part.unit, matchAttrs(part)) }) } : withGroup(part.unit, matchAttrs(part)),
    };
    // a colour of a part whose group is there: the group's price, as the store and the server give a joining item (in every mode —
    // the store does it only in the cloud; review of PR3 №6)
    // #2227: the one item for every colour takes the price of a colour already in that group, the same way
    const g = made.attributes?.priceGroup;
    const peer = g ? catalog.find((c) => c.attributes?.priceGroup === g) : undefined;
    // spec 51 §14 С4 (#3321): a new item gets the supplier of its part's group
    const sup = part.kind === "labor" ? undefined : supplierOf?.(part);
    const priced = peer ? { ...made, priceCents: peer.priceCents, placeholder: peer.placeholder, costCents: peer.costCents, vendorTaxBps: peer.vendorTaxBps, markupBps: peer.markupBps } : made;
    out.set(id, sup ? { ...priced, supplierId: sup } : priced);
  }
  return [...out.values()];
}

/**
 * A coloured part's item the module makes is in its price group from the start (#1913 §4.3: the module writes `priceGroup` on the
 * coloured items it creates): a colour added later joins it and takes its price, no transition needed. Not coloured — as it is.
 */
function withGroup(unit: string, attrs: Record<string, string>): Record<string, string> {
  if (!attrs.color?.trim() || !PART_WORDS.has(attrs.part ?? "")) return attrs;
  return { ...attrs, priceGroup: priceGroupKey({ unit, attributes: attrs }) };
}

/**
 * «Привязать»: an item of the list without properties gets the part's (one with properties is another part's). Of a coloured part — less the
 * colour (#5701, the founder 01.01: «цвет у гаттерса это спецификация только… у него цена одинаковая»): one price for every colour, as the module's own items
 */
export const bindable = (catalog: readonly CatalogItem[], p: Pick<PartQty, "unit">) =>
  catalog.filter((it) => live(it) && !Object.keys(it.attributes ?? {}).length && it.unit.trim().toLowerCase() === p.unit.trim().toLowerCase());
export const bindItem = (it: CatalogItem, p: Pick<PartQty, "key" | "kind" | "attrs">): CatalogItem => ({ ...it, attributes: matchAttrs(colourVariantPart(p) ? colourlessPart(p) : p) });

/* ---------- the $ under the drawing ---------- */


type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/**
 * A downspout's elbows by style and offsets by length (#1747, founder 16.11: «должно быть указано, какое: Elbow A, Elbow B
 * или offset 1, 2, 4»; #1766: one word and one «×» on the screen): «колена A × 2, B × 1 · офсет 2″ × 1»; a round pipe's
 * elbows by their angle «колена 45° × 2». Nothing at all — "" (#814: no «колен 0»). The elbows come as the engine counts
 * them — unset is its default (measureSpec, elbowCounts).
 */
export function dsLine(t: Tr, d: { shape?: string; bent?: boolean; elbows: readonly { style: string; qty: number }[]; offsets: readonly { lengthIn: number; qty: number }[] }): string {
  const round = d.shape === "round";
  // bent on site («Расход v2» §2.1): no elbows to buy — the bends by number (an offset on site is two of them, said by its length)
  const bends = d.elbows.reduce((n, e) => n + Math.max(0, e.qty), 0);
  if (d.bent) return [...(bends > 0 ? [t("mod.gutters.view.dsBends", { n: bends })] : []), ...d.offsets.filter((o) => o.qty > 0).map((o) => t("mod.gutters.view.dsOffset", { len: `${o.lengthIn}″`, n: o.qty }))].join(" · ");
  // a rectangular elbow by its style and the trade's angle «A 75°» (#1800); a round one by its angle «45°»
  const el = d.elbows.filter((e) => e.qty > 0).map((e) => t("mod.gutters.view.dsElbow", { style: round || /^\d+$/.test(e.style) ? `${e.style}°` : `${e.style} ${ELBOW_DEFAULT_DEG}°`, n: e.qty }));
  return [
    ...(el.length ? [t("mod.gutters.view.dsElbows", { list: el.join(", ") })] : []),
    ...d.offsets.filter((o) => o.qty > 0).map((o) => t("mod.gutters.view.dsOffset", { len: `${o.lengthIn}″`, n: o.qty })),
  ].join(" · ");
}

/**
 * The order a person reads a part's properties in (DS §8.14, #1766): size and profile → material and thickness → colour
 * and finish → the rest. A key not listed goes last, in its own order.
 */
const HUMAN_ORDER = ["profile", "gutterSize", "size", "shape", "dsStyle", "hanger", "guard", "lengthIn", "stickIn", "material", "metal", "gauge", "color", "finish", "screw", "rivet"];
export const humanRank = (k: string) => {
  const i = HUMAN_ORDER.indexOf(k);
  return i < 0 ? HUMAN_ORDER.length : i;
};

/** #5483 (the founder 26.12: «5-инчевые я делаю из 11 7/8… 6-инчевые, любой формы — из 15-инчевого койла»): the coil a gutter size is made of */
const COIL_WIDTH: Readonly<Record<string, string>> = { "5": "11 7/8″", "6": "15″" };
export const coilWidth = (gutterSize: string | undefined): string | undefined => COIL_WIDTH[gutterSize ?? ""];

/** a part as a person reads it (#1766, DS §8.14): its name in one line and its properties in the human order */
export interface PartView {
  /** the part's own word: «Gutter», «End Cap Left», «Elbow A», «Hidden Hanger with Screw» (#5457) */
  title: string;
  /** the word with its size and style: «Downspout · 2×3 · Smooth Square» — where only the name is said */
  short: string;
  /** «5″», «K-Style», «Aluminum», «0.027″», «White» — the size, the style, the metal, the colour; never a code */
  props: string[];
  /** how many of the first `props` are the size and the style: they stand in the line's title, the metal and the colour open under it */
  lead: number;
  /** what it is for, said under the name: «for gutter hangers», «downspout to wall» */
  note?: string;
}

/**
 * A part's name and properties (#1766). `side` — the end cap's left / right goes into the name (the view lists them as
 * two rows; the estimate and the price list have one item for both, `matchAttrs` drops it). `t` — the document's
 * translator (rule 7: the client's language for an estimate line).
 */
export function partView(t: Tr, p: Pick<PartQty, "key" | "kind" | "attrs"> & Pick<Partial<PartQty>, "orderAttrs">, fmt: LenFormat = "ftin", opts: { side?: boolean; width?: boolean } = {}): PartView {
  const k = (s: string) => `mod.gutters.pr.${s}` as DictKey;
  if (p.kind === "labor") {
    const w = p.attrs.work ?? "";
    const word = WORK_WORDS.has(w) ? t(k(`w.${w}`)) : w;
    const props = p.attrs.story ? [storyWord(t, p.attrs.story)] : [];
    return { title: word, short: word, props, lead: props.length };
  }
  const { part, fastens, ...rest } = matchAttrs(p);
  // #5314: a working profile, size or kind is never read as the choice: «Gutter · не выбрано: профиль»
  const open = openInPart(p);
  if (open.length) return { title: partWord(t, part, p.key), short: partWord(t, part, p.key), props: [t("mod.gutters.open.title", { what: open.map((x) => t(`mod.gutters.open.w.${x}` as DictKey)).join(", ") }).toLowerCase()], lead: 0 };
  // #1800 (founder 16.11): a part is named as the supplier names it — English trade words, the same in the Russian app
  // (`mod.gutters.pr.*` RU = EN; a guard checks it); its properties stay in the app's language
  const word = partWord(t, part, p.key);
  const used = new Set<string>(["custom", "finish"]);
  const take = (...keys: string[]) => keys.forEach((x) => used.add(x));
  const say = (key: string, v: string | undefined) => (v === undefined ? "" : attrText(t, key, v, fmt, rest.shape));
  const word1 = (key: string) => {
    const w = t(k(key));
    return w === k(key) ? "" : w;
  };
  // #5457 (the founder 25.12): the part → its size → its style → the metal → the colour. `head` — the size and the style, `tail` — what
  // comes after the colour; `note` — what it is for: not the name's, the line's description
  let title = word;
  let head: string[] = [];
  const tail: string[] = [];
  let note = fastens ? attrWordOf(t, "fastens", fastens) : "";
  const size = say("size", rest.gutterSize ?? rest.size);
  const dsSize = say("size", rest.size);
  const profile = rest.profile ? word1(`prof.${rest.profile}`) || say("profile", rest.profile) : "";
  const roundWord = rest.shape === "round" ? word1("dsKind.round") : "";
  const dsKind = () => word1(`dsKind.${rest.shape === "round" ? "round" : "rect"}${rest.dsStyle === "corrugated" ? "Corrugated" : rest.dsStyle === "plain" ? "Plain" : ""}`);
  /** the parts a supplier sells for any gutter shape: no style in their name (a half round's hanger keeps its own) */
  const anyStyle = part === "spike" || part === "ferrule" || part === "wedge" || part === "guard_run" || part === "guard";
  if (rest.buy === "coil") {
    // the coil to buy: no style («Coil мы не пишем, какой стиль»); its gutter's size stays — two sizes are two coils
    // #5483: its width is the supplier's word — in his order only (the client's paper keeps the gutter's size, #4460); of another size it is not made up
    const width = opts.width ? coilWidth(rest.gutterSize ?? rest.size) : undefined;
    title = [word1("buy.coil"), width].filter(Boolean).join(" ");
    head = width ? [] : [size];
    take("buy", "blankIn", "gutterSize", "profile", "size");
  } else if (rest.buy === "section") {
    head = [size, profile];
    tail.push(t(k("sectionOf"), { len: say("lengthIn", rest.lengthIn) }));
    take("buy", "lengthIn", "profile", "size");
  } else if (part === "gutter") {
    head = [size, profile];
    take("profile", "size");
  } else if (part === "downspout") {
    // a stick to buy keeps its length «10′» (the price list and the supplier order tell it from the foot)
    head = [dsSize, dsKind()];
    take("size", "shape", "dsStyle");
  } else if (part === "end_cap" || part === "miter" || part === "strip_miter" || part === "slip_joint" || part === "expansion_joint" || (part === "end_outlet" && !rest.shape)) {
    // «End Cap Left · 5″ · K-Style», «Box Miter Outside · 5″ · K-Style»
    const side = opts.side && part === "end_cap" && (p.attrs.side === "L" || p.attrs.side === "R") ? word1(`side.${p.attrs.side}`) : "";
    const corner = part === "miter" && rest.corner ? word1(`corner.${rest.corner}`) : "";
    title = [word, side || corner].filter(Boolean).join(" ");
    head = [size, profile];
    take("profile", "size", "corner");
  } else if (part === "outlet" || part === "end_outlet") {
    // an outlet is its size only (founder 16.11)
    head = [dsSize, roundWord];
    take("profile", "size", "gutterSize", "shape", "material", "metal", "gauge", "color", "dsStyle");
  } else if (part === "elbow") {
    // «Elbow A · 2×3 · 75°»; A and B are a corrugated one's: a smooth one is bent, a round one has one elbow
    const round = rest.shape === "round" || /^\d+$/.test(rest.style ?? "");
    if (!round && rest.dsStyle !== "plain" && rest.style) title = t(k("elbowStyle"), { style: rest.style });
    const deg = `${rest.angle ?? (round ? (rest.style ?? "") : (p.orderAttrs?.angle ?? ELBOW_DEFAULT_DEG))}°`; // G2: a rect elbow's own angle is in orderAttrs, not the price
    head = [dsSize, roundWord, deg];
    take("size", "shape", "style", "angle");
  } else if (part === "hanger" && rest.hanger) {
    title = word1(`k.${rest.hanger}`) || say("hanger", rest.hanger);
    head = [say("size", rest.size), rest.profile === "half_round" ? profile : ""];
    take("hanger", "size", "profile");
  } else if (part === "screw" && rest.screw) {
    // the metal-to-metal screw is the #8 (the downspout's and the guards'); any other is the company's wood screw: into the wall
    // («Wall Screw») or through a hanger («Screw»). What it is for is said in the description, not in the name
    const wood = !/^8x/i.test(rest.screw);
    title = lineName([word1(!wood ? "screw.zip" : fastens ? "screw.wall" : "screw.fascia"), say("screw", rest.screw)]);
    take("screw");
    note = note || t(wood ? "mod.gutters.view.screwFor.fascia" : "mod.gutters.view.screwFor.zip");
  } else if (part === "rivet" && rest.rivet) {
    // no colour for a rivet (founder 16.11: «не надо цвет выбирать… всё равно их красят»)
    title = t(k("rivetOf"), { n: rest.rivet });
    take("rivet", "color");
  } else if (part === "offset" && rest.lengthIn) {
    head = [dsSize, roundWord, say("lengthIn", rest.lengthIn)];
    take("size", "lengthIn", "shape");
  } else if (part === "flex" || part === "splash_block") {
    // no size in the name (the founder 25.12: «2×3 не надо писать»)
    take("size", "shape");
  } else if (part === "splash_guard") {
    // bent out of the coil: no style, no gutter size — its own size
    head = [t(k("splashSize"))];
    take("profile", "size");
  } else if (part === "rain_chain_adapter") {
    take("profile", "size");
  } else if (part === "leader_head" || part === "conductor_head") {
    head = [dsSize];
    take("size", "shape", "dsStyle");
  } else if (rest.shape && rest.size) {
    head = [dsSize, roundWord];
    take("size", "shape");
  } else if (rest.profile) {
    head = [size, anyStyle ? "" : profile];
    take("profile", "size");
  }
  // the metal's thickness is the gutter's and the coil's only («у даунспота мы не пишем толщину металла»)
  if (part !== "gutter" && !rest.buy) take("gauge");
  // «2×3» already says it is square; «Round» is a word only for a round one (and only where the name has not said it)
  if (rest.shape !== "round" || used.has("shape")) used.add("shape");
  // the finish is said only when it is bare metal (founder 16.11: no «окрашенный»; «mill» — no colour)
  const said = Object.keys(rest)
    .filter((x) => !used.has(x))
    .sort((x, y) => humanRank(x) - humanRank(y) || x.localeCompare(y))
    .map((key) => ({ key, text: key === "dsStyle" ? word1(`st.${rest[key]}`) || say(key, rest[key]) : say(key, rest[key]) }))
    .filter((x) => !!x.text);
  const props = said.map((x) => x.text);
  // what stands before the metal in the human order is the part's size or style
  const styles = said.filter((x) => humanRank(x.key) < humanRank("material")).length;
  if (rest.finish === "mill" && !used.has("material")) props.push(say("finish", "mill"));
  head = head.filter(Boolean);
  const one = (x: string) => x.replace(/[ \t\n]+/g, " ").trim();
  // what a supplier's word does not tell a client (diverter, wire strainer, drain adapter)
  if (part === "diverter" || part === "outlet_screen" || part === "drain_adapter") note = t(k(`note.${part}`));
  // («one» keeps the glued dots: it folds plain spaces only)
  return { title: one(title), short: one([title, ...head].join(" · ")), props: [...head, ...props, ...tail], lead: head.length + styles, ...(note ? { note } : {}) };
}

/** a rectangular elbow's angle when the drawing does not say: the trade's standard (Style A / B are 75°) */
const ELBOW_DEFAULT_DEG = 75;

/** a part's word: the parts' dictionary (the supplier's name, RU = EN), else its code — a guard keeps every engine part in PART_WORDS */
export function partWord(t: Tr, part: string | undefined, key: string): string {
  if (part && PART_WORDS.has(part)) return t(`mod.gutters.pr.p.${part}` as DictKey);
  return part ?? key;
}

/**
 * A part's name in one line — the title and the properties — when the price list has no item for it (PricesScreen
 * «создать», the estimate's line with «нет цены»), the schedules and the PDF: `t` — the app's translator on the page, the
 * CLIENT's language for an estimate line (rule 7). Pure.
 */
export function partName(t: Tr, p: PartQty, fmt: LenFormat = "ftin", opts: { width?: boolean } = {}): string {
  const v = partView(t, p, fmt, opts);
  return lineName([v.title, ...v.props.slice(0, v.lead)], v.props.slice(v.lead));
}

const attrWordOf = (t: Tr, key: string, v: string): string => attrText(t, key, v, "ftin");
/** a metal thickness as a person reads it: «0.027″», «26 ga» */
export const gaugeText = (t: Tr, v: string): string => (v ? attrWordOf(t, "gauge", v) : "");

/** the dictionary group of an enum property's words: «k» is «K-style», «painted» is «Painted» */
const ATTR_WORDS: Record<string, string> = { profile: "p", material: "m", metal: "m", color: "c", finish: "f", shape: "sh", hanger: "k", dsStyle: "st" };
/** a property in inches (a section's length, a stick): feet-inches-sixteenths, as on the drawing */
const ATTR_IN = new Set(["lengthIn", "stickIn"]);

/** a cross-section — one format everywhere (#1916, DS §4.5): «2×3», a round «3″» */
export { sizeText } from "./sizeText";
import { sizeText } from "./sizeText";
import { storyWord } from "./storyWord";

/**
 * A property's value for a person (#1090, #1766): a word where the dictionary has one (the company's own colour stays as
 * it is), ″ after a size, feet-inches for a length, «0.027″» for a thickness, «№42» for a rivet — never «11.875», «.027»
 * or a bare code. `t` — the document's translator (rule 7). `shape` — a round downspout's elbow is its angle.
 */
export function attrText(t: Tr, key: string, v: string, fmt: LenFormat, shape?: string): string {
  if (ATTR_IN.has(key)) {
    const n = Number(v);
    return Number.isFinite(n) ? fmtLen(n, fmt) : v;
  }
  // a screw «10x1.5» as the trade writes it (#1747): «#10 × 1 1/2″» — the gauge, then the length as on the drawing
  if (key === "screw") {
    const m = /^(\d+)x(\d+(?:\.\d+)?)$/i.exec(v);
    return m ? `#${m[1]} × ${fmtLen(Number(m[2]), fmt)}` : v;
  }
  // a size: of the part, of the gutter (an outlet), of a drain pipe; a reducer's «to» — «на 2×3»
  if (key === "size" || key === "gutterSize" || key === "pipe") return sizeText(v);
  if (key === "to") return t("mod.gutters.pr.toSize", { s: sizeText(v) });
  // a bolt «10-24x0.75»: «#10-24 × 3/4″»
  if (key === "bolt") {
    const m = /^(\d+-\d+)x(\d+(?:\.\d+)?)$/i.exec(v);
    return m ? `#${m[1]} × ${fmtLen(Number(m[2]), fmt)}` : v;
  }
  // the metal's thickness (#1766): «.027» → «0.027″», «26ga» → «26 ga», «16oz» → «16 oz»
  if (key === "gauge") {
    if (/^0?\.\d+$/.test(v)) return `${v.startsWith(".") ? "0" : ""}${v}″`;
    const m = /^(\d+)\s*(ga|oz)$/i.exec(v);
    return m ? `${m[1]} ${m[2]!.toLowerCase()}` : v;
  }
  // a rivet's or a shank's number «42» (#1766): «№42» / «#42»
  if (key === "rivet" || key === "shank") return /^\d+$/.test(v) ? t("mod.gutters.pr.numberOf", { n: v }) : v;
  // an elbow's style: a rectangular one by its type «тип A», a round one by its angle «45°»
  if (key === "style") return shape === "round" || /^\d+$/.test(v) ? `${v}°` : t("mod.gutters.pr.typeOf", { s: v });
  const group = key === "buy" ? "buy" : ATTR_WORDS[key];
  if (!group) {
    // a value with a word of its own (#1766): a guard «micromesh», an eave box «open», an anchor «masonry»
    const vk = `mod.gutters.pr.v.${key}.${v}` as DictKey;
    return t(vk) === vk ? v : t(vk);
  }
  const k = (key === "buy" ? `mod.gutters.pr.buy.${v}` : `mod.gutters.attr.${group}.${v}`) as DictKey;
  const w = t(k);
  return w === k ? v : w;
}

/**
 * A part's quantity for a person (#1090): a length in feet as feet-inches-sixteenths (the sum of the engine is decimal, a
 * person reads «73′ 2″», not «73.16666666666667»), a count whole or to two places; the unit is a word of the document.
 */
export function partQty(t: (key: DictKey, params?: Record<string, string | number>) => string, p: Pick<PartQty, "qty" | "unit">, fmt: LenFormat = "ftin"): string {
  const n = Number(p.qty);
  if (!Number.isFinite(n)) return p.qty;
  const uk = `mod.gutters.view.u.${p.unit}` as DictKey;
  const u = t(uk) === uk ? p.unit : t(uk);
  if (p.unit === "ft") return fmtLen(n * 12, fmt);
  return `${Math.round(n * 100) / 100} ${u}`;
}

/* ---------- #4376 (К1, #4370 а): the items made carry the company's markup ---------- */

/** what `makeItems` needs of the store (the core's actions; a test gives its own) */
export interface MakeItemsStore {
  saveCatalogItems: (items: CatalogItem[], opts?: { onlyNew?: boolean }) => GuardedUndo;
  applyCompanyMarkup: (ids?: string[]) => { n: number; undo: GuardedUndo };
  undoTogether: (undos: readonly (GuardedUndo | null | undefined)[]) => GuardedUndo;
}

/**
 * Makes the module's missing items (only the new ones — onlyNew) and puts the materials among them on the company's markup
 * («как у компании», #2437; 15 % unless the company set its own): before, they were made with markup 0 and the client's price
 * was the cost — no profit (the founder's estimate of 13.12, #4370 п.4: «$1.68» was the price list's cost). One «Вернуть» for
 * both. The store's own rule decides what changes (a material with a cost, no markup of its own, and only who sees our costs):
 * a tech, or an item already there, keeps what it has. Labor is never marked up.
 */
export function makeItems(store: MakeItemsStore, items: CatalogItem[]): GuardedUndo {
  const made = store.saveCatalogItems(items, { onlyNew: true });
  const ids = items.filter((it) => it.kind === "material").map((it) => it.id);
  if (!ids.length) return made;
  const mk = store.applyCompanyMarkup(ids);
  // nothing marked up (no right to our costs, nothing new): its undo is no store's — the making's own «Вернуть» alone
  return mk.n ? store.undoTogether([made, mk.undo]) : made;
}
