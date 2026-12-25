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
import { dec, jobLineQty, lineTotal, type CustomLine, type LineSource as CoreLineSource, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { catalogUnitPrice } from "@/features/estimateDoc";
import { findPriced, knownUnitCost, madeUpCost, matchKey, priceFromOtherDegree, pricedByColour, VARIANT_ATTR } from "./prices";
import { uuidV5 } from "./uuid5";
import { countable, OPEN_COLOR, openInPart, openInSize } from "./canvas/undecided";
import { mergedInto, resolveMerged } from "@/features/catalogMatch";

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
  /** the item's price is a TEST one (rule 9): the check before sending says so (C5) */
  testPrice?: true;
  /** #5314: not chosen yet, the price waits for it («profile», «size», «kind») — a line with it is never sent, whatever price stands in it */
  open?: string[];
  /** gone from the measurement, kept because someone changed it by hand */
  gone?: true;
  /** the measurement revision the line was made from (M8b) */
  revisionId?: string;
  /** the measurement the line was made from (M8b): «Обновить смету» of that measurement finds its lines by it */
  measurementId?: string;
  /** when «Смета» / «Обновить смету» wrote it (ISO): the measurement's newest estimate is the one written last (review M8b №3) */
  at?: string;
  /** #2227 (§11.4, review #2249 №2): the line was made on an old per-colour item, merged since; its name stays the one the draft
   *  was written with, at every «Обновить смету» (the PDF of the draft does not change) */
  keepName?: true;
}
export type ModuleLine = Omit<CustomLine, "source"> & { source?: LineSource };

const isOurs = (l: ModuleLine): l is ModuleLine & { source: LineSource } => !!l.source && l.source.module === "gutters" && typeof l.source.key === "string";

/**
 * Feet to bill: four places, half up — the estimate's quantity is numeric(14,4), the engine's and the server's own
 * rounding (`jobLineQty`). The client sees the length as on the drawing, within 1/16″ (founder 11.11, release plan §8.1 п.3,
 * G-15, #817): 40′ 5″ = 40.4167 ft (it was 40.42 — 40′ 5 1/16″). Each and pounds are whole already.
 */
export const billQty = (q: string, unit: string) => (unit === "ft" ? jobLineQty(q) : dec(q).toString());

/**
 * The module's lines for the parts of one measurement: one per item (the same item's parts add up — end caps left and
 * right), in section order. `name(p)` — the part's name in the app's language when no item has one; `uid()` — new ids.
 */
export function linesFromParts(parts: readonly PartQty[], catalog: readonly CatalogItem[], name: (p: PartQty) => string, uid: () => string, revisionId?: string, measurementId?: string, at?: string, engineVersion?: string, describe?: LineDescribe, autoNamed?: AutoNamed): ModuleLine[] {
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
    const quantity = billQty(qty.toString(), part.unit);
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
    const cost = it ? knownUnitCost(it) : undefined;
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
        ...(noPrice ? { noPrice: true as const } : {}), ...(open.length ? { open } : {}), ...(it?.placeholder ? { testPrice: true as const } : {}), ...(revisionId ? { revisionId } : {}), ...(measurementId ? { measurementId } : {}), ...(at ? { at } : {}), ...(engineVersion ? { engineVersion } : {}),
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
export function handChanges(l: ModuleLine & { source: LineSource }) {
  let qty = true;
  try {
    qty = !dec(String(l.quantity)).eq(dec(String(l.source.qty)));
  } catch {
    qty = true;
  }
  return {
    qty,
    price: l.unitPriceCents !== l.source.priceCents,
    name: l.name !== l.source.name,
    // #4495: the description is the module's when it is the one the module wrote (none written — none there)
    desc: (l.description ?? "") !== (l.source.description ?? ""),
    // what the module never sets: an add-on, another unit or group
    other: !!l.optional || (l.source.unit !== undefined && l.unit !== l.source.unit),
  };
}
const touched = (l: ModuleLine & { source: LineSource }) => Object.values(handChanges(l)).some(Boolean);

/* ---------- #5314: the answer to an open question is the SAME line ---------- */
const keyParts = (key: string) => {
  const [unit, ...ps] = key.split("|");
  const at: Record<string, string> = {};
  for (const p of ps) at[p.slice(0, p.indexOf("="))] = p.slice(p.indexOf("=") + 1);
  return { unit, at };
};
/** the properties of a line's key that an answer may change; none — nothing was open in it */
function freeOf(at: Readonly<Record<string, string>>): Set<string> {
  const open = [...openInSize(at.size), ...openInSize(at.gutterSize)];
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
const more = (a: string, b: string) => {
  try {
    return dec(a).gt(dec(b));
  } catch {
    return false;
  }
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
const kindOf = (l: { optional?: boolean }): "must" | "optional" => (l.optional ? "optional" : "must");

/** what a person deleted from the estimate (#536): `is` — a key of theirs; `open` — of them, the ones deleted while a choice was open, with the
 *  quantity the drawing had then (none kept — unknown) */
export interface Deleted { is: (key: string) => boolean; open: ReadonlyMap<string, string | undefined> }
/** #5314: a quantity set by hand gave way to the drawing's — for the toast */
export interface Recounted { was: string; now: string; unit: string }

/** the line of this part as chosen: what a person wrote in it stays (price, name, description, «на выбор», place), the rest — the module's now */
function chosenLine(l: Ours, n: Ours, id: string, quantity: string, catalog: readonly CatalogItem[], carried?: number): Ours {
  const ch = handChanges(l);
  const price = ch.price ? l.unitPriceCents : carried;
  const out: Ours = { ...l, id, quantity, name: ch.name ? l.name : n.name, unitPriceCents: price ?? n.unitPriceCents, source: n.source };
  if (!ch.desc) {
    if (n.description) out.description = n.description;
    else delete out.description;
  }
  if (price === undefined) takeItem(out, l, n, catalog);
  else {
    // the open line stood on no item: the chosen part's item (the supplier order) and its cost come with the answer
    if (n.unitCostCents !== undefined && out.unitCostCents === undefined) out.unitCostCents = n.unitCostCents;
    if (n.catalogItemId && !out.catalogItemId) out.catalogItemId = n.catalogItemId;
  }
  return out;
}

/** the item's price is the line's: its cost and link too — or none, when the item is gone from the list (review M8a №8) */
function takeItem(out: ModuleLine, l: ModuleLine, n: ModuleLine, catalog: readonly CatalogItem[]) {
  if (n.unitCostCents !== undefined) out.unitCostCents = n.unitCostCents;
  // #5146: the item has no known cost — one a person typed into the line stays (a line on no item has no other); an older build's
  // made-up one goes, and so does the cost of an item the line is no longer on
  else if ((l.catalogItemId && n.catalogItemId !== l.catalogItemId) || madeUpCost(catalog, l)) delete out.unitCostCents;
  if (n.catalogItemId) out.catalogItemId = n.catalogItemId;
  else delete out.catalogItemId;
}

/** the namespace of the ids of an open line's other parts (two phones that answer the same make the same line) — fixed, never change it */
const PART_NS = "6d0c1f5e-52a7-5b1c-9c55-0a4f2e8b7d31";
/** an open line (or a deleted one, `line` none) and the parts its answer made */
interface Answered { line?: Ours; key: string; hits: Ours[]; stays?: Ours; /** what went to its one part; several, or not known — none */ gave?: Dec }

/**
 * #5314: the open questions of the estimate answered (spec 89 §6). A line that waited is the SAME line once its choice is made:
 * - one answer for the whole line — everything a person wrote in it stays, its quantity too;
 * - the line is divided (a part of its gutters answered, or answered in several ways) or joins a line the estimate has — the quantity is the
 *   drawing's, whoever answered first (`recounted` says so); the hand price, the name and «на выбор» are on every part;
 * - «на выбор» and an obligatory line never join: each keeps its own feet of the part;
 * - a line a person deleted does not come back with its answer (`dropped`; joined with a live one — only the live one's feet).
 * `lines` — an old line's id → what stands in its place (itself or none too); not there — untouched. Pure.
 */
export function settleAnswers(old: readonly Ours[], next: readonly Ours[], catalog: readonly CatalogItem[] = [], del?: Deleted): { lines: Map<string, Ours[]>; dropped: Set<string>; recounted: Recounted[] } {
  const now = new Map(next.map((l) => [l.source.key, l]));
  const main = new Map<string, Ours>();
  const copies = new Map<string, Ours[]>();
  for (const l of old) {
    if (l.source.gone) continue;
    if (!main.has(l.source.key)) main.set(l.source.key, l);
    else copies.set(l.source.key, [...(copies.get(l.source.key) ?? []), l]);
  }
  /** where an open key went; null — nothing was answered in it */
  const answerOf = (key: string, had: string | undefined, line?: Ours): Answered | null => {
    const a = keyParts(key);
    const free = freeOf(a.at);
    if (!free.size) return null;
    const stays = now.get(key);
    if (stays && (had === undefined || !more(had, stays.source.qty))) return null;
    const kin = [...now.values()].filter((n) => {
      const b = keyParts(n.source.key);
      return n !== stays && b.unit === a.unit && b.at.part === a.at.part && b.at.work === a.at.work;
    });
    const same = kin.filter((n) => {
      const b = keyParts(n.source.key).at;
      return [...new Set([...Object.keys(a.at), ...Object.keys(b)])].every((k) => free.has(k) || a.at[k] === b[k]);
    });
    // a part deleted before comes back only as the answer of a line that is there
    const fresh = (xs: readonly Ours[]) => xs.filter((n) => !main.has(n.source.key) && (!!line || !del?.is(n.source.key)));
    const grown = same.filter((n) => main.has(n.source.key) && more(n.source.qty, main.get(n.source.key)!.source.qty));
    // more than the answer changed: another part of the same kind — for a live line only (a deleted one says nothing of it)
    const hits = fresh(same).length ? [...fresh(same), ...grown] : grown.length ? grown : stays || !line ? [] : fresh(kin);
    if (!hits.length) return null;
    const was = had === undefined ? undefined : num(had);
    const left = stays ? num(stays.source.qty) : dec(0);
    return { ...(line ? { line } : {}), key, hits, ...(stays ? { stays } : {}), ...(hits.length === 1 && was && left ? { gave: was.sub(left) } : {}) };
  };
  const live = [...main.values()].flatMap((l) => answerOf(l.source.key, l.source.qty, l) ?? []);
  const gone = [...(del?.open ?? [])].flatMap(([k, q]) => (main.has(k) ? [] : answerOf(k, q) ?? []));
  const lines = new Map<string, Ours[]>();
  const dropped = new Set<string>();
  if (!live.length && !gone.length) return { lines, dropped, recounted: [] };

  // the lines whose quantities changed together: what they said and what they say
  const groupOf = new Map<string, string>();
  const root = (id: string): string => (groupOf.has(id) && groupOf.get(id) !== id ? root(groupOf.get(id)!) : id);
  const join = (a: string, b: string) => void groupOf.set(root(b), root(a));
  const recountedIds = new Set<string>();
  const put = (id: string, l: Ours) => lines.set(id, [...(lines.get(id) ?? []), l]);
  /** divided, or joined with another line: its quantity is the drawing's */
  const feeders = (key: string, kind: "must" | "optional") => live.filter((a) => a.hits.some((n) => n.source.key === key) && kindOf(a.line!) === kind);
  const alone = (a: Answered) => a.hits.length === 1 && !a.stays && feeders(a.hits[0]!.source.key, kindOf(a.line!)).length === 1 && !(main.has(a.hits[0]!.source.key) && kindOf(main.get(a.hits[0]!.source.key)!) === kindOf(a.line!));
  // copies of an open line: the person's own split of it — each follows the answer; of a line divided or joined they are in the drawing's feet
  const kept = (a: Answered, l: Ours) => alone(a) || kindOf(l) !== kindOf(a.line!);
  const placed = new Set<string>();
  for (const a of live) {
    lines.set(a.line!.id, []);
    for (const c of copies.get(a.key) ?? []) {
      lines.set(c.id, kept(a, c) ? [chosenLine(c, a.hits[0]!, c.id, String(c.quantity), catalog)] : []);
      if (!kept(a, c)) join(a.line!.id, c.id);
    }
    if (a.stays) {
      put(a.line!.id, chosenLine(a.line!, a.stays, a.line!.id, String(a.stays.quantity), catalog));
      placed.add(a.line!.id);
    }
    if (!alone(a)) recountedIds.add(a.line!.id);
  }
  for (const key of new Set([...live, ...gone].flatMap((a) => a.hits.map((n) => n.source.key)))) {
    const n = now.get(key)!;
    const had = main.get(key);
    const from = { must: feeders(key, "must"), optional: feeders(key, "optional") };
    const lost = gone.filter((a) => a.hits.some((h) => h.source.key === key));
    if (!had && !from.must.length && !from.optional.length) {
      dropped.add(key);
      continue;
    }
    // the copies of this part and of the open ones that became it hold their own quantity
    const own = [...(copies.get(key) ?? []), ...live.filter((a) => a.hits[0] === n && !alone(a)).flatMap((a) => (copies.get(a.key) ?? []).filter((c) => kept(a, c)))];
    const total = num(n.quantity)!.sub(sumOf(own.map((c) => num(c.quantity))) ?? 0);
    const knownOf = (k: "must" | "optional") => sumOf([...(had && kindOf(had) === k ? [num((copies.get(key) ?? []).length ? had.quantity : had.source.qty)] : []), ...from[k].map((a) => a.gave)]);
    const known = { must: knownOf("must"), optional: knownOf("optional"), lost: !had && del?.is(key) ? undefined : sumOf(lost.map((a) => a.gave)) };
    const shareOf = (k: "must" | "optional"): Dec => {
      const others = sumOf([known[k === "must" ? "optional" : "must"], known.lost]);
      const rest = others && total.sub(others);
      const x = k === "must" ? rest ?? known.must ?? total : known.optional ?? rest ?? dec(0);
      return x.lt(0) ? dec(0) : x;
    };
    for (const k of ["must", "optional"] as const) {
      const mine = had && kindOf(had) === k ? had : undefined;
      const fs = from[k];
      if (!mine && !fs.length) continue;
      const share = shareOf(k);
      const qty = share.toString();
      const byHand = fs.find((a) => handChanges(a.line!).price)?.line!.unitPriceCents;
      if (mine) {
        // nothing joined it: its quantity is its own; a grown drawing's feet are the other line's
        const quantity = !fs.length && handChanges(mine).qty ? String(mine.quantity) : qty;
        lines.set(mine.id, [chosenLine(mine, n, mine.id, quantity, catalog, byHand)]);
        if (fs.length) recountedIds.add(mine.id);
        for (const a of fs) join(mine.id, a.line!.id);
        continue;
      }
      if (share.lte(0)) continue;
      const a = fs.find((x) => !placed.has(x.line!.id)) ?? fs[0]!;
      const l = a.line!;
      const quantity = alone(a) && handChanges(l).qty ? String(l.quantity) : qty;
      put(l.id, chosenLine(l, n, placed.has(l.id) ? uuidV5(PART_NS, `${l.id}:${key}`) : l.id, quantity, catalog, byHand));
      placed.add(l.id);
      for (const b of fs) if (b !== a) join(l.id, b.line!.id);
    }
  }
  const groups = new Map<string, { hand: boolean; was: (Dec | undefined)[]; now: (Dec | undefined)[]; unit: string }>();
  for (const l of old) {
    const after = lines.get(l.id);
    if (!after || !(recountedIds.has(l.id) || !after.length)) continue;
    const g = groups.get(root(l.id)) ?? { hand: false, was: [], now: [], unit: l.unit };
    g.hand ||= handChanges(l).qty;
    g.was.push(num(l.quantity));
    g.now.push(...after.map((x) => num(x.quantity)));
    groups.set(root(l.id), g);
  }
  const recounted = [...groups.values()].flatMap((g) => {
    const was = sumOf(g.was), is = sumOf(g.now);
    return g.hand && is && !(was && was.eq(is)) ? [{ was: was?.toString() ?? "", now: is.toString(), unit: g.unit }] : [];
  });
  return { lines, dropped, recounted };
}

/**
 * «Обновить смету» (П23.1): the option's lines with the measurement's new ones.
 * - a person's own line (no source): as it is, where it is;
 * - a module line still in the measurement: the new quantity, price and name unless a person changed that one; its id,
 *   place and everything else (optional, description) stay;
 * - a module line gone from the measurement: removed if nobody changed it, else kept and marked `gone`;
 * - a second module line of one part (a copy): the person's, as it is;
 * - #5314: a line that waited for a choice is the SAME line once it is made (`settleAnswers`): never «gone» while its part is in the drawing,
 *   never billed twice;
 * - a new part: before the first module line of a later section (else after the module's last line, else at the end) —
 *   unless an own line already uses its price-list item.
 * `other` — lines that belong to something else (another measurement's, M8b): left as they are, where they are, and
 * they neither block nor place a new line (review M8b №5).
 */
export function resyncLines(old: readonly ModuleLine[], next: readonly ModuleLine[], other: (l: ModuleLine) => boolean = () => false, catalog: readonly CatalogItem[] = []): ModuleLine[] {
  return resyncAll(old, next, other, catalog).lines;
}
/** `resyncLines` with what it has to say: the hand quantities that gave way (#5314) and the parts left out as deleted by a person (#536) */
export function resyncAll(was: readonly ModuleLine[], all: readonly ModuleLine[], other: (l: ModuleLine) => boolean = () => false, catalog: readonly CatalogItem[] = [], del?: Deleted): { lines: ModuleLine[]; recounted: Recounted[]; dropped: Set<string> } {
  // #5314: the open questions answered first — the lines then stand under the parts they became, as any line of the drawing
  const settled = settleAnswers(was.filter((l): l is Ours => isOurs(l) && !other(l)), all.filter(isOurs), catalog, del);
  const old: readonly ModuleLine[] = was.flatMap((l) => (isOurs(l) && !other(l) && settled.lines.get(l.id)) || [l]);
  const here = new Set([...settled.lines.values()].flat().map((l) => l.source.key));
  const next = all.filter((l) => !isOurs(l) || here.has(l.source.key) || !(del?.is(l.source.key) || settled.dropped.has(l.source.key)));
  const nextByKey = new Map(next.filter(isOurs).map((l) => [l.source.key, l]));
  // the engine this update computed with: a line kept by hand but no longer computed was looked at too (#1165)
  const engineNow = next.find(isOurs)?.source.engineVersion;
  // #2227 (spec §11.4, review Б3): a person's own line counts as «item + variant»; one on an old per-colour item merged into
  // one item counts as that item with its colour — a white own line holds back only the white module line, never the brown
  const pairOf = (itemId: string, v?: { attr: string; value: string }) => (v ? `${itemId}|${v.attr}=${v.value}` : itemId);
  const ownItems = new Set(
    old.filter((l) => !isOurs(l) && !other(l) && l.catalogItemId).flatMap((l) => {
      const it = catalog.find((c) => c.id === l.catalogItemId);
      const r = it ? resolveMerged(catalog, it) : undefined;
      if (r && r.item.id !== l.catalogItemId) return [pairOf(r.item.id, r.variant), l.catalogItemId!];
      // review #2249 №4: the new item has no variants written yet — the module still knows the old item's colour
      const to = it ? mergedInto(it) : undefined;
      const colour = it?.attributes?.[VARIANT_ATTR]?.trim().toLowerCase();
      return to && colour ? [pairOf(to, { attr: VARIANT_ATTR, value: colour }), l.catalogItemId!] : [l.catalogItemId!];
    }),
  );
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
    // a second line of the same part (copied to split the work): the person's — as it is, never removed (review M8a №4)
    // (its version stamp is renewed with the rest: the update looked at the part, the note must go — #1165)
    if (seen.has(l.source.key)) {
      out.push(engineNow ? { ...l, source: { ...l.source, engineVersion: engineNow } } : l);
      continue;
    }
    // #4164: a line kept «gone» while a live line of the same part is in the estimate stays «gone» (it would bill the part twice)
    if (l.source.gone && liveKeys.has(l.source.key)) {
      out.push(l);
      continue;
    }
    const exact = nextByKey.get(l.source.key);
    const split = !!exact && splitByColour(l) && handChanges(l).qty;
    const n = split ? undefined : exact ?? colouredOf(l);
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
    const ch = handChanges(l);
    const { gone: _g, keepName: _k, ...src } = n.source!;
    // review #2249 №2: a line of an old per-colour item keeps its name at this and every later update, and its source says that
    // name — the line is not «changed by hand» for it (else a part gone from the measurement would stay as «gone»)
    const keep = !ch.name && (onMerged(l) || !!l.source.keepName);
    const merged: ModuleLine = {
      ...l,
      quantity: ch.qty ? l.quantity : n.quantity,
      name: ch.name || keep ? l.name : n.name,
      unitPriceCents: ch.price ? l.unitPriceCents : n.unitPriceCents,
      // what the module computed now: the base for the next update
      source: (keep ? { ...src, name: l.name, keepName: true } : src) as LineSource,
    };
    // #4495: the module's description follows the measurement; one a person wrote stays. A description that is what the module
    // counts now is the module's, whatever the source says (crm review #4495 №2: an older app updated the line and left its source
    // without the description — it must not stick as a person's)
    const descHand = ch.desc && (l.description ?? "") !== (n.description ?? "");
    if (!descHand) {
      if (n.description) merged.description = n.description;
      else delete merged.description;
    }
    if (!ch.price) takeItem(merged, l, n, catalog);
    out.push(merged);
  }
  for (const n of next) {
    if (!isOurs(n) || seen.has(n.source.key)) continue;
    // an own line on the item itself names no colour (picked by hand, or by an old phone): it holds back every colour of it, as before
    if (n.catalogItemId && (ownItems.has(pairOf(n.catalogItemId, n.source.variant)) || ownItems.has(n.catalogItemId))) continue;
    // #4839 (founder 19.12, #4832; review: always, no condition): the person may put the module's lines in an order of their own, so a NEW part of the
    // measurement goes to the END of its estimate section — after the module's last line (the first lines of an estimate come sorted by the groups)
    let pos = out.length;
    for (let i = out.length - 1; i >= 0; i--) if (mine(out[i]!)) { pos = i + 1; break; }
    out.splice(pos, 0, n);
  }
  return { lines: out, recounted: settled.recounted, dropped: settled.dropped };
}

/** what the check before sending (C5) and the estimate's marks (C4) say: «нет цены», a sample price still there, a changed
 *  line no longer in the measurement (it would bill a part twice — review M8a №6) */
export const noPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.noPrice && l.unitPriceCents === 0);
export const testPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.testPrice && l.unitPriceCents === l.source.priceCents);
export const goneLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.gone);
