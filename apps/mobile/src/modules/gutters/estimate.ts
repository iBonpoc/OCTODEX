/**
 * The Gutters module's estimate lines from a measurement (docs/specs/33-gutters-estimate.md П23, M8a; stub S5g). Pure.
 *
 * Lines of the core's estimate (CustomLine), one per price-list item (`matchKey`): what the client pays for (the engine's
 * estimate and both parts), in the engine's section order, labor last on its own lines (founder О4). The price is the
 * company's item's (M7d, whole cents); no item → price 0 and `noPrice` (never a silent $0 — the screen says «нет цены»).
 *
 * Each module line carries `source` — what the module wrote: its key, section, quantity, price, name and unit. It is
 * the company's, not the client's: the core's clientDoc drops it before anything leaves the app for the client, the stored document keeps it and the server's page cuts it (C4, П23.7). «Обновить
 * смету» (resyncLines) tells a hand change by comparing the line with its `source`, not by a flag: an older app
 * version that knows nothing of `source` keeps it on edits (lines are spread) and its hand changes are still seen.
 * A line without `source` (typed by hand, or re-picked from the price list on an old phone) is the person's own: never
 * changed, never removed; a part whose price-list item such a line already uses is not added again.
 */
import { dec, jobLineQty, lineTotal, wholeFt, type CustomLine, type LineSource as CoreLineSource, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry } from "@/data/types";
import { catalogUnitCost, catalogUnitPrice } from "@/features/estimateDoc";
import { bandKeyOf, findPriced, madeUpCost, matchKey, partCost, pricedWork, priceFromOtherDegree, pricedByColour, VARIANT_ATTR } from "./prices";
import { colourOf, underColours, type ColourRules, type Colours } from "./colourLines";
import { uuidV5 } from "./uuid5";
import { wholeFeet } from "./settings";
import { countable, OPEN_COLOR, openInPart, openInSize } from "./canvas/undecided";
import { mergedInto, resolveMerged } from "@/features/catalogMatch";
import { canHide, hiddenAtZero } from "@/features/estimateRows";

/** the engine's sections in the order the estimate shows them; labor last (О4) */
export const SECTION_ORDER = ["gutter", "corners_caps", "fasteners", "downspouts", "adapters", "ds_bottom", "guards", "consumables", "labor"] as const;
/** a section the module does not know yet (a newer engine) goes right before labor: labor stays last (О4) */
export const sectionAt = (s: string) => {
  const i = (SECTION_ORDER as readonly string[]).indexOf(s);
  return i < 0 ? SECTION_ORDER.length - 1.5 : i;
};

/** what the module wrote into a line (П23.1): the base for telling a hand change at the next update */
export interface LineSource extends CoreLineSource {
  module: "gutters";
  /** matchKey of the part: one line per price-list item */
  key: string;
  section: string;
  /** the quantity the module wrote (decimal text) */
  qty: string;
  /** the gutter parts rule's version the quantity was computed with (#1165, GUTTER_PARTS_VERSION): an older one says «расчёт изменился» */
  engineVersion?: string;
  /** the client price per unit the module wrote, cents */
  priceCents: number;
  name: string;
  /** #4495: the line's description the module wrote — what the «Materials» appendix used to add (an end cap's «1 left + 1 right», a
   *  downspout's «3 × 10′ lengths»), in the client's language; none — the module wrote none */
  description?: string;
  unit: string;
  /** no price: no item in the price list, or its price is broken, or a $0 sample price — price 0 until someone sets it */
  noPrice?: true;
  /** #5571: the line is hidden at $0 and the list has a price for it (`keptFree`) */
  free?: true;
  /** the item's price is a TEST one (rule 9): the check before sending says so (C5) */
  testPrice?: true;
  /** #5314: not chosen yet, the price waits for it («profile», «size», «kind») — a line with it is never sent, whatever price stands in it */
  open?: string[];
  /** gone from the measurement, kept because someone changed it by hand */
  gone?: true;
  /** #5457: the price is what stood in the line of version 18 (the removal by the storey): the price list never changes it, by itself or by a press.
   *  `priceCents` is what version 18 wrote, so an untouched line is still an untouched one. An older app does not read it */
  held?: true;
  /** the measurement revision the line was made from (M8b) */
  revisionId?: string;
  /** the measurement the line was made from (M8b): «Обновить смету» of that measurement finds its lines by it */
  measurementId?: string;
  /** when «Смета» / «Обновить смету» wrote it (ISO): the measurement's newest estimate is the one written last (review M8b №3) */
  at?: string;
  /** #2227 (§11.4, review #2249 №2): the line was made on an old per-colour item, merged since; its name stays the one the draft
   *  was written with, at every «Обновить смету» (the PDF of the draft does not change) */
  keepName?: true;
  /** #5314: the drawing's gutters and downspouts (ids) this line was counted from while its choice was open: its decisions go where they go */
  els?: string[];
  /** #5314: the line is of `els` alone — the rest of the drawing's part of this key is another line's (or nobody's) */
  only?: true;
  /** #5314: with `els` — the line was the part's own before it took these gutters in (not a line that waited and met plain feet later): the
   *  person's «на выбор», price and name of the part stay with it when its plain feet go and come back */
  own?: true;
  /** #5457: the one «Old gutter system removal» of the option, when several measurements take something off: the line's name for each (`n`), by
   *  measurement (removalLine.ts); `s` — always 1 now, its highest storey in version 18 (an older app reads it) */
  removal?: Record<string, { s: number; n: string }>;
  /** the line of such a service was the person's own, ordinary one: what it said then — it is that again once nothing in the drawings needs it */
  was?: { name: string; quantity: string; unit: string; group: CustomLine["group"]; unitPriceCents: number; description?: string; catalogItemId?: string; sectionId?: string; mark?: true };
  /** #5314: the price and the name a person gave the line — theirs still when an answer makes the list's the same */
  by?: { p?: number; n?: string };
  /** #5461: the line's cost is the price list's, written by the module — never the sum: `source` goes to people who do not see costs (`storedDoc`).
   *  Typing a cost takes the mark off (`applyPatch`): that one is the person's */
  listed?: true;
  /** #5407: the number of pieces a person typed into the line — theirs still when the drawing comes to the same number. Another number in the line is a new word:
   *  typed, or the drawing's own given back (then the line follows the drawing again) */
  typed?: string;
}
export type ModuleLine = Omit<CustomLine, "source"> & { source?: LineSource };

/** #5457: the key of the one service «Old gutter system removal», of a storey (version 18) or of none */
export const isRemovalKey = (key: unknown): boolean => typeof key === "string" && key.split("|").includes("work=system_removal");

const isOurs = (l: ModuleLine): l is ModuleLine & { source: LineSource } => !!l.source && l.source.module === "gutters" && typeof l.source.key === "string";

/**
 * Feet to bill, whole and up since version 18 (#5457, the founder 26.12: «нужно округлять в большую сторону… они не продают в инчах»): the line's sum, 83′ 4″ →
 * 84 ft, of the material and of the work alike. A line of an older `version` — as it was: four places, half up — the estimate's quantity is numeric(14,4), the engine's and the server's own
 * rounding (`jobLineQty`). The client sees the length as on the drawing, within 1/16″ (founder 11.11, release plan §8.1 п.3,
 * G-15, #817): 40′ 5″ = 40.4167 ft (it was 40.42 — 40′ 5 1/16″). Each and pounds are whole already.
 */
export const billQty = (q: string, unit: string, version?: unknown) => (unit !== "ft" ? dec(q).toString() : wholeFeet(version) ? wholeFt(q).toString() : jobLineQty(q));

/**
 * The module's lines for the parts of one measurement: one per item (the same item's parts add up — end caps left and
 * right), in section order. `name(p)` — the part's name in the app's language when no item has one; `uid()` — new ids.
 */
export function linesFromParts(parts: readonly PartQty[], catalog: readonly CatalogItem[], ...rest: LinesRest): ModuleLine[] {
  return linesOfAll(pricedWork(parts, catalog), catalog, ...rest);
}
type LinesRest = Parameters<typeof linesOfAll> extends [unknown, unknown, ...infer R] ? R : never;
/** …with every part counted, whatever the price list has (a count of the drawing: `drawingCount.ts`) */
export function linesOfAll(parts: readonly PartQty[], catalog: readonly CatalogItem[], name: (p: PartQty) => string, uid: () => string, revisionId?: string, measurementId?: string, at?: string, engineVersion?: string, describe?: LineDescribe, autoNamed?: AutoNamed, /** the drawing's own feet, not rounded: only to count with (`DrawingCount`) */ asDrawn = false): ModuleLine[] {
  const byKey = new Map<string, { part: PartQty; qty: ReturnType<typeof dec>; members: PartQty[] }>();
  for (const p of countable(parts)) {
    if (p.use === "purchase") continue; // the supplier order's (stage 2), never the client's price
    const key = matchKey(p);
    const was = byKey.get(key);
    if (was) {
      was.qty = was.qty.add(p.qty);
      was.members.push(p);
    } else byKey.set(key, { part: p, qty: dec(p.qty), members: [p] });
  }
  const rows = [...byKey.entries()].sort(([, a], [, b]) => sectionAt(a.part.section) - sectionAt(b.part.section));
  return rows.map(([key, { part, qty, members }]) => {
    // #2227: the item without a colour (the line's variant is the colour) — or, before the transition, the same colour's own
    const { it, variant } = findPriced(catalog, part);
    const quantity = billQty(qty.toString(), part.unit, asDrawn ? 0 : engineVersion);
    // the core's price and cost of an item (a material: cost × supplier tax × markup) — as a line picked from the list
    const listPrice = it ? catalogUnitPrice(it) : undefined;
    const valid = listPrice !== undefined && Number.isSafeInteger(listPrice) && listPrice >= 0;
    const priceCents = valid ? listPrice : 0;
    // never a silent $0 (П23.1): no item, a broken price, or a $0 sample price is «нет цены»; a real $0 is the company's choice
    const noPrice = !it || !valid || (priceCents === 0 && !!it.placeholder);
    // a price borrowed from another degree's elbow (§2.7) keeps the part's own name: the client never reads «45°» on a 75° elbow
    // #2227: an item for every colour — the part's own name, colour included (the client reads «… · White»)
    // #4468 (rule 7): an item named by the module («создать» names it in the APP's language) — the part's name in the client's
    const lineName = it && !variant && !priceFromOtherDegree(catalog, part) && !autoNamed?.(it, part) ? it.name : name(part);
    // #5314: the colour alone is open — the item for every colour prices it; a company with a price for each colour has none until it is chosen
    const open = openInPart(part).length ? openInPart(part) : noPrice && pricedByColour(catalog, part) ? ["color"] : [];
    const cost = partCost(catalog, part, it, parts);
    const description = openInPart(part).length ? undefined : describe?.(members, parts) || undefined;
    return {
      id: uid(),
      name: lineName,
      ...(description ? { description } : {}),
      group: part.kind === "labor" ? "labor" : it?.kind === "service" ? "service" : "material",
      quantity,
      unit: part.unit,
      unitPriceCents: priceCents,
      ...(cost !== undefined ? { unitCostCents: cost } : {}),
      ...(it ? { catalogItemId: it.id } : {}),
      source: {
        module: "gutters", key, section: part.section, qty: quantity, priceCents, name: lineName, ...(description ? { description } : {}), unit: part.unit,
        ...(variant ? { variant } : {}),
        ...(noPrice ? { noPrice: true as const } : {}), ...(open.length ? { open } : {}), ...(it?.placeholder ? { testPrice: true as const } : {}), ...(revisionId ? { revisionId } : {}), ...(measurementId ? { measurementId } : {}), ...(at ? { at } : {}), ...(engineVersion ? { engineVersion } : {}), ...(cost !== undefined ? { listed: true as const } : {}),
      },
    };
  });
}

/** #4468: the item's name is the one the module gives this part (in any language, any length format) — not a person's own */
export type AutoNamed = (it: CatalogItem, part: PartQty) => boolean;

/** #4495: a line's description from the parts it adds up (`members`) and the measurement's whole list (`all`: the sticks to buy are there) */
export type LineDescribe = (members: readonly PartQty[], all: readonly PartQty[]) => string | undefined;

/**
 * The measurement card's «Итого по замеру» (#4133): the estimate's own lines from the same parts (`linesFromParts`), summed by the
 * engine (rule 8) — never sample rates. A part with no price in the company's list («нет цены» in the estimate) is not in the sum;
 * `noPrice` counts those lines. Was `listPreview` with sample rates: the card said $310.58 while the estimate came out $0.00.
 */
export function measurementTotal(parts: readonly PartQty[], catalog: readonly CatalogItem[]): { totalCents: number; noPrice: number; /** #5314: the lines whose price waits for a choice; none — not said */ open?: number; lines: number } {
  const lines = linesFromParts(parts, catalog, () => "", () => "");
  return { totalCents: lines.reduce((s, l) => s + lineTotal(l), 0), noPrice: lines.filter((l) => l.source?.noPrice && !l.source.open).length, ...(lines.some((l) => l.source?.open) ? { open: lines.filter((l) => l.source?.open).length } : {}), lines: lines.length };
}

/** what a person changed in a module line since the module wrote it; a quantity that is not a number counts as changed
 *  (an update never fails on one odd line, and never overwrites it) */
const handQty = (own: unknown, now: unknown): boolean => {
  try {
    return !dec(String(now)).eq(dec(String(own)));
  } catch {
    return true;
  }
};
/** counted by pieces, not by feet */
const byPiece = (key: string) => !key.startsWith("ft|");
const stillTyped = (l: ModuleLine & { source: LineSource }) => l.source.typed !== undefined && !handQty(l.source.typed, l.quantity);
/** #5407: a number of pieces typed into the line of a chosen part is the line's: whatever gutters come into it or leave, in any order, it stays */
export const typedPieces = (l: ModuleLine & { source: LineSource }): string | undefined => (byPiece(l.source.key) && !openKey(l.source.key) && handChanges(l).qty && !byWindow(l) ? String(l.quantity) : undefined);
/** …but one the window «Изменить» wrote (#5517) is the module's: it follows the drawing once that says the same */
const byWindow = (l: ModuleLine & { source: LineSource }) => l.source.linked !== undefined && !handQty(l.source.linked.qty, l.quantity);
export function handChanges(l: ModuleLine & { source: LineSource }) {
  return {
    qty: handQty(l.source.qty, l.quantity) || stillTyped(l),
    price: l.unitPriceCents !== l.source.priceCents,
    name: l.name !== l.source.name,
    // #4495: the description is the module's when it is the one the module wrote (none written — none there)
    desc: (l.description ?? "") !== (l.source.description ?? ""),
    // what the module never sets: an add-on, another unit or group
    other: !!l.optional || (l.source.unit !== undefined && l.unit !== l.source.unit),
  };
}
/** #5457: its price is of version 18 */
const isHeld18 = (l: { unitPriceCents: number; source?: unknown }): boolean => !!(l.source as Partial<LineSource> | undefined)?.held && l.unitPriceCents > 0;
/** #5590: the line is the expense the person put in the place of the module's (`source.expense`), not replaced since: its item, price, cost, name and
 *  description are theirs — at $0, as the module's line was, the price alone does not say so. Only the quantity is the drawing's */
export const isPut = (l: { catalogItemId?: string; source?: unknown }): boolean => {
  const put = (l.source as Partial<LineSource> | undefined)?.expense;
  return !!put && put === l.catalogItemId;
};
/** the price is nobody's to change but the person's: of version 18 (#5457), or of an expense they put here (#5590) */
export const isHeld = (l: { unitPriceCents: number; catalogItemId?: string; source?: unknown }): boolean => isHeld18(l) || isPut(l);
/** a person changed something in the line */
export const touched = (l: ModuleLine & { source: LineSource }) => isPut(l) || Object.values(handChanges(l)).some(Boolean);

/* ---------- #5314: a line that waited for a choice — counted anew from the drawing and the person's decisions ---------- */
const keyParts = (key: string) => {
  const [unit, ...ps] = key.split("|");
  const at: Record<string, string> = {};
  for (const p of ps) at[p.slice(0, p.indexOf("="))] = p.slice(p.indexOf("=") + 1);
  return { unit, at };
};
/** the properties of a line's key that an answer may change; none — nothing was open in it */
function freeOf(at: Readonly<Record<string, string>>): Set<string> {
  // (an older build wrote an open size as the bare word, with no list of what waits: its size at least)
  const open = [...openInSize(at.size), ...openInSize(at.gutterSize), ...(at.size === OPEN_COLOR || at.gutterSize === OPEN_COLOR ? ["size"] : [])];
  const free = new Set<string>();
  if (open.length) for (const k of ["size", "gutterSize", "gauge"]) free.add(k);
  if (open.includes("profile")) free.add("profile");
  if (open.includes("kind")) for (const k of ["shape", "dsStyle"]) free.add(k);
  if (at.color === OPEN_COLOR) for (const k of ["color", "finish"]) free.add(k);
  return free;
}
export const openKey = (key: string) => freeOf(keyParts(key).at).size > 0;
/** an estimate line of this module written while its choice was open */
export const waitedForChoice = (l: { source?: unknown }): boolean => {
  const s = l.source as Partial<LineSource> | undefined;
  return s?.module === "gutters" && typeof s.key === "string" && openKey(s.key);
};
type Ours = ModuleLine & { source: LineSource };
type Dec = ReturnType<typeof dec>;
const num = (q: CustomLine["quantity"]): Dec | undefined => {
  try {
    return dec(String(q));
  } catch {
    return undefined;
  }
};
const sumOf = (xs: readonly (Dec | undefined)[]): Dec | undefined => xs.reduce<Dec | undefined>((a, x) => (a && x ? a.add(x) : undefined), dec(0));

/** #5314: a quantity set by hand gave way to the drawing's — for the toast */
export interface Recounted { was: string; now: string; unit: string }

/**
 * The drawing as the count of an estimate with open choices reads it (#5314): its gutters and downspouts by id — a line written while a choice
 * was open is of THESE (`source.els`), and they keep their ids when the choice is made — and the count without some of them: what a group of
 * them adds to a part is the difference (the feet — exactly; a fitting — what the job needs more with them).
 */
export interface DrawingCount {
  runs: readonly string[];
  downspouts: readonly string[];
  /** the ones a choice is open in now */
  open: readonly string[];
  /** key → quantity of the drawing without these gutters (their downspouts go with them) and downspouts; [] — the whole drawing */
  without: (ids: readonly string[]) => ReadonlyMap<string, string>;
  /** the chosen colour of each gutter and downspout (#5624) */
  colours?: Colours;
}
/** a line of the estimate a person deleted (or wrote) while its choice was open: its key then and the drawing's lines it was of */
export interface Pin { k: string; e: string[]; /** the line itself (its id, a line of these alone, the part's own line): an older build that rewrites the line's source keeps none of it */ i?: string; o?: true; w?: true }
/** a quantity typed by hand: of the line made of exactly these (`c` — what it is of, `compOf`) */
export interface HandQty { c: string; e: string[]; q: string; /** the plain part of this key is in the line too */ k?: string }
/** what the estimate remembers besides its lines (the module's section, `deletedLines.ts`): the parts a person deleted (#536) and, of the lines
 *  that waited for a choice, the deleted ones and the hand quantities */
export interface LotMemo { is: (key: string) => boolean; gone: readonly Pin[]; hq: readonly HandQty[]; /** the colours the gutters and downspouts were counted in (#5624); none — not known */ colours?: Colours }
const NO_MEMO: LotMemo = { is: () => false, gone: [], hq: [] };

/** what an answer changes in a key: the rest of it says which part of the job the line is */
const ANSWERED = new Set(["size", "gutterSize", "gauge", "profile", "shape", "dsStyle", "color", "finish"]);
const stableOf = (key: string) => {
  const { unit, at } = keyParts(key);
  return [unit, ...Object.keys(at).filter((k) => !ANSWERED.has(k)).sort().map((k) => `${k}=${at[k]}`)].join("|");
};
/** which part of the job a key is of, whatever was answered */
export const kindOfKey = (key: string) => {
  const { unit, at } = keyParts(key);
  return `${unit}|${at.part ?? ""}|${at.work ?? ""}`;
};
/** what a hand quantity is of: these lines of the drawing as this part of the job — with the rest of its key (`plain`), of that key alone */
const compOf = (key: string, els: readonly string[], plain: boolean) => `${plain && !openKey(key) ? key : stableOf(key)}#${[...els].sort().join(",")}`;
export const elsOf = (l: { source: LineSource }): string[] => (Array.isArray(l.source.els) ? l.source.els.filter((x): x is string => typeof x === "string") : []);

/** the person's decisions a line carries — they go with its gutters wherever an answer takes them; two lines of one part with the same
 *  decisions are one line, with different ones they stay apart (never joined silently: an extra and an obligatory one, two hand prices) */
interface Sig { o: boolean; /** hidden from the client at $0 (#5571): never joined with a line he sees — its price would bill the hidden part, or it would give the seen one for free */ h: boolean; p: number | null; n: string | null; d: string | null; /** the expense the person put here (#5590), whole: never joined with a line of the list, nor with another expense */ x: string | null; /** an extra the client took (it is in the sum), and another unit than the module's (#5624) */ s: boolean; u: string | null }
const PLAIN_SIG: Sig = { o: false, h: false, p: null, n: null, d: null, x: null, s: false, u: null };
const sigText = (s: Sig) => JSON.stringify([s.o, s.h, s.p, s.n, s.d, s.x, s.s, s.u]);
function sigOf(l: Ours): Sig {
  const ch = handChanges(l);
  const by = l.source.by;
  return {
    o: !!l.optional,
    h: hiddenAtZero(l),
    // a hand price that happens to be the list's after an answer is still the person's (`by`)
    p: ch.price || (typeof by?.p === "number" && by.p === l.unitPriceCents) ? l.unitPriceCents : null,
    n: ch.name || (typeof by?.n === "string" && by.n === l.name) ? l.name : null,
    d: ch.desc ? l.description ?? "" : null,
    x: isPut(l) ? JSON.stringify([l.catalogItemId, l.unitPriceCents, l.unitCostCents ?? null, l.name, l.description ?? ""]) : null,
    s: !!l.optional && !!l.selected,
    u: l.source.unit !== undefined && l.unit !== l.source.unit ? l.unit : null,
  };
}

/**
 * #5461 (founder: «вписанное руками остаётся» — the cost too): the line's cost is the list's, not a person's: none yet, marked so by the module, or
 * (a line of an older build has no mark) the very sum the item costs now or cost before (`costHistory`, as much of it as is on this phone).
 * Any other is the person's.
 */
export function costOfList(l: ModuleLine, n: ModuleLine, catalog: readonly CatalogItem[], history: readonly CostHistoryEntry[] = []): boolean {
  if (l.unitCostCents === undefined || l.source?.listed || l.unitCostCents === n.unitCostCents || madeUpCost(catalog, l)) return true;
  const it = l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId) : undefined;
  if (!it) return false;
  return catalogUnitCost(it) === l.unitCostCents
    || history.some((h) => h.itemId === it.id && h.costCents !== undefined && catalogUnitCost({ ...it, costCents: h.costCents, vendorTaxBps: h.vendorTaxBps ?? it.vendorTaxBps }) === l.unitCostCents);
}
/** the mark of the cost that stands in the line now */
export function markCosted(l: ModuleLine, on: boolean) {
  if (!l.source) return;
  const { listed: _c, ...src } = l.source;
  l.source = on ? { ...src, listed: true } : src;
}

/** #5571: carries the mark «the person put this expense here» (`source.expense`) over to the source a count writes anew; while the line is on that item it
 *  is the person's (`isPut`), on another one the mark says nothing */
export const putExpense = (l: Pick<ModuleLine, "source">) => (l.source?.expense ? { expense: l.source.expense } : {});

/** (`waits` — the drawing has something to choose yet: by another order of the answers it would not have come to this number now. Where nothing waits the mark is
 *  only carried: a number the drawing has come to is the drawing's there, as ever) */
const typedMark = (l: Ours, waits: boolean) => {
  const q = waits ? typedPieces(l) : l.source.typed !== undefined && stillTyped(l) ? l.source.typed : undefined;
  return q === undefined ? {} : { typed: q };
};
/** the source of a line the person put here (#5590): the count of now, the price and the cost not the list's; it waits for no choice */
function asPut(now: LineSource, l: Ours): LineSource {
  const { noPrice: _n, testPrice: _t, variant: _v, listed: _c, free: _f, open: _o, ...src } = now;
  return { ...src, priceCents: l.source.priceCents, ...(l.source.listed ? { listed: true as const } : {}), ...putExpense(l) };
}

/** the item's price is the line's: its cost and link too — or none, when the item is gone from the list (review M8a №8) */
function takeItem(out: ModuleLine, l: ModuleLine, n: ModuleLine, catalog: readonly CatalogItem[], history: readonly CostHistoryEntry[]) {
  const ours = costOfList(l, n, catalog, history);
  markCosted(out, ours && (n.unitCostCents !== undefined || !!l.source?.listed));
  if (!ours) out.unitCostCents = l.unitCostCents;
  else if (n.unitCostCents !== undefined) out.unitCostCents = n.unitCostCents;
  // #5146: the item has no known cost — one a person typed into the line stays (a line on no item has no other); an older build's
  // made-up one goes, and so does the cost of an item the line is no longer on
  else if ((l.catalogItemId && n.catalogItemId !== l.catalogItemId) || madeUpCost(catalog, l)) delete out.unitCostCents;
  if (n.catalogItemId) out.catalogItemId = n.catalogItemId;
  else delete out.catalogItemId;
}

/**
 * #5571: a line hidden from the client at $0 stays at $0 when the list has a price for it now (the rule of a template's line, #5516): with a price he would see
 * it, and nobody asked for that. All else is of now — the choice made, the item, its cost: the line waits for nothing. Shown again, it takes the price at the
 * next count (`priceCents` 0 — $0 is not a person's price); till then it is «нет цены» and never sent at $0 (`free`)
 */
export function keptFree<L extends CustomLine | ModuleLine>(l: L): L {
  if (!hiddenAtZero(l) || canHide(l)) return l;
  return { ...l, unitPriceCents: 0, ...(l.source ? { source: { ...(l.source as LineSource), priceCents: 0, free: true as const } } : {}) };
}

/** the namespace of the ids of the parts a line is divided into (two phones that answer the same make the same line) — fixed, never change it */
const PART_NS = "6d0c1f5e-52a7-5b1c-9c55-0a4f2e8b7d31";

/** #5624: how a line is put under the word of another colour (`underColours`): what a person wrote stays. `taken` — every id of the option */
function colourRules(mine: ColourRules["mine"], catalog: readonly CatalogItem[], taken: ReadonlySet<string>): ColourRules {
  const ids = new Set(taken);
  return {
    mine,
    alike: (a, b) => sigText(sigOf(a)) === sigText(sigOf(b)),
    partId: (l, key) => {
      for (let i = 0; ; i++) {
        const id = uuidV5(PART_NS, `${l.id}:${key}${i ? `:${i}` : ""}`);
        if (!ids.has(id)) return ids.add(id), id;
      }
    },
    under: (l, n) => {
      const { keepName: _k, variant: _v, ...src } = l.source;
      const key = n.source.key;
      if (isPut(l)) return { ...l, source: { ...src, key } };
      const was = catalog.find((c) => c.id === l.catalogItemId), it = was && (resolveMerged(catalog, was)?.item ?? was);
      // a list of before has an item a colour: the item is the new colour's, and its price, if it is another, never takes the line's place — from now on
      // that one stands as a typed price
      const colour = was?.attributes?.[VARIANT_ATTR]?.trim().toLowerCase();
      const item = colour && colour === colourOf(l.source.key)?.toLowerCase() && n.catalogItemId ? { catalogItemId: n.catalogItemId } : {};
      const other = l.unitPriceCents > 0 && l.unitPriceCents === l.source.priceCents && n.unitPriceCents !== l.unitPriceCents && l.catalogItemId !== n.catalogItemId && !(it && (it.id === n.catalogItemId || catalogUnitPrice(it) === n.unitPriceCents));
      return { ...l, ...item, name: l.name === l.source.name ? n.name : l.name, source: { ...src, key, name: n.source.name, ...(n.source.variant ? { variant: n.source.variant } : {}), ...(other ? { priceCents: n.unitPriceCents } : {}) } };
    },
  };
}

export interface Settled {
  /** an old line's id → what stands in its place (itself, its parts, or nothing); not there — not this count's */
  lines: Map<string, Ours[]>;
  /** new lines of the parts counted here */
  extra: Ours[];
  /** the keys counted here: the update's other rule leaves them alone */
  keys: Set<string>;
  /** left out as deleted by a person: the parts (#536) … */
  dropped: Set<string>;
  /** … and, of the lines that waited, the deleted ones as they are now, with their quantity (`cut`) */
  gone: Pin[];
  cut: { key: string; qty: string }[];
  hq: HandQty[];
  recounted: Recounted[];
}

/**
 * #5314: the lines that waited for a choice, counted ANEW (spec 89 §6) — from the drawing and the person's decisions, never from what the
 * estimate said before, so the order of the answers and the number of updates do not matter:
 * - a line written while its choice was open is of the drawing's gutters and downspouts it was counted from (`source.els`); what they add to
 *   each part now is the drawing's count without them (`d.without`), so the parts always add up to the drawing;
 * - each of those quantities carries its line's decisions — «на выбор», a hand price, an own name, deleted; of one part, equal decisions are
 *   one line and different ones stay apart;
 * - a hand quantity is of the line made of exactly those gutters: one answer for the whole line keeps it, a line divided or joined counts by
 *   the drawing (`recounted`) — and has it again once they are one line again;
 * - a line stays itself (its id, its place) while its gutters stay together; a part that leaves it gets an id of its own, never a taken one.
 * `taken` — every id of the option. Pure.
 * `asSigned` (the supplier's order): no line is counted anew but the ones that waited, so a gutter answered into a part that has a line is still
 * the waiting line's — its feet are bought with that line, never lost; of gutters that are the same part either may be it.
 */
export function settleLots(old: readonly Ours[], next: readonly Ours[], d: DrawingCount | undefined, catalog: readonly CatalogItem[] = [], memo: LotMemo = NO_MEMO, taken: Iterable<string> = [], /** the supplier's order: the other lines stay as signed, whatever the drawing says now */ asSigned = false, history: readonly CostHistoryEntry[] = []): Settled {
  const out: Settled = { lines: new Map(), extra: [], keys: new Set(), dropped: new Set(), gone: [], cut: [], hq: [], recounted: [] };
  const all = new Set([...(d?.runs ?? []), ...(d?.downspouts ?? [])]);
  const here = (xs: readonly string[]) => xs.filter((x) => all.has(x));
  const now = new Map(next.map((l) => [l.source.key, l]));
  // a second line of one part is the person's own (a copy): never counted, never removed
  const first = new Set<string>();
  // (the part's own line is one, whatever gutters have joined it since; and a copy of a line of some gutters is one still when they have joined another, #5624)
  const partOf = (l: Ours) => `${l.source.key}#${l.source.only ? `1#${elsOf(l).sort().join(",")}` : 0}`;
  const joined = (l: Ours) => !!l.source.only && elsOf(l).length > 0 && old.some((x) => x !== l && !x.source.gone && x.source.key === l.source.key && (!x.source.only || elsOf(x).length > elsOf(l).length) && elsOf(l).every((e) => elsOf(x).includes(e)));
  const live = old.filter((l) => !l.source.gone && !joined(l) && !first.has(partOf(l)) && !!first.add(partOf(l)));
  /** who holds the drawing's lines: the estimate's lines (`row`) and the ones a person deleted */
  interface Holder { id: string; key: string; els: Set<string>; row?: Ours }
  const holders: Holder[] = [];
  const held = new Set<string>();
  /** … and as which part of the job (a gutter's end caps may have a line of their own while its feet have none) */
  const heldAs = new Set<string>();
  const hold = (key: string, els: readonly string[]) => {
    for (const e of els) held.add(e), heldAs.add(`${kindOfKey(key)}#${e}`);
  };
  for (const l of live) {
    const els = here(elsOf(l));
    if (els.length) holders.push({ id: l.id, key: l.source.key, els: new Set(els), row: l });
    hold(l.source.key, els);
  }
  const dead = memo.gone.map((g) => ({ g, els: here(g.e) })).filter((x) => x.els.length);
  for (const [i, x] of dead.entries()) {
    holders.push({ id: `gone:${i}`, key: x.g.k, els: new Set(x.els) });
    hold(x.g.k, x.els);
  }
  // a line written before the estimate kept its gutters (an older build of this one): the open ones nobody holds are its own
  const free = (d?.open ?? []).filter((e) => all.has(e));
  const theirs = new Set<string>();
  const lost = live.filter((l) => openKey(l.source.key) && !Array.isArray(l.source.els));
  // … and, written over by such a build and answered since, the answered ones — only where that is the one reading of the estimate (the
  // sixth review): a gutter whose part has a line of its own, or one a person deleted, is never such a line's; and the line's feet must
  // be exactly theirs. No one reading — the decisions go nowhere: the line is of a part the measurement has no more («нет в замере»),
  // and the plain lines stay as they are
  if (d && lost.length) {
    const full = d.without([]);
    // what each gutter and downspout adds to each part, one by one in the drawing's own order (downspouts first, as below)
    const adds = new Map<string, Map<string, Dec>>();
    {
      const gutters = new Set(d.runs);
      const away: string[] = [];
      let before = full;
      for (const e of [...[...all].filter((x) => !gutters.has(x)).sort(), ...[...all].filter((x) => gutters.has(x)).sort()]) {
        away.push(e);
        const after = d.without([...away].sort());
        const m = new Map<string, Dec>();
        for (const k of now.keys()) {
          const q = (num(before.get(k) ?? "0") ?? dec(0)).sub(num(after.get(k) ?? "0") ?? dec(0));
          if (q.gt(0)) m.set(k, q);
        }
        adds.set(e, m);
        before = after;
      }
    }
    const less = (ids: readonly string[], kind: string) => ids.reduce((a, e) => [...(adds.get(e) ?? [])].reduce((x, [k, q]) => (kindOfKey(k) === kind ? x.add(q) : x), a), dec(0));
    // (the open ones that add to the line's own part of the job: a downspout's line is not of the gutters)
    const freeOfKind = (kind: string) => free.filter((e) => !heldAs.has(`${kind}#${e}`) && [...(adds.get(e)?.keys() ?? [])].some((k) => kindOfKey(k) === kind));
    for (const l of lost) {
      const mine = freeOfKind(kindOfKey(l.source.key));
      if (mine.length) holders.push({ id: l.id, key: l.source.key, els: new Set(mine), row: l });
    }
    const hasLine = (key: string) => old.some((l) => l.source.key === key && (!l.source.gone || touched(l)));
    const openNow = new Set(d.open ?? []);
    const answered = [...all].filter((e) => !openNow.has(e)).sort();
    const claims = new Map<string, Set<string>>();
    const given = new Set<string>();
    for (const l of lost) {
      const kind = kindOfKey(l.source.key);
      const want = num(l.source.qty);
      // the line's feet are rounded, the drawing's are not (#5457)
      const isWant = (q: Dec) => !!want && num(billQty(q.toString(), keyParts(l.source.key).unit ?? "", l.source.engineVersion))?.eq(want) === true;
      if (!want || isWant(less(freeOfKind(kind), kind))) continue;
      // the answered gutters that add to this part of the job — every part of it they add to being nobody's
      const partsOf = (e: string) => [...(adds.get(e)?.keys() ?? [])].filter((k) => kindOfKey(k) === kind);
      const fits = (xs: readonly string[]) => isWant(less([...freeOfKind(kind), ...xs], kind));
      const read = (mayBe: readonly string[], anyAlike: boolean): string[] => {
        if (!mayBe.length) return [];
        const one = mayBe.filter((e) => fits([e]));
        const alike = anyAlike && one.length > 1 && one.every((e) => partsOf(e).join() === partsOf(one[0]!).join());
        // (of the alike, one no other line has)
        const free1 = alike ? one.find((e) => !given.has(`${kind}#${e}`)) : one[0];
        return fits(mayBe) ? [...mayBe] : (one.length === 1 || alike) && free1 ? [free1] : [];
      };
      const mine = answered.filter((e) => !heldAs.has(`${kind}#${e}`) && partsOf(e).length > 0 && partsOf(e).every((k) => !memo.is(k)));
      const strict = read(mine.filter((e) => partsOf(e).every((k) => !hasLine(k))), asSigned);
      // (as signed: a part whose lines have all its feet already is not short of a gutter — the line's gutter is of a part that is)
      const short = (k: string) => old.filter((x) => x.source.key === k && !x.source.gone).reduce((q, x) => q.add(num(x.source.qty) ?? dec(0)), dec(0)).lt(num(full.get(k) ?? "0") ?? dec(0));
      const pick = strict.length || !asSigned ? strict : read(mine.filter((e) => partsOf(e).every(short)), true);
      if (pick.length) claims.set(l.id, new Set(pick));
      for (const e of pick) given.add(`${kind}#${e}`);
    }
    // two lines after the same gutter: neither reading is the one
    const asked = new Map<string, number>();
    for (const [id, c] of claims) for (const e of c) asked.set(`${kindOfKey(lost.find((l) => l.id === id)!.source.key)}#${e}`, (asked.get(`${kindOfKey(lost.find((l) => l.id === id)!.source.key)}#${e}`) ?? 0) + 1);
    for (const l of lost) {
      const c = claims.get(l.id);
      if (!c || [...c].some((e) => (asked.get(`${kindOfKey(l.source.key)}#${e}`) ?? 0) > 1)) continue;
      const h = holders.find((x) => x.row === l);
      if (h) for (const e of c) h.els.add(e);
      else holders.push({ id: l.id, key: l.source.key, els: new Set(c), row: l });
      for (const e of c) theirs.add(e);
    }
  }
  const pinned = [...new Set([...held, ...free, ...theirs])].sort();
  const plainKeys = new Set(memo.hq.flatMap((x) => (x.k && now.has(x.k) ? [x.k] : [])));
  // no drawing to count from: nothing is counted and nothing is forgotten
  if (!d) return { ...out, gone: [...memo.gone], hq: [...memo.hq] };
  // a line of gutters that are all erased from the drawing: as any part gone from the measurement — kept «gone» when a person changed it
  for (const l of live) {
    if (!l.source.only || !elsOf(l).length || here(elsOf(l)).length) continue;
    const { open: _o, els: _e, only: _y, own: _w, ...was } = l.source;
    // (it stays these gutters' line: the part coming back from another gutter is not it — a quantity typed for the erased one is not that one's)
    out.lines.set(l.id, touched(l) || l.source.by ? [{ ...l, source: { ...was, ...(l.source.own ? {} : { only: true as const }), gone: true } }] : []);
  }
  if (!pinned.length && !plainKeys.size) return out;

  // what each of them adds to each part: the count without it, one by one in the drawing's own order (downspouts first — a gutter takes its
  // own along), so the shares never depend on what the estimate said before
  const runs = new Set(d.runs);
  const order = [...pinned.filter((e) => !runs.has(e)), ...pinned.filter((e) => runs.has(e))];
  const qtyIn = (m: ReadonlyMap<string, string>, key: string) => num(m.get(key) ?? "0") ?? dec(0);
  interface Portion { key: string; qty: Dec; els: string[]; holder?: Holder }
  const portions: Portion[] = [];
  const portionOf = (key: string, holder: Holder | undefined): Portion => {
    const was = portions.find((p) => p.key === key && p.holder === holder);
    if (was) return was;
    const p: Portion = { key, qty: dec(0), els: [], ...(holder ? { holder } : {}) };
    portions.push(p);
    return p;
  };
  /** the part's own line by birth; and a line that holds plain feet now (its decisions are the plain feet's too while it does) */
  const rowOwn = (l: Ours) => !openKey(l.source.key) && (!!l.source.own || (!l.source.only && !elsOf(l).length));
  const rowMixed = (l: Ours) => !l.source.only && !openKey(l.source.key);
  const keyRow = (key: string) => live.find((l) => l.source.key === key && rowOwn(l)) ?? live.find((l) => l.source.key === key && rowMixed(l));
  /** the part's own line kept «нет в замере»: it is the part's line again when the part is back */
  const goneRow = (key: string) => old.find((l) => l.source.gone && l.source.key === key && rowOwn(l));
  const whole = d.without([]);
  let before = whole;
  const away: string[] = [];
  for (const e of order) {
    away.push(e);
    const after = d.without(away);
    const of = holders.filter((h) => h.els.has(e));
    for (const key of now.keys()) {
      const q = qtyIn(before, key).sub(qtyIn(after, key));
      if (q.lte(0)) continue;
      const same = of.filter((h) => stableOf(h.key) === stableOf(key));
      const kin = same.length ? same : of.filter((h) => kindOfKey(h.key) === kindOfKey(key));
      const holder = kin.find((h) => h.key === key) ?? (same.length || kin.length === 1 ? kin[0] : undefined);
      // of no line yet: a part that waits is a line of these gutters from now on; any other is the drawing's plain part
      if (!holder && !openKey(key)) continue;
      const p = portionOf(key, holder);
      p.qty = p.qty.add(q);
      p.els.push(e);
    }
    before = after;
  }
  for (const p of portions) out.keys.add(p.key);
  for (const h of holders) if (h.row && now.has(h.key)) out.keys.add(h.key);
  for (const k of plainKeys) out.keys.add(k);

  // what the person typed as a quantity, by what the line was of when they did
  const hq = new Map(memo.hq.map((x) => [x.c, x]));
  const heldBy = new Map(holders.filter((h) => h.row).map((h) => [h.id, h]));
  // (all the gutters the line was of when the person typed — one erased since is still a part of what the quantity was about)
  const rowEls = (l: Ours) => (Array.isArray(l.source.els) ? elsOf(l) : [...(heldBy.get(l.id)?.els ?? [])]).sort();
  // a line kept «нет в замере» is the part's own line again when the part is back and no other line is its (as the update's other rule)
  const back = [...out.keys].flatMap((key) => (keyRow(key) ? [] : goneRow(key) ?? []));
  const ownerOf = (key: string) => keyRow(key) ?? back.find((l) => l.source.key === key);
  const counted = [...live.filter((l) => out.keys.has(l.source.key) || heldBy.has(l.id)), ...back];
  const saidByLine = (key: string, els: readonly string[]) => { for (const [k, x] of hq) if (x.k === key || (kindOfKey(k.slice(0, k.lastIndexOf("#"))) === kindOfKey(key) && x.e.length > 0 && x.e.every((e) => els.includes(e)))) hq.delete(k); };
  for (const l of counted) {
    const els = rowEls(l);
    const c = compOf(l.source.key, els, rowMixed(l));
    // (the line says it itself, #5407: an older word about these gutters says nothing any more)
    if (byPiece(l.source.key) && !openKey(l.source.key)) {
      saidByLine(l.source.key, els);
      continue;
    }
    if (!handChanges(l).qty) hq.delete(c);
    else if (hq.get(c)?.q !== String(l.quantity)) {
      // a new word about these gutters: an older one about them gives way
      // (about the same part of them: the gutter's feet and its end caps are two words, fifth review №2)
      for (const [k, x] of hq) if (k !== c && kindOfKey(k.slice(0, k.lastIndexOf("#"))) === kindOfKey(l.source.key) && x.e.some((e) => els.includes(e))) hq.delete(k);
      hq.set(c, { c, e: els, q: String(l.quantity), ...(rowMixed(l) ? { k: l.source.key } : {}) });
    }
  }
  for (const [k, x] of hq) if (!x.e.every((e) => all.has(e)) || (x.k ? !now.has(x.k) : !x.e.length)) hq.delete(k);
  out.hq = [...hq.values()];

  // one part: its quantity by whose it is — the lines' gutters first, the rest is the drawing's plain part
  interface Group { key: string; sig: Sig; qty: Dec; els: Set<string>; plain: boolean; mixed: boolean; from: Map<string, Dec>; owner?: Ours; line?: Ours }
  const groups = new Map<string, Group>();
  const groupOf = (key: string, sig: Sig): Group => {
    const k = `${key}\u0001${sigText(sig)}`;
    const g = groups.get(k) ?? { key, sig, qty: dec(0), els: new Set<string>(), plain: false, mixed: false, from: new Map<string, Dec>() };
    groups.set(k, g);
    return g;
  };
  const goneNow = new Map<string, { els: Set<string>; qty: Dec }>();
  for (const key of out.keys) {
    const n = now.get(key);
    if (!n) continue;
    // (the feet as drawn, #5457: each line is rounded once, when it is written)
    let left = num(whole.get(key) ?? n.source.qty) ?? dec(0);
    for (const p of portions.filter((x) => x.key === key)) {
      const q = p.qty.gt(left) ? left : p.qty;
      left = left.sub(q);
      if (p.holder && !p.holder.row) {
        const g = goneNow.get(key) ?? { els: new Set<string>(), qty: dec(0) };
        for (const e of p.els) g.els.add(e);
        g.qty = g.qty.add(q);
        goneNow.set(key, g);
        continue;
      }
      if (q.lte(0)) continue;
      const g = groupOf(key, p.holder?.row ? sigOf(p.holder.row) : PLAIN_SIG);
      g.qty = g.qty.add(q);
      for (const e of p.els) g.els.add(e);
      if (p.holder?.row) g.from.set(p.holder.row.id, (g.from.get(p.holder.row.id) ?? dec(0)).add(q));
    }
    // the rest: the gutters no line keeps — the estimate's own line of this part, a new one, or none (deleted by a person, #536)
    const owner = ownerOf(key);
    const of = [...groups.values()].filter((g) => g.key === key);
    if (openKey(key)) {
      // nothing plain waits for a choice: what could not be told apart stays with the line that waits
      const g = of.sort((a, b) => b.qty.cmp(a.qty))[0];
      const cut = goneNow.get(key);
      if (g) g.qty = g.qty.add(left);
      else if (cut) cut.qty = cut.qty.add(left);
      else if (left.gt(0)) groupOf(key, PLAIN_SIG).qty = left;
      continue;
    }
    if (left.lte(0) && !(owner && of.some((g) => sigText(g.sig) === sigText(sigOf(owner))))) continue;
    if (!owner && memo.is(key)) {
      out.dropped.add(key);
      out.cut.push({ key, qty: left.toString() });
      continue;
    }
    const g = groupOf(key, owner ? sigOf(owner) : PLAIN_SIG);
    g.qty = g.qty.add(left);
    g.plain = true;
    // (nothing plain in it now — its quantity is of its own gutters alone, as if it had never met the plain part: the order does not matter)
    if (left.gt(0)) g.mixed = true;
    if (owner) g.owner = owner;
  }
  for (const [key, g] of goneNow) {
    out.gone.push({ k: key, e: [...g.els].sort() });
    out.cut.push({ key, qty: g.qty.toString() });
  }
  // a deleted line whose gutters are in no part now (another material since) is still deleted
  for (const h of holders) if (!h.row && ![...goneNow.values()].some((g) => [...h.els].some((e) => g.els.has(e)))) out.gone.push({ k: h.key, e: [...h.els].sort() });

  // whose line each part is: a line stays with the gutters that stay its own
  const at = new Map(old.map((l, i) => [l.id, i]));
  const byOrder = (a: Ours, b: Ours) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0);
  const all2 = [...groups.values()];
  const wants = new Map<string, Group>();
  for (const l of counted) {
    const mine = all2.filter((g) => g.owner === l || g.from.has(l.id));
    const best = mine.find((g) => g.owner === l) ?? mine.sort((a, b) => Number(b.key === l.source.key) - Number(a.key === l.source.key) || (b.from.get(l.id) ?? dec(0)).cmp(a.from.get(l.id) ?? dec(0)) || (a.key < b.key ? -1 : 1))[0];
    if (best) wants.set(l.id, best);
  }
  const ids = new Set(taken);
  for (const l of old) ids.add(l.id);
  const partId = (l: Ours, key: string) => {
    for (let i = 0; ; i++) {
      const id = uuidV5(PART_NS, `${l.id}:${key}${i ? `:${i}` : ""}`);
      if (!ids.has(id)) return ids.add(id), id;
    }
  };
  const onMerged = (l: ModuleLine) => {
    const it = l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId) : undefined;
    return !!it && !!mergedInto(it);
  };
  /** of a line sold beside it, the pieces that are in this part now; a number typed into it — what is over the drawing's goes with the most of it */
  const soldHere = (l: Ours, g: Group): Dec => {
    const its = all2.filter((x) => x.from.has(l.id)), here = g.from.get(l.id) ?? dec(0), over = (num(l.quantity) ?? dec(0)).sub(sumOf(its.map((x) => x.from.get(l.id))) ?? dec(0));
    const q = handChanges(l).qty && wants.get(l.id) === g ? here.add(over) : here;
    return q.gt(0) ? q : dec(0);
  };
  const made = (g: Group, base: Ours | undefined, id: string | undefined): Ours => {
    const n = now.get(g.key)!;
    const qty = billQty(g.qty.toString(), n.unit, n.source.engineVersion);
    const els = [...g.els].sort();
    const mixed = g.mixed && !openKey(g.key);
    const { gone: _g, keepName: _k, els: _e, only: _o, own: _w, by: _b, ...src } = n.source;
    const by = els.length && (g.sig.p !== null || g.sig.n !== null) ? { by: { ...(g.sig.p !== null ? { p: g.sig.p } : {}), ...(g.sig.n !== null ? { n: g.sig.n } : {}) } } : {};
    const keep = !!base && g.sig.n === null && !els.length && (onMerged(base) || !!base.source.keepName);
    const source: LineSource = { ...src, qty, ...(keep ? { name: base!.name, keepName: true as const } : {}), ...(els.length ? { els, ...(mixed ? {} : { only: true as const }), ...(g.owner && rowOwn(g.owner) ? { own: true as const } : {}) } : {}), ...by, ...(base ? putExpense(base) : {}) };
    // #5407: a part of the line that leaves it (`id`) is the drawing's. The order of what was sold: with what was sold beside it
    const kept = base && (id ?? base.id) === base.id && byPiece(base.source.key) && !openKey(base.source.key) && handChanges(base).qty ? String(base.quantity) : undefined;
    const sold = kept !== undefined && asSigned ? sumOf([num(kept), ...counted.filter((l) => l !== base && g.from.has(l.id)).map((l) => soldHere(l, g))])?.toString() : undefined;
    const quantity = sold ?? kept ?? hq.get(compOf(g.key, els, mixed || !els.length))?.q ?? qty;
    if (byPiece(g.key) && !openKey(g.key) && (kept !== undefined || handQty(qty, quantity)) && !(base && byWindow(base))) source.typed = String(quantity);
    if (!base) return { ...n, quantity, source };
    if (isPut(base)) return { ...base, id: id ?? base.id, quantity, source: asPut(source, base) };
    const line: Ours = { ...base, id: id ?? base.id, quantity, name: g.sig.n ?? (keep ? base.name : n.name), unitPriceCents: g.sig.p ?? n.unitPriceCents, source };
    if (g.sig.d !== null && g.sig.d !== (n.description ?? "")) {
      if (g.sig.d) line.description = g.sig.d;
      else delete line.description;
    } else if (n.description) line.description = n.description;
    else delete line.description;
    if (g.sig.p === null) takeItem(line, base, n, catalog, history);
    else {
      markCosted(line, base.unitCostCents === undefined ? n.unitCostCents !== undefined : !!base.source.listed);
      // the line stood on no item while it waited: the chosen part's item (the supplier order) and its cost come with the answer
      if (n.unitCostCents !== undefined && line.unitCostCents === undefined) line.unitCostCents = n.unitCostCents;
      if (n.catalogItemId && !line.catalogItemId) line.catalogItemId = n.catalogItemId;
    }
    return line;
  };
  for (const l of counted) out.lines.set(l.id, []);
  const sorted = all2.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : sigText(a.sig) < sigText(b.sig) ? -1 : 1));
  for (const g of sorted) {
    const bidders = counted.filter((l) => wants.get(l.id) === g).sort(byOrder);
    const own = bidders.find((l) => l === g.owner) ?? bidders[0];
    if (own) g.line = made(g, own, own.id);
  }
  for (const g of sorted) {
    if (g.line) {
      out.lines.get(g.line.id)!.unshift(g.line);
      continue;
    }
    const base = counted.filter((l) => g.from.has(l.id)).sort(byOrder)[0];
    if (base) out.lines.get(base.id)!.push((g.line = made(g, base, partId(base, g.key))));
    else out.extra.push((g.line = made(g, undefined, undefined)));
  }
  for (const g of sorted) if (g.line?.source.typed !== undefined) saidByLine(g.key, [...g.els]);
  out.hq = [...hq.values()];
  // a line none of the drawing is of any more (and that joined no other): as any part gone from the measurement — kept «gone» when a person
  // changed it; one whose key the drawing has no more is the update's other rule's
  for (const l of counted) {
    if (out.lines.get(l.id)!.length || sorted.some((g) => g.owner === l || g.from.has(l.id))) continue;
    const { open: _o, els: _e, only: _y, own: _w, ...was } = l.source;
    if (!now.has(l.source.key)) out.lines.delete(l.id);
    else if (touched(l)) out.lines.set(l.id, [{ ...l, source: { ...was, ...(l.source.only && !l.source.own ? { only: true as const } : {}), gone: true } }]);
  }

  // said once for the lines whose quantities moved together: a hand quantity gave way to the drawing's
  const root = new Map<string, string>();
  const find = (x: string): string => (root.get(x) && root.get(x) !== x ? find(root.get(x)!) : x);
  for (const g of sorted) for (const l of counted) if (g.owner === l || g.from.has(l.id)) root.set(find(`o:${l.id}`), find(`g:${g.key}\u0001${sigText(g.sig)}`));
  const sets = new Map<string, { hand: boolean; kept?: true; was: (Dec | undefined)[]; now: (Dec | undefined)[]; unit: string }>();
  const setOf = (k: string, unit: string) => {
    const s = sets.get(find(k)) ?? { hand: false, was: [], now: [], unit };
    sets.set(find(k), s);
    return s;
  };
  for (const l of counted) {
    const s = setOf(`o:${l.id}`, l.unit);
    s.hand ||= handChanges(l).qty;
    s.was.push(num(l.quantity));
  }
  // (a typed number of pieces that stays gave way to nothing, #5407)
  for (const g of sorted) if (g.line?.source.typed !== undefined) setOf(`g:${g.key}\u0001${sigText(g.sig)}`, g.line.unit).kept = true;
  for (const g of sorted) if (g.line && (g.owner || g.from.size)) setOf(`g:${g.key}\u0001${sigText(g.sig)}`, g.line.unit).now.push(num(g.line.quantity));
  for (const s of sets.values()) {
    const was = sumOf(s.was), is = sumOf(s.now);
    if (s.hand && !s.kept && is && s.now.length && !(was && was.eq(is))) out.recounted.push({ was: was?.toString() ?? "", now: is.toString(), unit: s.unit });
  }
  return out;
}

/**
 * A new line of the module is not written beside a person's own line on its price-list item.
 * #2227 (spec §11.4, review Б3): an own line counts as «item + variant»; one on an old per-colour item merged into one item counts as that item
 * with its colour — a white own line holds back only the white module line, never the brown.
 */
export function heldByOwn(lines: readonly ModuleLine[], catalog: readonly CatalogItem[]): (n: Pick<ModuleLine, "catalogItemId" | "source">) => boolean {
  const pairOf = (itemId: string, v?: { attr: string; value: string }) => (v ? `${itemId}|${v.attr}=${v.value}` : itemId);
  const own = new Set(
    lines.filter((l) => !isOurs(l) && l.catalogItemId).flatMap((l) => {
      const it = catalog.find((c) => c.id === l.catalogItemId);
      const r = it ? resolveMerged(catalog, it) : undefined;
      if (r && r.item.id !== l.catalogItemId) return [pairOf(r.item.id, r.variant), l.catalogItemId!];
      // review #2249 №4: the new item has no variants written yet — the module still knows the old item's colour
      const to = it ? mergedInto(it) : undefined;
      const colour = it?.attributes?.[VARIANT_ATTR]?.trim().toLowerCase();
      if (to && colour) return [pairOf(to, { attr: VARIANT_ATTR, value: colour }), l.catalogItemId!];
      // an item with no variants (a work) merged into another is that one
      return to && catalog.some((c) => c.id === to && !Object.keys(c.variants ?? {}).length) ? [to, l.catalogItemId!] : [l.catalogItemId!];
    }),
  );
  // an own line on the item itself names no colour (picked by hand, or by an old phone): it holds back every colour of it, as before
  return (n) => !!n.catalogItemId && (own.has(pairOf(n.catalogItemId, n.source?.variant)) || own.has(n.catalogItemId));
}

/**
 * «Обновить смету» (П23.1): the option's lines with the measurement's new ones.
 * - a person's own line (no source): as it is, where it is;
 * - a module line still in the measurement: the new quantity, price and name unless a person changed that one; its id,
 *   place and everything else (optional, description) stay;
 * - a module line gone from the measurement: removed if nobody changed it, else kept and marked `gone`;
 * - a second module line of one part (a copy): the person's, as it is;
 * - #5314: a line that waited for a choice is the SAME line once it is made (`settleLots`): never «gone» while its part is in the drawing,
 *   never billed twice;
 * - a new part: before the first module line of a later section (else after the module's last line, else at the end) —
 *   unless an own line already uses its price-list item.
 * `other` — lines that belong to something else (another measurement's, M8b): left as they are, where they are, and
 * they neither block nor place a new line (review M8b №5).
 */
export function resyncLines(old: readonly ModuleLine[], next: readonly ModuleLine[], other: (l: ModuleLine) => boolean = () => false, catalog: readonly CatalogItem[] = []): ModuleLine[] {
  return resyncAll(old, next, other, catalog).lines;
}
/** `resyncLines` with what it has to say: the hand quantities that gave way (#5314), the parts left out as deleted by a person (#536) and what
 *  the estimate is to remember of its lines that waited (`gone`, `hq`); `cut` — the quantities left out as deleted, by key.
 *  `d` — the drawing (#5314): without it the lines that waited are not counted (as any line of a part gone from the measurement) */
export function resyncAll(was: readonly ModuleLine[], all: readonly ModuleLine[], other: (l: ModuleLine) => boolean = () => false, catalog: readonly CatalogItem[] = [], del?: LotMemo, d?: DrawingCount, history: readonly CostHistoryEntry[] = []): { lines: ModuleLine[]; recounted: Recounted[]; dropped: Set<string>; gone: Pin[]; hq: HandQty[]; cut: { key: string; qty: string }[] } {
  // #5314: the lines that waited for a choice first — counted anew from the drawing (`settleLots`); the rest of the update leaves their parts alone
  // …and before them, the lines whose gutters are of another colour now: under that word, as they are (#5624)
  const ofMine = (l: ModuleLine): l is Ours => isOurs(l) && !other(l);
  const now = underColours(was, all.filter(isOurs), d, del ?? NO_MEMO, colourRules(ofMine, catalog, new Set([...was, ...all].map((l) => l.id))));
  const old = now?.lines ?? was;
  const settled = settleLots(old.filter(ofMine), all.filter(isOurs), d, catalog, now ? { ...(del ?? NO_MEMO), ...now } : del, old.map((l) => l.id), false, history);
  const dropped = new Set(settled.dropped);
  const cut = [...settled.cut];
  const extra = new Map(settled.extra.map((l) => [l.source.key, l]));
  const next = all.flatMap((l): ModuleLine[] => {
    if (!isOurs(l)) return [l];
    if (settled.keys.has(l.source.key)) return extra.has(l.source.key) ? [extra.get(l.source.key)!] : [];
    if (!del?.is(l.source.key)) return [l];
    dropped.add(l.source.key);
    cut.push({ key: l.source.key, qty: l.source.qty });
    return [];
  });
  const nextByKey = new Map(next.filter(isOurs).map((l) => [l.source.key, l]));
  // the engine this update computed with: a line kept by hand but no longer computed was looked at too (#1165)
  const engineNow = next.find(isOurs)?.source.engineVersion;
  const byOwn = heldByOwn(old.filter((l) => !other(l)), catalog);
  // #2227 (§11.4, audit №5): a line on an old per-colour item that is merged now keeps its name — the draft's PDF stays the same
  const onMerged = (l: ModuleLine) => {
    const it = l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId) : undefined;
    return !!it && !!mergedInto(it);
  };
  const mine = (l: ModuleLine): l is ModuleLine & { source: LineSource } => isOurs(l) && !other(l);
  const seen = new Set<string>();
  // #4164: an extension's line written before it had the downspout's colour (its key without `color=`) is the same part as the ONE new
  // line whose key is it plus a colour — its person's changes carry over, no second line. Two colours or more: nothing is guessed (a
  // changed quantity on one colour would bill the rest twice) — the old line goes as any part gone from the measurement
  // the keys the estimate's own module lines hold already: a coloured new line one of them is is never another line's (review №1)
  const oldKeys = new Set(old.filter(mine).map((l) => l.source.key));
  const liveKeys = new Set(old.filter(mine).filter((l) => !l.source.gone).map((l) => l.source.key));
  const extBase = (key: string) => {
    const ps = key.split("|");
    return ps[0] === "ea" && ps.includes("part=extension") && !ps.some((s) => s.startsWith("color=")) ? key : undefined;
  };
  /** the new extension lines whose key is `key` plus one colour */
  const colouredOfBase = (key: string) =>
    [...nextByKey.values()].filter((n) => {
      const ps = n.source.key.split("|");
      return ps.filter((s) => s.startsWith("color=")).length === 1 && ps.filter((s) => !s.startsWith("color=")).join("|") === key;
    });
  const colouredOf = (l: ModuleLine & { source: LineSource }): (ModuleLine & { source: LineSource }) | undefined => {
    const key = extBase(l.source.key);
    // a line already «gone» is the person's to look at: it is never given a colour later (review №1)
    if (!key || l.source.gone || nextByKey.has(key)) return undefined;
    const hits = colouredOfBase(key);
    return hits.length === 1 && !oldKeys.has(hits[0]!.source.key) && !seen.has(hits[0]!.source.key) ? hits[0] : undefined;
  };
  // #5470: the band of a draft of before version 17 is the strap of the coil now — one part under a new key: a person's price and quantity stay with it
  const strapOfBand = (l: ModuleLine & { source: LineSource }) =>
    l.source.gone ? undefined : [...nextByKey.values()].find((n) => bandKeyOf(n.source.key) === l.source.key && !oldKeys.has(n.source.key) && !seen.has(n.source.key));
  // #5457: the removal is one line of the job — counted by the rules of version 18 (an estimate sent then) or of now, by its storey or of none
  const removalOf = (l: ModuleLine & { source: LineSource }) =>
    isRemovalKey(l.source.key) ? [...nextByKey.values()].find((n) => isRemovalKey(n.source.key) && !oldKeys.has(n.source.key) && !seen.has(n.source.key)) : undefined;
  // review №2: a line written before #4164 (parts version < 9) whose extensions were of a mill AND a coloured downspout: its quantity
  // counted them all. Changed by hand, it can not be split — it goes as when two colours meet (kept «gone»), never billed again
  const before4164 = (v?: string) => !v || !/^\d+$/.test(v) || Number(v) < 9;
  const splitByColour = (l: ModuleLine & { source: LineSource }) => !!extBase(l.source.key) && before4164(l.source.engineVersion) && colouredOfBase(l.source.key).length > 0;
  const out: ModuleLine[] = [];
  for (const l of old) {
    if (!mine(l)) {
      out.push(l);
      continue;
    }
    // #5314: counted from the drawing already (`settleLots`) — as it says; another line of such a part is the person's copy, as it is
    const fixed = settled.lines.get(l.id);
    if (fixed || settled.keys.has(l.source.key)) {
      out.push(...(fixed ?? [l]));
      continue;
    }
    // a second line of the same part (copied to split the work): the person's — as it is, never removed (review M8a №4)
    // (its version stamp is renewed with the rest: the update looked at the part, the note must go — #1165)
    if (seen.has(l.source.key)) {
      out.push(engineNow ? { ...l, source: { ...l.source, engineVersion: engineNow } } : l);
      continue;
    }
    // #4164: a line kept «gone» while a live line of the same part is in the estimate stays «gone» (it would bill the part twice)
    // #5314: so does the line of gutters erased from the drawing — the part is back from another gutter, not from its own
    if (l.source.gone && (liveKeys.has(l.source.key) || (l.source.only && !l.source.own))) {
      out.push(l);
      continue;
    }
    const exact = nextByKey.get(l.source.key);
    const split = !!exact && splitByColour(l) && handChanges(l).qty;
    const n = split ? undefined : exact ?? colouredOf(l) ?? strapOfBand(l) ?? removalOf(l);
    if (n) seen.add(n.source!.key);
    if (!n) {
      // #5314: a line that waited for a choice waits for nothing once its part is gone from the drawing
      // a split line keeps its old version: at the next update it is still not the mill line's (it counted the coloured ones too)
      if (split) out.push({ ...l, source: { ...l.source, gone: true } });
      else if (touched(l)) out.push({ ...l, source: { ...(({ open: _o, ...was }) => was)(l.source), gone: true, ...(engineNow ? { engineVersion: engineNow } : {}) } });
      continue;
    }
    // the old key too (#4164): a copy of this line after it is the person's, as above
    seen.add(l.source.key);
    // #5590: an expense the person put here — the quantity alone is the drawing's
    if (isPut(l)) {
      const { gone: _p, keepName: _q, ...at } = n.source!;
      out.push({ ...l, quantity: handChanges(l).qty ? l.quantity : n.quantity, source: { ...asPut(at, l), ...typedMark(l, !!d?.open.length) } });
      continue;
    }
    const held = isHeld(l), hand = handChanges(l);
    const ch = held ? { ...hand, price: true } : hand;
    const { gone: _g, keepName: _k, ...now } = n.source!;
    // #5457: the price of version 18 stays, and the source goes on saying what that version wrote
    const { noPrice: _np, testPrice: _tp, ...own } = now;
    const src = held ? { ...own, priceCents: l.source.priceCents, held: true as const } : now;
    // review #2249 №2: a line of an old per-colour item keeps its name at this and every later update, and its source says that
    // name — the line is not «changed by hand» for it (else a part gone from the measurement would stay as «gone»)
    const keep = !ch.name && (onMerged(l) || !!l.source.keepName);
    const merged: ModuleLine = {
      ...l,
      quantity: ch.qty ? l.quantity : n.quantity,
      name: ch.name || keep ? l.name : n.name,
      unitPriceCents: ch.price ? l.unitPriceCents : n.unitPriceCents,
      // what the module computed now: the base for the next update
      source: { ...src, ...(keep ? { name: l.name, keepName: true } : {}), ...putExpense(l), ...typedMark(l, !!d?.open.length) } as LineSource,
    };
    // #4495: the module's description follows the measurement; one a person wrote stays. A description that is what the module
    // counts now is the module's, whatever the source says (crm review #4495 №2: an older app updated the line and left its source
    // without the description — it must not stick as a person's)
    const descHand = ch.desc && (l.description ?? "") !== (n.description ?? "");
    if (!descHand) {
      if (n.description) merged.description = n.description;
      else delete merged.description;
    }
    if (!ch.price) takeItem(merged, l, n, catalog, history);
    else markCosted(merged, !!l.source.listed);
    out.push(merged);
  }
  for (const n of next) {
    if (!isOurs(n) || (seen.has(n.source.key) && !settled.keys.has(n.source.key))) continue;
    if (byOwn(n)) continue;
    // #4839 (founder 19.12, #4832; review: always, no condition): the person may put the module's lines in an order of their own, so a NEW part of the
    // measurement goes to the END of its estimate section — after the module's last line (the first lines of an estimate come sorted by the groups)
    let pos = out.length;
    for (let i = out.length - 1; i >= 0; i--) if (mine(out[i]!)) { pos = i + 1; break; }
    out.splice(pos, 0, n);
  }
  // #5517: a number «Изменить» wrote is the module's after a recount too, while it stands and the drawing says another
  const answered = new Map(old.flatMap((l) => (l.source?.linked && !handQty(l.source.linked.qty, l.quantity) ? [[l.id, l.source.linked] as const] : [])));
  for (const [i, l] of out.entries()) {
    const mark = answered.get(l.id);
    if (mark && isOurs(l) && !l.source.linked && !handQty(mark.qty, l.quantity) && handChanges(l).qty) out[i] = { ...l, source: { ...l.source, linked: mark } };
  }
  // (a part of a divided hidden line too: it has a new id; a line the count did not touch stays as it is)
  const before = new Set(old);
  for (const [i, l] of out.entries()) if (!before.has(l) && isOurs(l)) out[i] = keptFree(l);
  return { lines: out, recounted: settled.recounted, dropped, gone: settled.gone, hq: settled.hq, cut };
}

/** what the check before sending (C5) and the estimate's marks (C4) say: «нет цены», a sample price still there, a changed
 *  line no longer in the measurement (it would bill a part twice — review M8a №6) */
export const noPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.noPrice && l.unitPriceCents === 0);
export const testPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.testPrice && l.unitPriceCents === l.source.priceCents);
export const goneLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.gone);
