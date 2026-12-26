/**
 * #5314 (founder 24.12: «должна быть возможность выбрать потом… показать где-то, что то или иное не было выбрано»): what the client has not
 * chosen yet. A gutter / a downspout keeps a WORKING value (the count of lengths and parts needs one) and `tbd` names the properties that are
 * not a choice: one word string («profile color»), never a list — `newDefaultsFromJson` of a build before #5314 lets a plain word through and
 * drops a list, so the mark reaches the lines an older phone draws. None — everything is chosen (every old drawing). Pure.
 */
import type { PartQty } from "@octo/estimating-engine";
import type { Drawing } from "../geometry";

export const RUN_OPEN = ["profile", "size", "color"] as const;
export const DS_OPEN = ["kind", "size", "color"] as const;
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
export const RUN_KEYS = { profile: "profile", size: "size", color: "color", finish: "color" } as const;
export const DS_KEYS = { shape: "kind", dsStyle: "kind", size: "size", color: "color", finish: "color" } as const;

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

/**
 * #5318: a drawing kept from before (the one that was signed) with what was chosen since: a gutter or a downspout that waited for a choice then
 * takes it from the same one of the drawing now — the property itself and what a choice of it settles (a gauge, the brackets, the paint); what is
 * open still stays open. One erased since was never chosen: its working values stand for a choice — it is in the drawing that was signed, and whatever
 * it is there, the drawing now has none of it. Everything else — as it was.
 */
export function withChoiceOf(then: Drawing, now: Drawing): Drawing {
  if (!anyOpen(openOf(then))) return then;
  const take = <A extends { tbd?: string }>(was: A, is: A | undefined, open: readonly string[], keysOf: Readonly<Record<string, readonly string[]>>): A => {
    if (!is) {
      const { tbd: _t, ...rest } = was;
      return rest as A;
    }
    const out = { ...was } as Record<string, unknown>;
    for (const k of open.flatMap((o) => keysOf[o] ?? [])) {
      const v = (is as Record<string, unknown>)[k];
      if (v === undefined) delete out[k];
      else out[k] = v;
    }
    const left = openWord(open.filter((k) => is.tbd?.split(" ").includes(k)));
    if (left) out.tbd = left;
    else delete out.tbd;
    return out as A;
  };
  const stock = ["profile", "size", "gauge", "hanger"], pipe = ["shape", "dsStyle", "size", "gauge", "wall"], paint = ["color", "finish"];
  const runs = new Map(now.runs.map((r) => [r.id, r])), pipes = new Map(now.downspouts.map((x) => [x.id, x]));
  return {
    ...then,
    runs: then.runs.map((r) => {
      const open = runOpen(r.attrs), is = runs.get(r.id);
      return open.length ? { ...r, attrs: take(r.attrs, is?.attrs, open, { profile: stock, size: stock, color: paint }) } : r;
    }),
    downspouts: then.downspouts.map((x) => {
      const open = x.chain ? [] : dsOpen(x), is = pipes.get(x.id);
      return open.length ? take(x, is, open, { kind: pipe, size: pipe, color: paint }) : x;
    }),
  };
}

/* ---------- what is stored: never the working value (spec 89 §4, protection А) ---------- */

/** a value no price list has: a build before #5314 reads it, finds no price and does not send; a colour — only a word on its lines */
export const TBD = "TBD";
/** the mark of a stored element, its working values («size=6 color=white») — for this build only; an older one keeps the word as it is */
const WORK = "tbdWork";
type Raw = Record<string, unknown>;
const pack = (v: Raw) => Object.entries(v).map(([k, x]) => `${k}=${encodeURIComponent(String(x))}`).join(" ");
function unpack(v: unknown): Record<string, string> {
  if (typeof v !== "string" || !v) return {};
  const out: Record<string, string> = {};
  for (const w of v.split(" ")) {
    const [k, x] = w.split("=");
    try {
      if ((k === "size" || k === "color") && x) out[k] = decodeURIComponent(x);
    } catch {
      // a broken word is no value
    }
  }
  return out;
}

/** a run's or a downspout's attributes as they are written (elements and «для новых»); nothing open — the very same object */
export function toStored<A extends object>(a: A): A {
  const x = a as Raw;
  const open = typeof x.tbd === "string" ? x.tbd.split(" ").filter(Boolean) : [];
  if (!open.length || x[WORK] !== undefined) return a;
  const hide: Raw = {};
  if (open.some((k) => k !== "color") && x.size) hide.size = x.size;
  if (open.includes("color") && x.color) hide.color = x.color;
  return { ...x, ...Object.fromEntries(Object.keys(hide).map((k) => [k, TBD])), [WORK]: pack(hide) } as A;
}

/**
 * Read back: the working values under their mark. An older build may have touched the part since: any edit there puts the company's size in
 * place of `TBD` (never a person's answer — the mark stays), a colour changes only when a person picks it (the mark goes). An element an
 * older build drew from an open one has the value `TBD` and no mark: it is open too.
 */
export function fromStored<A extends object>(a: A, kind: "run" | "ds"): A {
  const x = a as Raw;
  if (x.tbd === undefined && x[WORK] === undefined && x.size !== TBD && x.color !== TBD) return a;
  const { [WORK]: w, tbd, ...rest } = x;
  const work = unpack(w);
  const known: readonly string[] = kind === "run" ? RUN_OPEN : DS_OPEN;
  const open = new Set(typeof tbd === "string" ? tbd.split(" ").filter((k) => known.includes(k)) : []);
  if (x.size === TBD) {
    if (![...open].some((k) => k !== "color")) open.add("size");
    rest.size = work.size ?? (kind === "run" ? "5" : x.shape === "round" ? "3" : "2x3");
  }
  if (x.color === TBD) {
    open.add("color");
    rest.color = work.color ?? "white";
  } else if (work.color && x.color !== work.color) open.delete("color");
  const word = openWord(known.filter((k) => open.has(k)));
  return { ...rest, ...(word ? { tbd: word } : {}) } as A;
}

/* ---------- the count: an open part is never the same part as a chosen one ---------- */

/** the colour the count gives an open one: a stock of its own («цвет согласуем»), priced by the item for every colour */
export const OPEN_COLOR = TBD;
const MARK = "~";
const tag = (size: string, keys: readonly string[]) => (keys.length ? `${keys.includes("size") ? TBD : size}${MARK}${keys.join("+")}` : size);

/**
 * The drawing as the estimate and the supplier's order count it: the mark rides on the size — the engine carries the size into the key and
 * the properties of every part of that stock, so an open stock is a part of its own through the whole count, and no price list has it.
 */
export function openForCount(d: Drawing): Drawing {
  if (!anyOpen(openOf(d))) return d;
  return {
    ...d,
    runs: d.runs.map((r) => {
      const o = runOpen(r.attrs);
      if (!o.length) return r;
      const { tbd: _t, ...a } = r.attrs;
      return { ...r, attrs: { ...a, size: tag(a.size, o.filter((k) => k !== "color")), ...(o.includes("color") && a.color ? { color: OPEN_COLOR } : {}) } };
    }),
    downspouts: d.downspouts.map((x) => {
      const o = dsOpen(x);
      if (!o.length) return x;
      const { tbd: _t, ...a } = x;
      return { ...a, size: tag(a.size, o.filter((k) => k !== "color")), ...(o.includes("color") && a.color ? { color: OPEN_COLOR } : {}) };
    }),
  };
}

/** the open properties a counted part depends on; none — [] */
export const openInSize = (s: string | undefined): string[] => (s?.includes(MARK) ? s.split(MARK)[1]!.split("+") : []);
export function openInPart(p: Pick<PartQty, "attrs">): string[] {
  return [...new Set([p.attrs.size, p.attrs.gutterSize].flatMap(openInSize))];
}
/** the one line an open stock has in the estimate — its feet; its fittings come with the choice (their number depends on it) */
export const openStockLine = (p: Pick<PartQty, "key" | "unit">) => p.unit === "ft" && /^(gutter|ds)\./.test(p.key);

/** what counts by the choice though it carries none in its properties: sealant, screws, a cut corner of the gutter; an anchor, a bend of the pipe */
const BY_RUN = /^(sealant|soldering_kit|screw\.|rivet\.|paint\.|labor\.(corner_cut|solder|outlet_cut)$)/;
const BY_DS = /^(sealant|screw\.|rivet\.|paint\.|anchor\.|labor\.(bend|outlet_cut)$)/;
/** the parts the estimate may write: of an open stock its feet alone, and nothing whose number depends on the choice (they come with it) */
export function countable(parts: readonly PartQty[]): PartQty[] {
  const run = parts.some((p) => p.key.startsWith("gutter.") && openInPart(p).length);
  const ds = parts.some((p) => p.key.startsWith("ds.") && openInPart(p).length);
  if (!run && !ds) return [...parts];
  return parts.filter((p) => (openInPart(p).length ? openStockLine(p) : !(run && BY_RUN.test(p.key)) && !(ds && BY_DS.test(p.key))));
}
/** one property is not open any more (or can not be: bare metal has no colour) */
export function withoutOpen<A extends { tbd?: string }>(n: A, key: string): A {
  if (!n.tbd?.split(" ").includes(key)) return n;
  const { tbd, ...rest } = n;
  const left = openWord(tbd.split(" ").filter((k) => k !== key));
  return (left ? { ...rest, tbd: left } : rest) as A;
}
export const noColorOpen = <A extends { tbd?: string }>(n: A, bare: boolean): A => (bare ? withoutOpen(n, "color") : n);
