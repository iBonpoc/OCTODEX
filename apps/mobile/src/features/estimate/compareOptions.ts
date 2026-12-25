/**
 * #5146 Б1 (founder 24.12, the picture b1-good-better): what one variant has against the first one, and the client's add-ons
 * carried from variant to variant. Pure; no money is counted here — the sums stay the engine's (`optionTotals`).
 * A copy of a variant has fresh ids (`cloneOption`), so a line is known across variants by its name and unit
 * (the second «Downspout» of one is the second «Downspout» of the other).
 */
import { activeLines, fmtUsd, type CustomLine, type CustomOption } from "@octo/estimating-engine";
import { lineDetails, lineTitleParts } from "./lineCard";

/** lines by a key; namesakes of one key are told by their order */
function byKey(o: CustomOption, optional: boolean, keyOf: (l: CustomLine) => string): Map<string, CustomLine> {
  const seen = new Map<string, number>();
  const out = new Map<string, CustomLine>();
  for (const l of activeLines(o.lines)) {
    if (!!l.optional !== optional) continue;
    const base = keyOf(l);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(`${base}|${n}`, l);
  }
  return out;
}
const fullKey = (l: CustomLine) => `${l.name.trim().toLowerCase()}|${l.unit ?? ""}`;
const titleKey = (l: CustomLine) => `${lineTitleParts(l.name).title.trim().toLowerCase()}|${l.unit ?? ""}`;
/** an add-on goes along only as the very same offer: the whole name, the unit and the price — a dearer namesake is never
 *  switched on for the client (#5146 Б1, security review) */
const offerKey = (l: CustomLine) => `${fullKey(l)}|${l.unitPriceCents}|${l.quantity}`;

/** the names of what a variant includes (add-ons are offers, not included) */
export const includedNames = (o: CustomOption): string[] => activeLines(o.lines).filter((l) => !l.optional).map((l) => lineTitleParts(l.name).title);

export type LineChange = { name: string; qty?: { from: CustomLine; to: CustomLine }; price?: { from: CustomLine; to: CustomLine }; details?: string };

export function compareOptions(base: CustomOption, o: CustomOption): { added: string[]; removed: string[]; changed: LineChange[] } {
  // the same name first; what is left is paired by the title alone (the part's colour or size changed, not the line)
  const full = byKey(base, false, fullKey);
  const pairs: [CustomLine, CustomLine][] = [];
  const left: CustomLine[] = [];
  for (const [k, to] of byKey(o, false, fullKey)) {
    const from = full.get(k);
    if (from) pairs.push([from, to]);
    else left.push(to);
  }
  const used = new Set(pairs.map(([from]) => from.id));
  const spare = activeLines(base.lines).filter((l) => !l.optional && !used.has(l.id));
  const added: string[] = [];
  for (const to of left) {
    const at = spare.findIndex((l) => titleKey(l) === titleKey(to));
    if (at < 0) added.push(lineTitleParts(to.name).title);
    else pairs.push([spare.splice(at, 1)[0]!, to]);
  }
  const removed = spare.map((l) => lineTitleParts(l.name).title);
  const changed: LineChange[] = [];
  // every difference of a line is said, not the first one only
  for (const [from, to] of pairs) {
    const x: LineChange = { name: lineTitleParts(to.name).title };
    if (String(from.quantity) !== String(to.quantity)) x.qty = { from, to };
    if (from.unitPriceCents !== to.unitPriceCents) x.price = { from, to };
    const details = lineDetails(to.name, to.description);
    if (lineDetails(from.name, from.description) !== details) x.details = details ?? "";
    if (x.qty || x.price || x.details !== undefined) changed.push(x);
  }
  return { added, removed, changed };
}

/**
 * The add-ons chosen in `to` when the client goes there from `from`: an add-on both have follows what stands in `from`; one only
 * `to` has keeps what was picked in it. `picked` — every add-on id picked so far, of any variant.
 */
export function addonsOn(picked: readonly string[], from: CustomOption, to: CustomOption): string[] {
  const src = byKey(from, true, offerKey);
  const there = byKey(to, true, offerKey);
  return [...there].filter(([k, l]) => {
    const twin = from.id === to.id ? undefined : src.get(k);
    return picked.includes((twin ?? l).id);
  }).map(([, l]) => l.id);
}

/** what `picked` becomes on the way to `to`: `to`'s own are set by `addonsOn`, the other variants' are kept */
export function carryAddons(picked: readonly string[], from: CustomOption, to: CustomOption): string[] {
  const theirs = new Set(to.lines.map((l) => l.id));
  return [...picked.filter((id) => !theirs.has(id)), ...addonsOn(picked, from, to)];
}

/** only this variant's ids — what is signed */
export const ownAddons = (o: CustomOption, picked: readonly string[]): string[] => picked.filter((id) => o.lines.some((l) => l.id === id));

/** what the client reads of a variant: its lines as they are offered — no costs, no hidden or blank rows, whatever their order */
const offered = (o: CustomOption): string =>
  JSON.stringify(
    activeLines(o.lines)
      .filter((l) => l.clientVisible !== false)
      .map((l) => JSON.stringify([l.name.trim(), l.description?.trim() ?? "", l.unit ?? "", String(l.quantity), l.unitPriceCents, !!l.optional, !!l.selected]))
      .sort(),
  );

type Sums = Record<string, number>;
const same = (a: CustomOption, b: CustomOption, sums: Sums): boolean => sums[a.id] === sums[b.id] && offered(a) === offered(b);

/** #5146 (the picture v3): the earlier variant this one is still a plain copy of, as far as the client can tell */
export const twinOf = (options: readonly CustomOption[], o: CustomOption, sums: Sums): CustomOption | undefined =>
  options.slice(0, Math.max(0, options.findIndex((x) => x.id === o.id))).find((x) => same(x, o, sums));

/** the first two variants the client has nothing to choose between; null — every variant says something of its own */
export function identicalPair(options: readonly CustomOption[], sums: Sums): [CustomOption, CustomOption] | null {
  for (const o of options) {
    const twin = twinOf(options, o, sums);
    if (twin) return [twin, o];
  }
  return null;
}

/** «на $570 дороже Good»: the owner's short view — whole dollars when the difference is whole, the cents are never rounded away */
export const gapMoney = (cents: number): string => fmtUsd(cents).replace(/\.00$/, "");

/** the variant's name in the panel's «Итого · Better»: a long one is cut («Premium with…», the picture v3), so the tax after it stays whole */
export function shortName(name: string): string {
  const c = Array.from(name.trim());
  return c.length <= 13 ? c.join("") : `${c.slice(0, 12).join("").trimEnd()}…`;
}
