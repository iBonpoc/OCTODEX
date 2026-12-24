/**
 * #5146 Б1 (founder 24.12, the picture b1-good-better): what one variant has against the first one, and the client's add-ons
 * carried from variant to variant. Pure; no money is counted here — the sums stay the engine's (`optionTotals`).
 * A copy of a variant has fresh ids (`cloneOption`), so a line is known across variants by its title and unit
 * (the second «Downspout» of one is the second «Downspout» of the other).
 */
import { activeLines, type CustomLine, type CustomOption } from "@octo/estimating-engine";
import { lineDetails, lineTitleParts } from "./lineCard";

function byKey(o: CustomOption, optional: boolean): Map<string, CustomLine> {
  const seen = new Map<string, number>();
  const out = new Map<string, CustomLine>();
  for (const l of activeLines(o.lines)) {
    if (!!l.optional !== optional) continue;
    const base = `${lineTitleParts(l.name).title.trim().toLowerCase()}|${l.unit ?? ""}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(`${base}|${n}`, l);
  }
  return out;
}

/** the names of what a variant includes (add-ons are offers, not included) */
export const includedNames = (o: CustomOption): string[] => [...byKey(o, false).values()].map((l) => lineTitleParts(l.name).title);

export type LineChange =
  | { kind: "qty"; name: string; from: CustomLine; to: CustomLine }
  | { kind: "price"; name: string; from: CustomLine; to: CustomLine }
  | { kind: "details"; name: string; details?: string };

export function compareOptions(base: CustomOption, o: CustomOption): { added: string[]; removed: string[]; changed: LineChange[] } {
  const a = byKey(base, false);
  const b = byKey(o, false);
  const title = (l: CustomLine) => lineTitleParts(l.name).title;
  const added = [...b].filter(([k]) => !a.has(k)).map(([, l]) => title(l));
  const removed = [...a].filter(([k]) => !b.has(k)).map(([, l]) => title(l));
  const changed: LineChange[] = [];
  for (const [k, to] of b) {
    const from = a.get(k);
    if (!from) continue;
    const name = title(to);
    if (String(from.quantity) !== String(to.quantity)) changed.push({ kind: "qty", name, from, to });
    else if (from.unitPriceCents !== to.unitPriceCents) changed.push({ kind: "price", name, from, to });
    else if (lineDetails(from.name, from.description) !== lineDetails(to.name, to.description)) changed.push({ kind: "details", name, details: lineDetails(to.name, to.description) });
  }
  return { added, removed, changed };
}

/**
 * The add-ons chosen in `to` when the client goes there from `from`: an add-on both have follows what stands in `from`; one only
 * `to` has keeps what was picked in it. `picked` — every add-on id picked so far, of any variant.
 */
export function addonsOn(picked: readonly string[], from: CustomOption, to: CustomOption): string[] {
  const src = byKey(from, true);
  const there = byKey(to, true);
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
