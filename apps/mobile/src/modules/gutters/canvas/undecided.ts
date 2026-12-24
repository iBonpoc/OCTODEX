/**
 * #5314 (founder 24.12: «должна быть возможность выбрать потом… показать где-то, что то или иное не было выбрано»): what the client has not
 * chosen yet. A gutter / a downspout keeps a WORKING value (the count of lengths and parts needs one) and `tbd` names the properties that are
 * not a choice: one word string («profile color»), never a list — `newDefaultsFromJson` of a build before #5314 lets a plain word through and
 * drops a list, so the mark reaches the lines an older phone draws. None — everything is chosen (every old drawing). Pure.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { Drawing } from "../geometry";

export const RUN_OPEN = ["profile", "material", "size", "color"] as const;
export const DS_OPEN = ["kind", "material", "size", "color"] as const;
export type RunOpen = (typeof RUN_OPEN)[number];
export type DsOpen = (typeof DS_OPEN)[number];

const read = <K extends string>(known: readonly K[], v: unknown): K[] => (typeof v === "string" ? known.filter((x) => v.split(" ").includes(x)) : []);
export const runOpen = (a: { tbd?: unknown }): RunOpen[] => read(RUN_OPEN, a.tbd);
export const dsOpen = (a: { tbd?: unknown }): DsOpen[] => read(DS_OPEN, a.tbd);
/** the stored word; nothing open — no key */
export const openWord = (keys: readonly string[]): string | undefined => (keys.length ? [...new Set(keys)].join(" ") : undefined);

/** a change that picks a property closes its mark (unless the change writes the mark itself) */
export function closePicked<A extends { tbd?: string }>(n: A, patch: object, keysOf: Readonly<Record<string, string>>): A {
  if ("tbd" in patch || !n.tbd) return n;
  const picked = new Set(Object.keys(patch).map((k) => keysOf[k]).filter(Boolean));
  const left = openWord(n.tbd.split(" ").filter((k) => !picked.has(k)));
  if (left === n.tbd) return n;
  const { tbd: _t, ...rest } = n;
  return (left ? { ...rest, tbd: left } : rest) as A;
}
export const RUN_KEYS = { profile: "profile", material: "material", size: "size", color: "color", finish: "color" } as const;
export const DS_KEYS = { shape: "kind", dsStyle: "kind", material: "material", size: "size", color: "color", finish: "color" } as const;

/** what is open in the whole drawing, in the order it is asked */
export interface OpenChoices { run: RunOpen[]; ds: DsOpen[] }
export function openOf(d: Pick<Drawing, "runs" | "downspouts">): OpenChoices {
  const run = new Set(d.runs.flatMap((r) => runOpen(r.attrs)));
  const ds = new Set(d.downspouts.filter((x) => !x.chain).flatMap((x) => dsOpen(x)));
  return { run: RUN_OPEN.filter((k) => run.has(k)), ds: DS_OPEN.filter((k) => ds.has(k)) };
}
export const anyOpen = (o: OpenChoices) => o.run.length + o.ds.length > 0;
/** the open choices the price depends on (the colour does not while the company prices one item for every colour) */
export const pricedOpen = (o: OpenChoices): OpenChoices => ({ run: o.run.filter((k) => k !== "color"), ds: o.ds.filter((k) => k !== "color") });

/* ---------- the count: an open part is never the same part as a chosen one ---------- */

/** the colour the count gives an open one: a stock of its own («цвет согласуем»), priced by the item for every colour */
export const OPEN_COLOR = "undecided";
const MARK = "~";
const tag = (size: string, keys: readonly string[]) => (keys.length ? `${size}${MARK}${keys.join("+")}` : size);

/**
 * The drawing as the estimate and the supplier's order count it. PROBE: the mark rides on the size (the engine carries the size into the key
 * and the properties of every part of that stock); in the build it is a field of the engine's stock (spec 89 §3).
 */
export function openForCount(d: Drawing): Drawing {
  if (!anyOpen(openOf(d))) return d;
  return {
    ...d,
    runs: d.runs.map((r) => {
      const o = runOpen(r.attrs);
      const { tbd: _t, ...a } = r.attrs;
      return { ...r, attrs: { ...a, size: tag(a.size, o.filter((k) => k !== "color")), ...(o.includes("color") && a.color ? { color: OPEN_COLOR } : {}) } };
    }),
    downspouts: d.downspouts.map((x) => {
      const o = dsOpen(x);
      const { tbd: _t, ...a } = x;
      return { ...a, size: tag(a.size, o.filter((k) => k !== "color")), ...(o.includes("color") && a.color ? { color: OPEN_COLOR } : {}) };
    }),
  };
}

/** the open properties a counted part depends on; none — [] */
export function openInPart(p: Pick<PartQty, "attrs">): string[] {
  return [...new Set([p.attrs.size, p.attrs.gutterSize].flatMap((s) => (s?.includes(MARK) ? s.split(MARK)[1]!.split("+") : [])))];
}
/** the one line an open stock has in the estimate — its feet; its fittings come with the choice (their number depends on it) */
export const openStockLine = (p: Pick<PartQty, "key" | "unit">) => p.unit === "ft" && /^(gutter|ds)\./.test(p.key);

/** what counts by the choice though it carries none in its properties: sealant, screws, a cut corner of the gutter; an anchor, a bend of the pipe */
const BY_RUN = /^(sealant|soldering_kit|screw\.|rivet\.|paint\.|labor\.(corner_cut|solder|outlet_cut)$)/;
const BY_DS = /^(sealant|screw\.|rivet\.|anchor\.|labor\.(bend|outlet_cut)$)/;
/** the parts the estimate may write: of an open stock its feet alone, and nothing whose number depends on the choice (they come with it) */
export function countable(parts: readonly PartQty[]): PartQty[] {
  const run = parts.some((p) => p.key.startsWith("gutter.") && openInPart(p).length);
  const ds = parts.some((p) => p.key.startsWith("ds.") && openInPart(p).length);
  if (!run && !ds) return [...parts];
  return parts.filter((p) => (openInPart(p).length ? openStockLine(p) : !(run && BY_RUN.test(p.key)) && !(ds && BY_DS.test(p.key))));
}
/** bare metal has no colour: nothing to choose */
export function noColorOpen<A extends { tbd?: string }>(n: A, bare: boolean): A {
  if (!bare || !n.tbd) return n;
  const { tbd, ...rest } = n;
  const left = openWord(tbd.split(" ").filter((k) => k !== "color" && k));
  return (left ? { ...rest, tbd: left } : rest) as A;
}
