/**
 * The founder's price list as the STARTING COST of a new company's Gutters items (#4178, decision Б: «эти цены можно сделать
 * стандартными для всех новых компаний»; the founder 13.12: «клиент видит только цену; на товар, который я покупаю, я делаю наценку»).
 * The supplier's purchase prices of 18.05.2026 — `docs/inputs/vgs-pricing-2026-05-18.md` (rule 9's exception, CLAUDE.md). Each row: the
 * item's properties (as the module makes the item — `matchAttrs`), its unit, the list price in cents and how many of the item's units it
 * buys; the cost of one unit is rounded UP to a whole cent (rule 8: whole cents — the cost is never understated).
 * - The list's prices are WITHOUT the tax (#5482, the founder 26.12: «это не без налога, плюс сверху должен быть налог»): the supplier's tax goes on top.
 * - The client's price is the cost × (1 + the supplier's tax) × (1 + the item's markup): the markup stays 0 until the company's default markup (#2437) — not made up here.
 * - The coil: $4.35 a pound; the supplier's own conversion — feet a pound by the blank and the gauge (11 7/8″ .027 — 2.6, .032 — 2.2;
 *   15″ .027 — 2.0, .032 — 1.7); the order is in feet, pounds are never shown (the founder 13.12).
 * - A downspout piece is 10 ft; boxes and bags are 100 pieces unless the list says otherwise.
 * - What has no row here keeps the sample price (the list of what did not match — #4178).
 */
import { catalogPrice } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { STANDARD_TAX_BPS } from "@/features/purchaseTax";
import { priceGroupOf, type GroupPriceInput } from "@/data/priceGroup";

/** the price list's date (MM/DD/YYYY parts): what «Взять цены из прайса» names, and what a hidden banner remembers */
export const PRICE_LIST_DAY = "2026-05-18";

interface CostRow {
  /** the item's properties that must match (the rest may be anything — a colour is a variant) */
  match: Record<string, string>;
  unit: "ft" | "ea";
  /** the list price, cents, of what it buys */
  listCents: number;
  /** how many of the item's units the list price buys (feet a pound for the coil, 10 ft a piece, 100 a box) */
  per: number;
}

const coil = (size: string, gauge: string, ftPerLb: number): CostRow => ({ match: { part: "gutter", size, material: "aluminum", gauge }, unit: "ft", listCents: 435, per: ftPerLb });
const pipe = (shape: string, size: string, listCents: number, dsStyle?: string): CostRow => ({ match: { part: "downspout", shape, size, material: "aluminum", ...(dsStyle ? { dsStyle } : {}) }, unit: "ft", listCents, per: 10 });
const ea = (match: Record<string, string>, listCents: number, per = 1): CostRow => ({ match, unit: "ea", listCents, per });

/** the first matching row wins: the narrower ones first */
export const FOUNDER_COSTS: readonly CostRow[] = [
  // the gutter from the coil, a foot: one price for any style of the size (#5483, the founder 26.12: «5-инчевая одинаковая цена для любого стиля»)
  coil("5", ".027", 2.6),
  coil("5", ".032", 2.2),
  coil("6", ".027", 2.0),
  coil("6", ".032", 1.7),
  // the downspout, 10 ft a piece
  pipe("rect", "2x3", 2761, "corrugated"),
  pipe("rect", "2x3", 3443, "plain"),
  pipe("rect", "3x4", 4950, "corrugated"),
  pipe("rect", "3x4", 5775, "plain"),
  pipe("round", "3", 3029),
  // elbows A or B
  ea({ part: "elbow", shape: "rect", size: "2x3" }, 300),
  ea({ part: "elbow", shape: "rect", size: "3x4" }, 693),
  ea({ part: "elbow", shape: "round", size: "3" }, 362),
  // offsets
  ea({ part: "offset", shape: "rect", size: "2x3", lengthIn: "1" }, 488),
  ea({ part: "offset", shape: "rect", size: "2x3", lengthIn: "2" }, 525),
  ea({ part: "offset", shape: "rect", size: "2x3", lengthIn: "4" }, 620),
  ea({ part: "offset", shape: "round", size: "3", lengthIn: "1" }, 747),
  ea({ part: "offset", shape: "round", size: "3", lengthIn: "2" }, 813),
  ea({ part: "offset", shape: "round", size: "3", lengthIn: "4" }, 945),
  // the downspout's straps, cut from the coil
  ea({ part: "ds_strap" }, 190),
  // end caps
  ea({ part: "end_cap", profile: "k", size: "5" }, 114),
  ea({ part: "end_cap", profile: "k", size: "6" }, 275),
  ea({ part: "end_cap", profile: "half_round", size: "6" }, 516),
  // #535 (founder 20.12: «Straight face cap — это та же заглушка, что и fascia end cap»): the list's «5″ StraightFace End Cap» / «6″ Straight
  // Face End Caps» — the Fascia gutter's end caps (not the K ones: other rows, other prices)
  ea({ part: "end_cap", profile: "fascia", size: "5" }, 378),
  ea({ part: "end_cap", profile: "fascia", size: "6" }, 483),
  // ready corners: box (outside / inside), bay; strip miters
  ea({ part: "miter", profile: "k", size: "5", corner: "bay" }, 618),
  ea({ part: "miter", profile: "k", size: "5" }, 796),
  ea({ part: "miter", profile: "k", size: "6", corner: "bay" }, 1362),
  ea({ part: "miter", profile: "k", size: "6" }, 2037),
  ea({ part: "miter", profile: "half_round", size: "6", corner: "bay" }, 2576),
  ea({ part: "strip_miter", profile: "k", size: "5" }, 458),
  ea({ part: "strip_miter", profile: "k", size: "6" }, 1305),
  ea({ part: "strip_miter", profile: "half_round", size: "6" }, 1305),
  // outlets
  ea({ part: "outlet", shape: "rect", size: "2x3" }, 212),
  ea({ part: "outlet", shape: "rect", size: "3x4" }, 330),
  ea({ part: "outlet", profile: "half_round", shape: "round", size: "3" }, 1127),
  // #535: the round outlets on choice under any pipe (spec 33-gutters-parts П18.16) — «2 3/8″ round outlets $1.89», «2 ¾″ round outlets
  // $1.89» each (the box price «from 50 pc $1.18» is not taken — #4938)
  ea({ part: "outlet", shape: "round", size: "2-3/8" }, 189),
  ea({ part: "outlet", shape: "round", size: "2-3/4" }, 189),
  // wedges, leader heads, a concrete splash block
  ea({ part: "wedge", size: "5" }, 120),
  ea({ part: "wedge", size: "6" }, 140),
  ea({ part: "leader_head", shape: "rect", size: "2x3" }, 4095),
  ea({ part: "leader_head", shape: "rect", size: "3x4" }, 4410),
  ea({ part: "leader_head", shape: "round", size: "3" }, 4830),
  ea({ part: "splash_block" }, 2700),
  // hidden hangers, a box of 100 (the default «hidden» — the speed screw one with no clip, the leader 13.12)
  ea({ part: "hanger", hanger: "hidden", size: "5" }, 7100, 100),
  ea({ part: "hanger", hanger: "hidden", size: "6" }, 10400, 100),
  ea({ part: "hanger", hanger: "hidden_speed", size: "5" }, 7100, 100),
  ea({ part: "hanger", hanger: "hidden_speed", size: "6" }, 10400, 100),
  ea({ part: "hanger", hanger: "hidden_speed_clip", size: "6" }, 10500, 100),
  ea({ part: "hanger", hanger: "hidden_noscrew", size: "5" }, 4779, 100),
  ea({ part: "hanger", hanger: "hidden_clip", size: "5" }, 5200, 100),
  ea({ part: "hanger", hanger: "hidden_clip", size: "6" }, 6600, 100),
  ea({ part: "hanger", hanger: "hidden_boss", size: "5" }, 7100, 100),
  ea({ part: "hanger", hanger: "hidden_hd", size: "5" }, 10500, 100),
  ea({ part: "hanger", hanger: "hidden_hd", size: "6" }, 14042, 100),
  ea({ part: "hanger", hanger: "tbar_strap" }, 95),
  // a stainless micro-mesh guard, a 100 ft box
  { match: { part: "guard_run", guard: "micromesh", size: "5" }, unit: "ft", listCents: 36344, per: 100 },
  { match: { part: "guard_run", guard: "micromesh", size: "6" }, unit: "ft", listCents: 39530, per: 100 },
  // rivets and screws, a bag of 100
  ea({ part: "rivet", rivet: "42" }, 750, 100),
  ea({ part: "screw", screw: "8x0.5" }, 700, 100),
  ea({ part: "screw", screw: "10x1.5" }, 3300, 100),
  // sealant, touch-up paint
  ea({ part: "sealant" }, 1100),
  ea({ part: "touch_up_paint" }, 1354),
];

/** the cost of one unit, whole cents, rounded up (never understated) */
export const rowCostCents = (r: Pick<CostRow, "listCents" | "per">) => Math.ceil(r.listCents / r.per - 1e-9);

/** the properties the list is looked up by: a downspout without its kind (an old drawing, the demo — #495 б) is plain, as the canvas shows it */
export const asPlainDs = (a: Readonly<Record<string, string>>): Record<string, string> => (a.part === "downspout" && a.shape && !a.dsStyle ? { ...a, dsStyle: "plain" } : { ...a });

/** the founder's starting cost of an item with these properties and unit, cents; none — the sample price stays */
export function founderCostCents(attrs: Readonly<Record<string, string>>, unit: string): number | undefined {
  const u = unit.trim().toLowerCase();
  const row = FOUNDER_COSTS.find((r) => r.unit === u && Object.entries(r.match).every(([k, v]) => attrs[k] === v));
  return row ? rowCostCents(row) : undefined;
}

/** the item's cost is the list's own price: it is without the tax for certain, whatever the item says of its tax (#5482) */
export const atListCost = (it: Pick<CatalogItem, "kind" | "unit" | "costCents" | "attributes">): boolean =>
  it.kind === "material" && it.costCents != null && founderCostCents(asPlainDs(it.attributes ?? {}), it.unit) === it.costCents;

/**
 * «Заменить образцы ценами прайса» (#4178, the leader's «да» 13.12): what the button writes. Only the items still a sample
 * (`placeholder`), materials the list has a row for; the company's own prices (not a sample) and the work are never touched.
 * - an item: cost = the list's, the tax — its supplier's (`rateOf`), else the standard one (#5482), its own markup kept (В1), the price counted from them, no longer a sample;
 * - an item of a price group («одна цена на все цвета»): the group's price, once — only when EVERY item of the group is a sample;
 *   else the group is skipped and counted (В2: «N уже с вашей ценой»).
 */
export interface FounderSwaps {
  /** the plain items, as saved */
  items: CatalogItem[];
  /** the groups: one item of each and the group's new price */
  groups: { itemId: string; price: GroupPriceInput }[];
  /** how many items get the list's cost (a group counts every item of it) */
  n: number;
  /** samples skipped: their price group has a company price, or suppliers with different taxes */
  kept: number;
}

export function founderSwaps(catalog: readonly CatalogItem[], rateOf: (it: CatalogItem) => number | undefined = () => undefined): FounderSwaps {
  const out: FounderSwaps = { items: [], groups: [], n: 0, kept: 0 };
  const seen = new Set<string>();
  for (const it of catalog) {
    if (it.kind !== "material" || !it.placeholder) continue;
    const cost = founderCostCents(asPlainDs(it.attributes ?? {}), it.unit);
    if (cost === undefined) continue;
    const markupBps = it.markupBps ?? 0;
    const vendorTaxBps = rateOf(it) ?? STANDARD_TAX_BPS;
    const price = { priceCents: catalogPrice(cost, vendorTaxBps, markupBps), placeholder: false, costCents: cost, vendorTaxBps, markupBps };
    const g = priceGroupOf(it);
    if (!g) {
      out.items.push({ ...it, ...price });
      out.n++;
      continue;
    }
    if (seen.has(g)) continue;
    seen.add(g);
    const members = catalog.filter((c) => priceGroupOf(c) === g);
    // colours at suppliers with different taxes cannot have one price (as `transitionGroups`): each is priced on its card
    if (members.every((c) => c.placeholder) && new Set(members.map((c) => rateOf(c) ?? STANDARD_TAX_BPS)).size === 1) {
      out.groups.push({ itemId: it.id, price });
      out.n += members.length;
    } else out.kept += members.filter((c) => c.placeholder).length;
  }
  return out;
}
