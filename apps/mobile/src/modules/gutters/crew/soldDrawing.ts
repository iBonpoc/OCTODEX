/**
 * #5173 (docs/specs/91): the crew does what is SOLD. A signed estimate says what and how much; the drawing says where and under which number.
 * Here one drawing is held against its lines of the signed option:
 * - a part taken out of the estimate, or an add-on the client did not take, leaves the drawing too — with everything that hangs on it (a
 *   downspout's sticks, straps and screws): the crew is never told to do it;
 * - they cannot be told together — the quantity was changed by hand, the size or the colour is another one, the drawing was edited after
 *   the signature — `differs`: the sheet then says the estimate's own lines and uses the drawing for the place only;
 * - nothing is lost silently: a sold material line with no part in the drawing is kept as it is written (`kept`).
 * The lines are found by the module's own key, never by name; a key of an older version (no colour, no storey) still finds its part.
 * Pure; no price is read here.
 */
import { computeGutterParts, type CustomLine, type GutterRulesOverride, type PartQty } from "@octo/estimating-engine";
import { MILL_ONLY } from "../canvas/attrs";
import type { CornerChoice, Drawing } from "../geometry";
import { toMeasurement } from "../geometry";
import { matchAttrs, matchKey } from "../prices";

/** a thing to take along: the part and how many; `names` — the estimate's words for it (a line of the same thing written by hand is added) */
export interface Need { part: PartQty; qty: number; sides?: Record<string, number>; names?: string[] }
export interface SoldDrawing {
  /** the drawing without what is not sold */
  d: Drawing;
  /** gutters nobody works on: they stand on the plan as the house's outline, without a number */
  idle: ReadonlySet<string>;
  splash: boolean;
  caps: boolean;
  needs: Need[];
  kept: CustomLine[];
  /** what is only bought and stands for no line of the estimate (screws, rivets, paint) — in the sold colour; for a sheet that says the
   *  estimate's own lines */
  small: Need[];
  differs: boolean;
}

/** #5333: what the drawing says is still to be chosen («profile size color»): the value under it only counts, it is not the choice */
export const openOf = (a: object) => new Set(String((a as { tbd?: unknown }).tbd ?? "").split(/\s+/).filter(Boolean));
/** the engine's own mark of a colour still open (#5333) */
export const OPEN_COLOR = "TBD";
/** an open colour is open in every part made of it: never the colour it is only counted by */
export function withOpenColors(d: Drawing): Drawing {
  const of = <T extends { color?: string; material?: string }>(a: T, painted = true): T => (openOf(a).has("color") || (painted && !a.color?.trim() && !MILL_ONLY.has(a.material ?? "")) ? { ...a, color: OPEN_COLOR } : a);
  return { ...d, runs: d.runs.map((r) => ({ ...r, attrs: of(r.attrs) })), downspouts: d.downspouts.map((z) => of(z, !z.chain && !z.outletOnly)) };
}

type Props = Record<string, string>;
const propsOf = (key: string): Props => Object.fromEntries(key.split("|").map((x, i) => (i ? [x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)] : ["unit", x])));
/** an older key says less than today's (no colour, no storey): all it says is true of the part */
const older = (line: Props, part: Props) =>
  (line.part ?? line.work) === (part.part ?? part.work) && Object.entries(line).every(([k, v]) => part[k] === v || (k === "color" && part[k] === OPEN_COLOR));
const keyOf = (l: CustomLine) => String((l.source as { key?: unknown } | undefined)?.key ?? "");
const num = (v: unknown) => Number(v) || 0;

/** the things drawn by the person: their counts are the drawing's own, not a rule's */
const DRAWN = new Set(["gutter", "downspout", "guard_run", "rain_chain", "end_cap", "outlet", "elbow", "splash_block", "extension", "drain_adapter"]);
/** sold by the foot: a quantity changed by hand is another amount of work */
const BY_FOOT = new Set(["gutter", "downspout", "guard_run", "rain_chain"]);
/** the sheet's own words are ±1′: a difference within it is none */
const SAME_FT = 1;

/** the parts of a drawing that are bought: the supplier order's, and a guard sold by the foot when no pieces of it are bought */
const bought = (parts: readonly PartQty[]) => {
  const pieces = parts.some((p) => p.use === "purchase" && p.attrs.part === "guard");
  return parts.filter((p) => p.kind === "material" && (p.use !== "estimate" || (!pieces && matchAttrs(p).part === "guard_run")));
};
/** the client's line a bought part stands for: the coil — the gutter, the stick — the downspout, the guard's pieces — the guard */
function parentKey(p: PartQty): string | undefined {
  const head = p.key.split(".")[0];
  if (p.use !== "purchase") return undefined;
  const drop = (part: string, ...out: string[]) => matchKey({ ...p, unit: "ft", attrs: { ...Object.fromEntries(Object.entries(p.attrs).filter(([k]) => !out.includes(k))), part } });
  if (head === "coil" || head === "section") return drop("gutter", "buy", "lengthIn");
  if (head === "dsstick") return drop("downspout", "stickIn");
  if (p.attrs.part === "guard") return drop("guard_run", "lengthIn");
  return undefined;
}

function gather(parts: readonly PartQty[]): Map<string, Need> {
  const out = new Map<string, Need>();
  for (const p of bought(parts)) {
    const key = `${p.use === "purchase" ? `buy|${p.key.split(".")[0]}|` : ""}${matchKey(p)}`;
    const n = out.get(key) ?? { part: p, qty: 0 };
    n.qty += num(p.qty);
    const side = p.attrs.part === "end_cap" ? p.attrs.side : undefined;
    if (side === "L" || side === "R") n.sides = { ...n.sides, [side]: (n.sides?.[side] ?? 0) + num(p.qty) };
    out.set(key, n);
  }
  return out;
}
/** a splash guard bent of the coil is in the coil */
const inCoil = (p: PartQty, over: GutterRulesOverride) => p.attrs.part === "splash_guard" && num(over.splashCoilIn) > 0;

/** no signature yet: the drawing itself */
export function drawnOnly(d: Drawing, over: GutterRulesOverride, corner: CornerChoice): SoldDrawing {
  const parts = computeGutterParts(toMeasurement(d, corner), over).parts;
  return { d, idle: new Set(), splash: true, caps: true, kept: [], small: [], differs: false, needs: [...gather(parts).values()].filter((n) => n.qty > 0 && !inCoil(n.part, over)) };
}

/** `lines` — the module's lines of this drawing in the signed option, `sold` — the ones of them the client took */
export function soldDrawing(d0: Drawing, lines: readonly CustomLine[], sold: ReadonlySet<CustomLine>, over: GutterRulesOverride, corner: CornerChoice): SoldDrawing {
  const all = computeGutterParts(toMeasurement(d0, corner), over).parts;
  const said = lines.map((l) => ({ l, key: keyOf(l), props: propsOf(keyOf(l)) }));
  const linesOf = (key: string) => {
    const exact = said.filter((x) => x.key === key);
    if (exact.length) return exact;
    const props = propsOf(key);
    return said.filter((x) => older(x.props, props));
  };
  const soldOf = (key: string) => linesOf(key).filter((x) => sold.has(x.l));
  const kindOf = (x: { props: Props }) => x.props.part ?? "";
  const anySold = (kind: string) => said.some((x) => kindOf(x) === kind && sold.has(x.l));
  /** not sold: its line is out or not taken; no line at all — only when nothing of its kind is sold (else the two just differ) */
  const out = (p: PartQty | undefined, kind: string) => (p ? (linesOf(matchKey(p)).length ? !soldOf(matchKey(p)).length : !anySold(kind)) : false);

  const partOf = (p: PartQty) => matchAttrs(p).part ?? "";
  const fits = (el: object, p: PartQty, names: Record<string, string> = {}) =>
    Object.entries(p.attrs).every(([k, v]) => { const x = (el as Record<string, unknown>)[names[k] ?? k]; return k === "part" || x === undefined || String(x) === v; });
  const find = (kind: string, el: object, names?: Record<string, string>) => all.find((p) => p.kind === "material" && p.use !== "purchase" && partOf(p) === kind && fits(el, p, names));
  const work = (name: string, story: unknown) => {
    const of = all.filter((p) => p.kind === "labor" && p.attrs.work === name);
    const p = of.find((q) => !q.attrs.story || q.attrs.story === String(num(story) || 1)) ?? of[0];
    return !!p && soldOf(matchKey(p)).length > 0;
  };

  const idle = new Set<string>();
  const runs = d0.runs.map((r) => {
    const off = work("tearoff", r.attrs.story);
    const attrs = {
      ...r.attrs,
      ...(r.attrs.tearOff && !off ? { tearOff: undefined } : {}),
      ...(r.attrs.tearOffGuard && !work("guard_remove", undefined) ? { tearOffGuard: undefined } : {}),
      ...((r.attrs.guardsIn ?? 0) > 0 && out(find("guard_run", r.attrs, { guard: "guardType" }), "guard_run") ? { guardsIn: 0 } : {}),
    };
    const unsold = r.attrs.install === false ? !off : out(find("gutter", r.attrs), "gutter");
    if (!unsold) return { ...r, attrs };
    // only the old one is sold to come off — it only comes off; neither — the house's outline
    if (r.attrs.install !== false && attrs.tearOff) return { ...r, attrs: { ...attrs, install: false } };
    idle.add(r.id);
    return { ...r, attrs };
  }) as Drawing["runs"];
  const runOf = new Map(runs.map((r) => [r.id, r]));
  const downspouts = d0.downspouts.flatMap((z) => {
    const r = runOf.get(z.runId);
    if (!r) return [];
    const off = work("tearoff_ds", r.attrs.story);
    const x = z.tearOff && !off ? { ...z, tearOff: undefined } : z;
    const kind = z.chain ? "rain_chain" : z.outletOnly ? "outlet" : "downspout";
    const unsold = z.install === false ? !off : out(find(kind, z), kind);
    if (!unsold) return [x];
    return z.install !== false && x.tearOff ? [{ ...x, install: false as const }] : [];
  }) as Drawing["downspouts"];
  const d: Drawing = { ...d0, runs, downspouts };

  /* what to take: counted by the engine for the sold drawing; an idle gutter is nobody's stock (one with a sold downspout stays: the downspout hangs on it) */
  const held = new Set(downspouts.map((z) => z.runId));
  const parts = computeGutterParts(toMeasurement({ ...d, runs: runs.map((r) => (idle.has(r.id) && !held.has(r.id) ? { ...r, attrs: { ...r.attrs, install: false } } : r)) as Drawing["runs"] }, corner), over).parts;
  const used = new Set<CustomLine>();
  const needs: Need[] = [];
  for (const n of gather(parts).values()) {
    const parent = parentKey(n.part);
    if (n.part.use === "purchase" && !parent) {
      needs.push(n);
      continue;
    }
    const of = soldOf(parent ?? matchKey(n.part));
    of.forEach((x) => used.add(x.l));
    if (!of.length || inCoil(n.part, over)) continue;
    if (parent) {
      needs.push(n);
      continue;
    }
    // the estimate's own quantity: changed by hand — kept (an older line that stands for several parts says only their sum)
    const qty = of.reduce((s, x) => s + num(x.l.quantity), 0);
    const several = of.some((x) => x.key !== matchKey(n.part)) && bought(parts).filter((p) => older(of[0]!.props, propsOf(matchKey(p)))).length > 1;
    needs.push({ part: n.part, qty: several ? n.qty : qty, names: of.map((x) => x.l.name), ...(n.sides && (several || Math.abs(qty - n.qty) < 1e-6) ? { sides: n.sides } : {}) });
  }

  /* do the two tell the same? */
  const total = new Map<string, number>();
  for (const p of all) if (p.use !== "purchase") total.set(matchKey(p), (total.get(matchKey(p)) ?? 0) + num(p.qty));
  const near = (a: number, b: number, unit: string | undefined) => Math.abs(a - b) <= (unit === "ft" ? SAME_FT : 1e-6);
  const today = [...total.keys()];
  let differs = today.some((k) => propsOf(k).part === "gutter" && !linesOf(k).length && anySold("gutter")) || today.some((k) => propsOf(k).part === "downspout" && !linesOf(k).length && anySold("downspout"));
  for (const x of said) {
    const kind = kindOf(x), src = x.l.source as { gone?: unknown; qty?: unknown };
    if (!DRAWN.has(kind) || src.gone) continue;
    const mates = today.filter((k) => k === x.key || (!total.has(x.key) && older(x.props, propsOf(k))));
    if (!mates.length) {
      if (sold.has(x.l)) differs = true;
      continue;
    }
    if (inCoil({ attrs: { part: kind } } as unknown as PartQty, over)) continue;
    const drawn = mates.reduce((s, k) => s + total.get(k)!, 0), same = said.filter((y) => y.key === x.key && !(y.l.source as { gone?: unknown }).gone);
    // written by the module for another drawing than today's
    if (same.length === 1 && src.qty !== undefined && !near(num(src.qty), drawn, x.props.unit)) differs = true;
    if (BY_FOOT.has(kind) && sold.has(x.l) && !near(same.reduce((s, y) => s + num(y.l.quantity), 0), drawn, x.props.unit)) differs = true;
  }
  const colors = new Set(said.filter((x) => sold.has(x.l) && x.props.color).map((x) => x.props.color!));
  const inSold = (n: Need): Need => {
    const { color, ...rest } = n.part.attrs;
    if (!color || !colors.size || colors.has(color)) return n;
    return { ...n, part: { ...n.part, attrs: colors.size === 1 ? { ...rest, color: [...colors][0]! } : rest } };
  };
  const splash = all.find((p) => p.attrs.part === "splash_guard"), cap = all.find((p) => p.attrs.part === "end_cap");
  return {
    d, idle, splash: !out(splash, "splash_guard"), caps: !out(cap, "end_cap"),
    needs: needs.filter((n) => n.qty > 0),
    // a line of what is still drawn but hangs on a part nobody bought (the straps of a declined downspout) goes with it
    kept: said.filter((x) => sold.has(x.l) && x.l.group === "material" && !used.has(x.l) && !today.some((k) => k === x.key || older(x.props, propsOf(k)))).map((x) => x.l),
    small: needs.filter((n) => n.part.use === "purchase" && !parentKey(n.part) && n.qty > 0).map(inSold),
    differs,
  };
}
