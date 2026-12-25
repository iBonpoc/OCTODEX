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
/**
 * Where the lines that waited for a choice went (spec 89 §6): the old key → the keys it is counted under now. The same part with the same
 * chosen properties (else — of the same part, when more than the answer changed); a line the estimate has already only when it grew by it.
 * `price` — the hand price those lines take. Nothing found — the part is really gone from the drawing.
 */
function answersOf(old: readonly Ours[], nextByKey: ReadonlyMap<string, Ours>): { to: Map<string, string[]>; price: Map<string, number> } {
  const to = new Map<string, string[]>();
  const price = new Map<string, number>();
  const had = new Map<string, Ours>();
  for (const l of old) if (!l.source.gone && !had.has(l.source.key)) had.set(l.source.key, l);
  for (const l of had.values()) {
    const a = keyParts(l.source.key);
    const free = freeOf(a.at);
    if (!free.size) continue;
    const stays = nextByKey.get(l.source.key);
    // still open in full: nothing was answered in it
    if (stays && !more(l.source.qty, stays.source.qty)) continue;
    const kin = [...nextByKey.values()].filter((n) => {
      const b = keyParts(n.source.key);
      return n !== stays && b.unit === a.unit && b.at.part === a.at.part && b.at.work === a.at.work;
    });
    const same = kin.filter((n) => {
      const b = keyParts(n.source.key).at;
      return [...new Set([...Object.keys(a.at), ...Object.keys(b)])].every((k) => free.has(k) || a.at[k] === b[k]);
    });
    const fresh = (xs: readonly Ours[]) => xs.filter((n) => !had.has(n.source.key));
    const grown = same.filter((n) => had.has(n.source.key) && more(n.source.qty, had.get(n.source.key)!.source.qty));
    const hits = fresh(same).length ? [...fresh(same), ...grown] : grown.length ? grown : stays ? [] : fresh(kin);
    if (!hits.length) continue;
    if (!stays) to.set(l.source.key, hits.map((n) => n.source.key));
    if (handChanges(l).price) for (const n of hits) if (!price.has(n.source.key)) price.set(n.source.key, l.unitPriceCents);
  }
  return { to, price };
}

/**
 * «Обновить смету» (П23.1): the option's lines with the measurement's new ones.
 * - a person's own line (no source): as it is, where it is;
 * - a module line still in the measurement: the new quantity, price and name unless a person changed that one; its id,
 *   place and everything else (optional, description) stay;
 * - a module line gone from the measurement: removed if nobody changed it, else kept and marked `gone`;
 * - a second module line of one part (a copy): the person's, as it is;
 * - #5314: a line that waited for a choice is the SAME line once it is made (`answersOf`): its hand price goes with it, never «gone» while its
 *   part is in the drawing, never billed twice;
 * - a new part: before the first module line of a later section (else after the module's last line, else at the end) —
 *   unless an own line already uses its price-list item.
 * `other` — lines that belong to something else (another measurement's, M8b): left as they are, where they are, and
 * they neither block nor place a new line (review M8b №5).
 */
export function resyncLines(old: readonly ModuleLine[], next: readonly ModuleLine[], other: (l: ModuleLine) => boolean = () => false, catalog: readonly CatalogItem[] = []): ModuleLine[] {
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
  // #5314: the open question is answered — the same line, with what a person wrote in it
  const answered = answersOf(old.filter(mine), nextByKey);
  /** the old lines that became one line now: a quantity or a name set by hand is carried only from the one of them */
  const sharedBy = (key: string) => [...answered.to.values()].filter((ks) => ks.includes(key)).length + (oldKeys.has(key) ? 1 : 0);
  const answeredLine = (l: ModuleLine & { source: LineSource }) => {
    const ks = l.source.gone ? [] : answered.to.get(l.source.key) ?? [];
    const k = ks.find((x) => !seen.has(x) && !oldKeys.has(x));
    return { merged: ks.length > 0 && !k, n: k ? nextByKey.get(k) : undefined, sole: ks.length === 1 && !!k && sharedBy(k) === 1 };
  };
  const answerOfCopy = new Map<string, ModuleLine & { source: LineSource }>();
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
      // #5314: a copy of a line that waited for the choice waits no more either: its quantity is the person's, its part — the chosen one
      const a = answerOfCopy.get(l.source.key);
      if (a) {
        const byHand = handChanges(l).price;
        out.push({ ...l, unitPriceCents: byHand ? l.unitPriceCents : a.unitPriceCents, ...(l.name === l.source.name ? { name: a.name } : {}), ...(a.unitCostCents !== undefined ? { unitCostCents: a.unitCostCents } : {}), ...(a.catalogItemId ? { catalogItemId: a.catalogItemId } : {}), source: a.source });
        continue;
      }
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
    const ans = exact ? undefined : answeredLine(l);
    // its feet are in a line the estimate has already (or in one an earlier open line became): no line of its own, nothing billed twice
    if (ans?.merged) {
      seen.add(l.source.key);
      const into = nextByKey.get(answered.to.get(l.source.key)![0]!);
      if (into) answerOfCopy.set(l.source.key, into);
      continue;
    }
    const n = split ? undefined : exact ?? ans?.n ?? colouredOf(l);
    if (n) seen.add(n.source!.key);
    if (ans?.n) answerOfCopy.set(l.source.key, ans.n);
    if (!n) {
      // #5314: a line that waited for a choice waits for nothing once its part is gone from the drawing
      // a split line keeps its old version: at the next update it is still not the mill line's (it counted the coloured ones too)
      if (split) out.push({ ...l, source: { ...l.source, gone: true } });
      else if (touched(l)) out.push({ ...l, source: { ...(({ open: _o, ...was }) => was)(l.source), gone: true, ...(engineNow ? { engineVersion: engineNow } : {}) } });
      continue;
    }
    // the old key too (#4164): a copy of this line after it is the person's, as above
    seen.add(l.source.key);
    const mineCh = handChanges(l);
    // #5314: a line that took several places of the drawing, or shares its place, keeps its price only
    const ch = ans?.n && !ans.sole ? { ...mineCh, qty: false, name: false } : mineCh;
    const carried = ch.price ? undefined : answered.price.get(n.source!.key);
    const { gone: _g, keepName: _k, ...src } = n.source!;
    // review #2249 №2: a line of an old per-colour item keeps its name at this and every later update, and its source says that
    // name — the line is not «changed by hand» for it (else a part gone from the measurement would stay as «gone»)
    const keep = !ch.name && (onMerged(l) || !!l.source.keepName);
    const merged: ModuleLine = {
      ...l,
      quantity: ch.qty ? l.quantity : n.quantity,
      name: ch.name || keep ? l.name : n.name,
      unitPriceCents: ch.price ? l.unitPriceCents : carried ?? n.unitPriceCents,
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
    if (!ch.price) {
      // the item's price, cost and link — or none, when the item is gone from the list (review M8a №8)
      if (n.unitCostCents !== undefined) merged.unitCostCents = n.unitCostCents;
      // #5146: the item has no known cost — one a person typed into the line stays (a line on no item has no other); an older build's
      // made-up one goes, and so does the cost of an item the line is no longer on
      else if ((l.catalogItemId && n.catalogItemId !== l.catalogItemId) || madeUpCost(catalog, l)) delete merged.unitCostCents;
      if (n.catalogItemId) merged.catalogItemId = n.catalogItemId;
      else delete merged.catalogItemId;
    } else if (ans?.n) {
      // #5314: the open line stood on no item: the chosen part's item (the supplier order) and its cost come with the answer
      if (n.unitCostCents !== undefined && merged.unitCostCents === undefined) merged.unitCostCents = n.unitCostCents;
      if (n.catalogItemId && !merged.catalogItemId) merged.catalogItemId = n.catalogItemId;
    }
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
    const carried = answered.price.get(n.source.key);
    out.splice(pos, 0, carried === undefined ? n : { ...n, unitPriceCents: carried });
  }
  return out;
}

/** what the check before sending (C5) and the estimate's marks (C4) say: «нет цены», a sample price still there, a changed
 *  line no longer in the measurement (it would bill a part twice — review M8a №6) */
export const noPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.noPrice && l.unitPriceCents === 0);
export const testPriceLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.testPrice && l.unitPriceCents === l.source.priceCents);
export const goneLines = (lines: readonly ModuleLine[]) => lines.filter((l) => isOurs(l) && l.source.gone);
