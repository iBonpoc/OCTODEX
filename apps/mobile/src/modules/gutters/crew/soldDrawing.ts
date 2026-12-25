/**
 * #5173 (docs/specs/91): the crew does what is SOLD. A signed estimate says what and how much; the drawing says where and under which number.
 * Here one drawing is held against its lines of the signed option:
 * - a part taken out of the estimate, or an add-on the client did not take, leaves the drawing too — with everything that hangs on it (a
 *   downspout's sticks, straps and screws): the crew is never told to do it;
 * - what is left is counted again by the engine and held against the sold lines, every work and every part the sheet names: they cannot be
 *   told together — a quantity, a work or an item was changed by hand, the size or the colour is another one, the drawing was edited after the
 *   signature — `differs`: the sheet then says the estimate's own lines and uses the drawing for the place only;
 * - what is NO difference (the coordinator 25.12: a banner on an honest estimate is not read any more): a work with no line at all beside its
 *   sold part — the price is for all of it; a line by another name — its words stand instead of the sheet's (`words`);
 * - `cut` — something drawn is not sold: said only while the estimate has no line of a person's own at all (crewSheet.ts asks);
 * - nothing is lost silently: a sold material line with no part in the drawing is kept as it is written (`kept`).
 * The lines are found by the module's own key, never by name; a key of an older version (no colour, no storey) still finds its part.
 * Pure; no price is read here.
 */
import { computeGutterParts, type CustomLine, type GutterRulesOverride, type PartQty } from "@octo/estimating-engine";
import { MILL_ONLY } from "../canvas/attrs";
import type { CornerChoice, Drawing } from "../geometry";
import { toMeasurement } from "../geometry";
import { tFor } from "@/i18n/translate";
import { matchAttrs, matchKey, partName } from "../prices";

/** a thing to take along: the part and how many; `names` — the estimate's words for it (a line of the same thing written by hand is added) */
export interface Need { part: PartQty; qty: number; sides?: Record<string, number>; names?: string[] }
export interface SoldDrawing {
  /** the drawing without what is not sold */
  d: Drawing;
  /** gutters nobody works on: they stand on the plan as the house's outline, without a number */
  idle: ReadonlySet<string>;
  /** how many the crew puts up — one number for the row and for the list to take */
  splash: number;
  caps: number;
  needs: Need[];
  kept: CustomLine[];
  /** what is only bought and stands for no line of the estimate (screws, rivets, paint) — in the sold colour; for a sheet that says the
   *  estimate's own lines */
  small: Need[];
  /** the estimate's name for a thing whose line is called otherwise than the module calls it: `up:` / `off:` / `goff:` / `guard:` a gutter's
   *  id, `ds:` / `dsoff:` a downspout's, `corner`, or the part — said INSTEAD of the sheet's words */
  words: ReadonlyMap<string, string[]>;
  /** … and such works that have no row of their own (installing, hauling) */
  works: CustomLine[];
  /** something drawn was left out as not sold */
  cut: boolean;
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
/** the parts the sheet's rows name with their number: their lines must say the same (a hanger's quantity is only its own row) */
const NAMED = new Set(["gutter", "downspout", "guard_run", "rain_chain", "splash_block", "extension"]);
/** counted at the downspout, also at one hung on a gutter that is not sold */
const AT_DS = new Set(["downspout", "rain_chain", "outlet", "splash_block", "extension", "outlet_cut", "bend", "tearoff_ds", "haul"]);
/** a work the sheet does not name: with no line of its own nothing wrong is said */
const UNSAID = new Set(["outlet_cut", "bend", "solder"]);
/** a line whose thing has a number in the sheet's rows */
const isTold = (props: Props) => !!props.work || NAMED.has(props.part ?? "") || ["end_cap", "splash_guard", "outlet"].includes(props.part ?? "");
export const toldLine = (l: CustomLine) => isTold(propsOf(keyOf(l)));
/** a work that is often in the price of its part: no line of it at all beside the sold part is no difference */
const ALL_IN = new Set(["install", "corner_cut", "downspout", "guard_install", "haul"]);
/**
 * `as` — the line's name is the module's; `named` — another one: renamed or another item picked into it («Заменить»), nobody can tell and nobody
 * has to — the sheet says the estimate's words for it and never its own size, metal or colour; `other` — another unit, or no name at all: the
 * quantity says nothing. An older server (before 20261226460000) and an older cache give a technician the mark without the module's name: the
 * line is then held against the name the module gives this part itself.
 */
function fateOf(l: CustomLine, part: PartQty | undefined): "as" | "named" | "other" {
  const s = l.source as { name?: unknown; unit?: unknown };
  if (!l.name.trim() || (typeof s.unit === "string" && s.unit !== l.unit)) return "other";
  const ours = typeof s.name === "string" ? s.name === l.name : !!part && (["en", "ru", "es"] as const).some((x) => partName(tFor(x), part) === l.name);
  return ours ? "as" : "named";
}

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

const qtyOf = (parts: readonly PartQty[], part: string) => parts.reduce((s, p) => s + (p.kind === "material" && p.use !== "purchase" && p.attrs.part === part ? num(p.qty) : 0), 0);

/** no signature yet: the drawing itself */
export function drawnOnly(d: Drawing, over: GutterRulesOverride, corner: CornerChoice): SoldDrawing {
  const parts = computeGutterParts(toMeasurement(d, corner), over).parts;
  return { d, idle: new Set(), splash: qtyOf(parts, "splash_guard"), caps: qtyOf(parts, "end_cap"), kept: [], small: [], words: new Map(), works: [], cut: false, differs: false, needs: [...gather(parts).values()].filter((n) => n.qty > 0 && !inCoil(n.part, over)) };
}

/** `lines` — the module's lines of this drawing in the signed option, `sold` — the ones of them the client took */
export function soldDrawing(d0: Drawing, lines: readonly CustomLine[], sold: ReadonlySet<CustomLine>, over: GutterRulesOverride, corner: CornerChoice): SoldDrawing {
  const all = computeGutterParts(toMeasurement(d0, corner), over).parts;
  const said = lines.map((l) => {
    const key = keyOf(l), props = propsOf(key);
    return { l, key, props, fate: fateOf(l, all.find((p) => p.use !== "purchase" && (matchKey(p) === key || older(props, propsOf(matchKey(p)))))) };
  });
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
  let cut = false;
  const runs = d0.runs.map((r) => {
    const off = work("tearoff", r.attrs.story);
    const attrs = {
      ...r.attrs,
      ...(r.attrs.tearOff && !off ? { tearOff: undefined } : {}),
      ...(r.attrs.tearOffGuard && !work("guard_remove", undefined) ? { tearOffGuard: undefined } : {}),
      ...((r.attrs.guardsIn ?? 0) > 0 && out(find("guard_run", r.attrs, { guard: "guardType" }), "guard_run") ? { guardsIn: 0 } : {}),
    };
    const unsold = r.attrs.install === false ? !off : out(find("gutter", r.attrs), "gutter");
    if (unsold || (["tearOff", "tearOffGuard", "guardsIn"] as const).some((k) => attrs[k] !== r.attrs[k])) cut = true;
    if (!unsold) return { ...r, attrs };
    // only the old one is sold to come off — it only comes off; neither — the house's outline
    if (r.attrs.install !== false && attrs.tearOff) return { ...r, attrs: { ...attrs, install: false } };
    idle.add(r.id);
    return { ...r, attrs };
  }) as Drawing["runs"];
  const runOf = new Map(runs.map((r) => [r.id, r]));
  /** the foot of a downspout nobody bought: not named (a drain is a place, it stays) */
  const noFoot = new Set(["splash_block", "extension"].filter((k) => all.some((p) => partOf(p) === k) && !anySold(k)));
  const downspouts = d0.downspouts.flatMap((z) => {
    const r = runOf.get(z.runId);
    if (!r) return [];
    const off = work("tearoff_ds", r.attrs.story);
    const bare = z.install !== false && !!z.bottom && noFoot.has(z.bottom.kind);
    const x = { ...z, ...(z.tearOff && !off ? { tearOff: undefined } : {}), ...(bare ? { bottom: { kind: "none" as const } } : {}) };
    const kind = z.chain ? "rain_chain" : z.outletOnly ? "outlet" : "downspout";
    const unsold = z.install === false ? !off : out(find(kind, z), kind);
    if (unsold || bare || x.tearOff !== z.tearOff) cut = true;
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
    // the line is called otherwise: it is taken along as it is written (`kept`)
    if (of.some((x) => x.fate !== "as")) continue;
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
  /* 1. the lines against the drawing they were made of: it was edited after them */
  let differs = false;
  for (const x of said) {
    const kind = kindOf(x), src = x.l.source as { gone?: unknown; qty?: unknown };
    if ((!DRAWN.has(kind) && !x.props.work) || src.gone) continue;
    const mates = today.filter((k) => k === x.key || (!total.has(x.key) && older(x.props, propsOf(k))));
    if (!mates.length) {
      if (sold.has(x.l)) differs = true;
      continue;
    }
    const drawn = mates.reduce((s, k) => s + total.get(k)!, 0), same = said.filter((y) => y.key === x.key && !(y.l.source as { gone?: unknown }).gone);
    if (same.length === 1 && src.qty !== undefined && !near(num(src.qty), drawn, x.props.unit)) differs = true;
  }
  /* 2. what the sheet is about to say, counted by the engine, against what is sold */
  const count = (of: typeof runs) => computeGutterParts(toMeasurement({ ...d, runs: of as Drawing["runs"], downspouts: downspouts.filter((z) => of.some((r) => r.id === z.runId)) as Drawing["downspouts"] }, corner), over).parts;
  const busy = count(runs.filter((r) => !idle.has(r.id))), hung = [...idle].some((id) => held.has(id)) ? count(runs.filter((r) => !idle.has(r.id) || held.has(r.id))) : busy;
  const outlets = downspouts.some((z) => z.outletOnly);
  const named = (x: Props) => !!x.work || NAMED.has(x.part ?? "") || (outlets && x.part === "outlet");
  const shown = new Map<string, number>();
  for (const [parts, ds] of [[busy, false], [hung, true]] as const)
    for (const p of parts) {
      const key = matchKey(p), x = propsOf(key);
      if (p.use !== "purchase" && named(x) && AT_DS.has(x.work ?? x.part ?? "") === ds && num(p.qty) > 0) shown.set(key, (shown.get(key) ?? 0) + num(p.qty));
    }
  for (const key of shown.keys()) {
    const name = propsOf(key).work ?? "";
    if (!soldOf(key).length && !UNSAID.has(name) && !(ALL_IN.has(name) && !said.some((x) => x.props.work === name))) differs = true;
  }
  const taken = said.filter((x) => sold.has(x.l));
  for (const x of taken) {
    if (isTold(x.props) && x.fate === "other") differs = true;
    if (!named(x.props)) continue;
    const says = taken.filter((y) => y.key === x.key).reduce((s, y) => s + num(y.l.quantity), 0);
    const does = [...shown].reduce((s, [k, q]) => s + (linesOf(k).some((y) => y.key === x.key) ? q : 0), 0);
    if (!near(says, does, x.props.unit)) differs = true;
  }
  // end caps and splash guards: the estimate's number — in the row and in the list to take alike
  const soldQty = (kind: string) => taken.reduce((s, x) => s + (kindOf(x) === kind ? num(x.l.quantity) : 0), 0);
  const caps = soldQty("end_cap"), splash = soldQty("splash_guard");
  if ((caps > 0 && !qtyOf(busy, "end_cap")) || (splash > 0 && !qtyOf(hung, "splash_guard"))) differs = true;
  if ((!caps && qtyOf(all, "end_cap")) || (!splash && qtyOf(all, "splash_guard"))) cut = true;
  /* a line by another name: its words stand in the row of its thing; a work with no row of its own is said in `works` */
  const renamed = taken.filter((x) => x.fate === "named"), words = new Map<string, string[]>(), works: CustomLine[] = [];
  for (const x of renamed) {
    let told = false;
    const say = (id: string) => (told = true, words.set(id, [...new Set([...(words.get(id) ?? []), x.l.name])]));
    const its = (kind: string, el: object, names?: Record<string, string>) => { const p = find(kind, el, names); return !!p && soldOf(matchKey(p)).includes(x); };
    const storey = (r: { attrs: { story?: unknown } } | undefined) => !x.props.story || x.props.story === String(num(r?.attrs.story) || 1);
    const { part, work: w } = x.props;
    for (const r of runs) {
      if (part === "gutter" && its("gutter", r.attrs)) say(`up:${r.id}`);
      if (part === "guard_run" && its("guard_run", r.attrs, { guard: "guardType" })) say(`guard:${r.id}`);
      if (w === "tearoff" && storey(r) && (r.attrs.tearOff || r.attrs.install === false)) say(`off:${r.id}`);
      if (w === "guard_remove" && r.attrs.tearOffGuard) say(`goff:${r.id}`);
    }
    for (const z of downspouts) {
      if ((part === "downspout" || part === "rain_chain" || (part === "outlet" && z.outletOnly)) && its(part, z)) say(`ds:${z.id}`);
      if (w === "tearoff_ds" && storey(runOf.get(z.runId))) say(`dsoff:${z.id}`);
    }
    if (part && ["splash_block", "extension", "end_cap", "splash_guard"].includes(part)) say(part);
    if (w === "corner_cut") say("corner");
    if (x.props.work && !told) works.push(x.l);
  }
  /** what is only bought goes by its line's colour and size: of a line by another name neither is known */
  const unsure = (n: Need): Need => {
    const attrs = Object.fromEntries(Object.entries(n.part.attrs).filter(([k, v]) => {
      const as = k === "gutterSize" ? "size" : k;
      if (!["color", "size", "profile", "material", "metal"].includes(as)) return true;
      const has = (xs: typeof taken) => xs.some((x) => x.l.group === "material" && [x.props[k], x.props[as]].includes(v));
      return !has(renamed) || has(taken.filter((x) => x.fate === "as"));
    }));
    return { ...n, part: { ...n.part, attrs } };
  };
  const only = (n: Need) => n.part.use === "purchase" && !parentKey(n.part);
  const byName = new Set(renamed.map((x) => x.key));
  const colors = new Set(said.filter((x) => sold.has(x.l) && x.props.color).map((x) => x.props.color!));
  const inSold = (n: Need): Need => {
    const { color, ...rest } = n.part.attrs;
    if (!color || !colors.size || colors.has(color)) return n;
    return { ...n, part: { ...n.part, attrs: colors.size === 1 ? { ...rest, color: [...colors][0]! } : rest } };
  };
  return {
    d, idle, splash, caps, words, works, cut,
    needs: needs.filter((n) => n.qty > 0).map((n) => (only(n) ? unsure(n) : n)),
    // a line of what is still drawn but hangs on a part nobody bought (the straps of a declined downspout) goes with it
    kept: said.filter((x) => sold.has(x.l) && x.l.group === "material" && !used.has(x.l) && (byName.has(x.key) || x.fate !== "as" || !today.some((k) => k === x.key || older(x.props, propsOf(k))))).map((x) => x.l),
    small: needs.filter((n) => only(n) && n.qty > 0).map(inSold).map(unsure),
    differs,
  };
}
