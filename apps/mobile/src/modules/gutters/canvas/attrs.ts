/**
 * What a run and a downspout are made of: the choices of the attribute panel and the rules that keep them valid
 * (docs/specs/33-gutters-screens.md П21.8 M5c; engine input — docs/specs/33-gutters-parts.md П18.4, kits П18.6–П18.7).
 * Pure. The lists here are everything the module knows; the company's settings (M7b, ../settings.ts — `Choices`) narrow
 * them to what it installs, give its palette and its defaults. An element's own value is never thrown away because the
 * company stopped offering it (spec 33 П22.2 №7): validity is the module's lists, replacements come from the company's.
 * Changing a choice another one depends on (profile → size and hanger kit, material → gauge and finish, shape →
 * size and elbows, mount → the default kit, wall → the default wall kit) fixes the dependent fields in the same step.
 */
import { DEFAULT_HANGER_KITS, DEFAULT_WALL_KIT_BY_WALL, DEFAULT_WALL_KITS, bendOf, defaultElbowsFor, defaultHangerKit, defaultOffsetsFor, dsStoryOf, fieldElbowsOf, GUTTER_MOUNTS, type DsBottomKind, type GutterMount, type GutterProfile, DEFAULT_GUTTER_RULES, type GutterRules } from "@octo/estimating-engine";
import type { DrawnDownspout, DrawnRun } from "../geometry";
import type { Choices } from "../settings";
import { DENOM, MM_OF, MM_PER_IN, type LenUnit } from "./format";
import { closePicked, DS_KEYS, noColorOpen, openWord, dsOpen, runOpen, RUN_KEYS } from "./undecided";
import { isOwnDsSize, isOwnRunSize } from "./ownSize";

export type RunAttrs = DrawnRun["attrs"];
export type DsAttrs = Omit<DrawnDownspout, "id" | "runId" | "atIn"> & {
  /** #5314: only in a drawing's «для новых» — what the person picked there («size color»); the gutter does not change it (`dsOnGutter`) */
  chosen?: string;
};

/** #5538: the order they are offered in — K-Style, Fascia, Half Round, Traditional Box */
export const PROFILES: readonly GutterProfile[] = ["k", "fascia", "half_round", "box", "euro"];
/** #5538 (the founder 30.12): what is offered for a new gutter and in the settings. «Euro» is not — a drawn one stays, is counted and is shown
 *  as its gutter's own choice (`withCurrent`) */
export const OFFERED_PROFILES: readonly GutterProfile[] = PROFILES.filter((p) => p !== "euro");
/** the profile as an icon (a cross-section; `extraIcons`): the canvas toolbar's «Желоб» shows the chosen one (#1274) */
export const PROFILE_ICON = { k: "xsK", half_round: "xsHalf", fascia: "xsFascia", box: "xsBox", euro: "xsEuro" } as const satisfies Record<GutterProfile, string>;
/** nominal sizes, inches, by profile (until M7) */
export const SIZES_BY_PROFILE: Record<GutterProfile, readonly string[]> = {
  // #4402 (founder 14.12: «Да, давай дадим 4, 5, 6, 7, 8»): every profile offers 4–8″; the company's settings narrow the list
  k: ["4", "5", "6", "7", "8"],
  half_round: ["4", "5", "6", "7", "8"],
  fascia: ["4", "5", "6", "7", "8"],
  box: ["4", "5", "6", "7", "8"],
  euro: ["4", "5", "6", "7", "8"],
};
/** the size a profile starts at when nothing is chosen (#4402: 4″ is the first of the list, but the starting size stays what it was) */
export const DEFAULT_SIZE: Record<GutterProfile, string> = { k: "5", half_round: "5", fascia: "6", box: "6", euro: "5" };
export const MATERIALS = ["aluminum", "steel", "galvalume", "copper", "zinc"] as const;
/** thickness by material; the first one is the default (until M7: by material, profile and size) */
export const GAUGES_BY_MATERIAL: Record<string, readonly string[]> = {
  aluminum: [".027", ".032"],
  steel: ["26ga", "24ga"],
  galvalume: ["26ga", "24ga"],
  copper: ["16oz", "20oz"],
  zinc: [],
};
/** bare metal only: no paint, no color (the engine's stock key has no color then) */
export const MILL_ONLY = new Set(["copper", "zinc"]);
/** colour names, said as a word — never a swatch (rule 2): the module's palette until the company sets its own (M7b) */
export const COLORS = ["white", "almond", "linen", "clay", "brown", "musket", "bronze", "black", "gray"] as const;
export const MOUNTS: readonly GutterMount[] = GUTTER_MOUNTS;

/** the half-round kits (shanks, Rival, Regal, face clip) hang half round and euro; the rest K, fascia and box */
const roundFamily = (p: string) => p === "half_round" || p === "euro";
export const hangerKitsFor = (profile: string, ch?: Choices): string[] => {
  const all = Object.keys(DEFAULT_HANGER_KITS).filter((id) => id.startsWith("hr_") === roundFamily(profile));
  const mine = ch ? all.filter((id) => ch.offer.hangers.includes(id)) : all;
  return mine.length ? mine : all;
};

export const DS_SHAPES = ["rect", "round"] as const;
export const DS_SIZES: Record<(typeof DS_SHAPES)[number], readonly string[]> = { rect: ["2x2", "2x3", "3x4", "4x5"], round: ["3", "4", "5", "6"] };
/** a new downspout's size when the company set none (#495 а: 2×2 came first in the list — the default stays the trade's usual 2×3, not «the first») */
export const DEFAULT_DS_SIZE: Record<(typeof DS_SHAPES)[number], string> = { rect: "2x3", round: "3" };
/** #495 а: a downspout's size when nothing says one — the usual (2×3, 3″), else the nearest larger one offered, else the largest smaller:
 *  never «the first in the list» (2×2 is first by size — the default must not turn thinner by that alone) */
export function usualDsSize(shape: (typeof DS_SHAPES)[number], offered: readonly string[]): string {
  const all = DS_SIZES[shape];
  const at = all.indexOf(DEFAULT_DS_SIZE[shape]);
  return all.slice(at).find((x) => offered.includes(x)) ?? [...all.slice(0, at)].reverse().find((x) => offered.includes(x)) ?? offered[0] ?? DEFAULT_DS_SIZE[shape];
}
export const DS_STYLES = ["plain", "corrugated"] as const;
/**
 * The kind of a downspout as the contractor says it (#929): the shape and the style in one choice — four kinds, each with
 * its own icon in «Наряд». The data stay `shape` + `dsStyle` (the engine keys, the price lines); a kind is only how the
 * pair is picked and read. No style stored is plain.
 */
export const DS_KINDS = [
  { key: "rectPlain", shape: "rect", style: "plain", icon: "dsRect" },
  { key: "rectRibbed", shape: "rect", style: "corrugated", icon: "dsRectRibbed" },
  { key: "roundPlain", shape: "round", style: "plain", icon: "dsRound" },
  { key: "roundRibbed", shape: "round", style: "corrugated", icon: "dsRoundRibbed" },
] as const;
export type DsKind = (typeof DS_KINDS)[number];
export const dsKindOf = (shape: string, style?: string): DsKind => DS_KINDS.find((x) => x.shape === shape && x.style === (style ?? "plain")) ?? DS_KINDS[0];
/** the kinds a downspout is offered: the company's styles, and the one in hand; one pick sets both the shape and the style (the window's tiles, the toolbar's row) */
export const dsKindsFor = (offered: readonly string[], now?: DsKind): DsKind[] => DS_KINDS.filter((x) => x.key === now?.key || offered.includes(x.style));
export const dsKindPatch = (x: DsKind) => ({ shape: x.shape, dsStyle: x.style, chain: undefined });
/** #495 а PR-2 (founder #4583 «А», П49): the fifth kind — a rain chain in the downspout's place (`DrawnDownspout.chain`); not a shape:
 *  the pipe's shape and style stay stored under it (back to a pipe — the one it was) */
export const DS_CHAIN = { key: "chain", icon: "dsChain" } as const;
export type DsKindKey = DsKind["key"] | typeof DS_CHAIN.key;
/** the kind of a drawn downspout as the window, the canvas and the hints say it: a chain, else its shape and style */
export const dsKindOfDs = (x: { shape: string; dsStyle?: string; chain?: true }): typeof DS_CHAIN | DsKind =>
  x.chain ? DS_CHAIN : dsKindOf(x.shape, x.dsStyle);
/** elbow styles by shape; rect A/B, round by angle */
// a round elbow from 30° (spec 33-gutters-consumption §2.1 п.7)
export const ELBOW_STYLES: Record<(typeof DS_SHAPES)[number], readonly string[]> = { rect: ["A", "B"], round: ["30", "45", "60", "75", "90"] };
export const DS_BOTTOMS: readonly DsBottomKind[] = ["extension", "splash_block", "flex", "drain", "lower_roof", "none"];
export const WALLS = ["wood", "stucco", "brick"] as const;
export type Wall = (typeof WALLS)[number];

/** wall kits a downspout of this shape can use on this wall (П18.7): the default first, then the others that fit */
export const WALL_KITS_BY_WALL: Record<(typeof DS_SHAPES)[number], Record<Wall, readonly string[]>> = {
  rect: {
    wood: ["ds_strap_made", "ds_strap", "sickle_hook", "u_bracket", "conductor_bracket", "coil_strap"],
    stucco: ["ds_strap_made", "ds_strap_masonry", "u_bracket_masonry"],
    brick: ["ds_strap_made", "brick_hook", "brick_hook_hd"],
  },
  round: {
    wood: ["ds_strap_made", "ds_strap", "hinged_hook", "pipe_cleat", "conductor_band"],
    stucco: ["ds_strap_made", "pipe_cleat_masonry", "u_bracket_masonry"],
    brick: ["ds_strap_made", "conductor_band_masonry", "brick_hook", "brick_hook_hd"],
  },
};
export const wallKitsFor = (shape: string, wall: Wall, ch?: Choices): string[] => {
  const all = (WALL_KITS_BY_WALL[shape === "round" ? "round" : "rect"]?.[wall] ?? []).filter((id) => id in DEFAULT_WALL_KITS);
  const mine = ch ? all.filter((id) => ch.offer.wallKits.includes(id)) : all;
  // the company's kit for this wall first (its default), then the others it installs
  const def = ch?.wallKitByWall[shape === "round" ? "round" : "rect"]?.[wall];
  const list = mine.length ? mine : all;
  return def && list.includes(def) ? [def, ...list.filter((x) => x !== def)] : list;
};

/**
 * The engine's `wall` holds a wall type («wood») or a kit id («sickle_hook»). Which wall it is, and which kit:
 * a type means its default kit; a kit means the first wall whose list has it. Unknown or none — wood.
 */
export function wallOf(shape: string, wall: string | undefined): { wall: Wall; kit: string } {
  const sh = shape === "round" ? "round" : "rect";
  if (wall && (WALLS as readonly string[]).includes(wall)) {
    const w = wall as Wall;
    return { wall: w, kit: DEFAULT_WALL_KIT_BY_WALL[sh]?.[w] ?? wallKitsFor(sh, w)[0] ?? "" };
  }
  if (wall) for (const w of WALLS) if (wallKitsFor(sh, w).includes(wall)) return { wall: w, kit: wall };
  return wallOf(sh, "wood");
}

/**
 * The `wall` to store for a wall type: the type itself while the company's kit is the module's default for it (the
 * engine finds that kit), else the company's kit id — what the panel shows is what the engine counts (M7b, no rules yet).
 */
export function wallValue(shape: string, wall: Wall, ch?: Choices): string {
  const sh = shape === "round" ? "round" : "rect";
  const kit = ch?.wallKitByWall[sh]?.[wall];
  return kit && kit !== DEFAULT_WALL_KIT_BY_WALL[sh]?.[wall] ? kit : wall;
}

/** #5445: what holds the downspout, as its window offers it — a strap made of the coil (the default on every wall), a bought band, a brick hook */
export const DS_STRAPS = ["ds_strap_made", "ds_strap", "brick_hook"] as const;
/** what the estimate counts it on: its own kit, else the wall's by the rules the drawing is counted by (before version 17 — the wall's bought one);
 *  the band on a hard wall is the same band */
export function strapOf(a: Pick<DsAttrs, "shape" | "wall">, rules: Pick<GutterRules, "wallKitByWall"> = DEFAULT_GUTTER_RULES): string {
  const at = wallOf(a.shape, a.wall);
  const kit = a.wall && !(WALLS as readonly string[]).includes(a.wall) ? at.kit : rules.wallKitByWall[a.shape === "round" ? "round" : "rect"]?.[at.wall] ?? at.kit;
  return kit === "ds_strap_masonry" ? "ds_strap" : kit;
}

/** a list to offer on the panel: what the company installs, plus the element's own value when it is not in it */
export const withCurrent = <K extends string>(offered: readonly K[], cur: K | undefined): K[] => (cur === undefined || offered.includes(cur) ? [...offered] : [...offered, cur]);

const pick = <K extends string>(list: readonly K[], v: unknown): K | undefined => (list as readonly unknown[]).includes(v) ? (v as K) : list[0];

/** paint follows the material: copper and zinc are bare (no color); painted metal keeps a color (the company's default) */
function fixFinish<T extends { material: string; finish?: "mill" | "painted"; color?: string }>(a: T, color: string): T {
  const out = { ...a };
  if (MILL_ONLY.has(a.material)) {
    out.finish = "mill";
    delete out.color;
  } else if (out.finish === "mill") delete out.color;
  // painted (or unset: a colour means painted — the engine) keeps a colour
  else if (!out.color) out.color = color;
  return out;
}

/**
 * A run's attributes after one change: the change itself, then whatever depends on it made valid again.
 * The same object back when nothing changes (no empty «назад» step).
 */
export function changeRun(a: RunAttrs, patch: Partial<RunAttrs>, ch?: Choices): RunAttrs {
  let n: RunAttrs = closePicked({ ...a, ...patch }, patch, RUN_KEYS);
  const profile = pick(PROFILES, n.profile)!;
  n.profile = profile;
  // a size of its own (#2981) stays while the profile does
  const ownKept = isOwnRunSize(n.size) && (patch.profile === undefined || patch.profile === a.profile);
  if (!SIZES_BY_PROFILE[profile].includes(n.size) && !ownKept) n.size = firstOf(ch?.offer.sizes[profile], SIZES_BY_PROFILE[profile], ch?.run.profile === profile ? ch.run.size : DEFAULT_SIZE[profile]);
  const gauges = GAUGES_BY_MATERIAL[n.material];
  if (gauges) {
    if (!gauges.length) delete n.gauge;
    else if (!n.gauge || !gauges.includes(n.gauge)) n.gauge = firstOf(ch?.offer.gauges[n.material], gauges, ch?.run.material === n.material ? ch.run.gauge : undefined);
  }
  n = noColorOpen(fixFinish(n, defaultColor(ch)), MILL_ONLY.has(n.material));
  // #4463 PR-Б (founder 16.12: «крепление индивидуально, не должно зависеть от края крыши»): the roof edge is the drawing's note only and
  // never changes the hanger. A new profile takes a kit the company installs for it (review #372 №6); a kit of another family — the
  // company's usual one of the new family
  const kits = patch.profile !== undefined && patch.profile !== a.profile ? hangerKitsFor(profile, ch) : hangerKitsFor(profile);
  if (!kits.includes(n.hanger)) n.hanger = ch ? ch.hangerUsual[profile] : defaultHangerKit(profile, "fascia");
  return same(a, n) ? a : n;
}

/** a replacement value: the company's default if it fits, else the first the company installs, else the module's first */
function firstOf(offered: readonly string[] | undefined, known: readonly string[], def?: string): string {
  const ok = offered ? offered.filter((x) => known.includes(x)) : [...known];
  if (def && ok.includes(def)) return def;
  return ok[0] ?? known[0]!;
}
const defaultColor = (ch?: Choices) => ch?.run.color ?? ch?.palette[0] ?? COLORS[0];

/** a downspout's attributes after one change (see changeRun) */
/** what the person picked for new downspouts, of the two things a gutter gives by itself */
export const dsChosen = (a: Pick<DsAttrs, "chosen">, key: "size" | "color"): boolean => !!a.chosen?.split(" ").includes(key);
/**
 * A new downspout as it is on ITS gutter — the one rule of the canvas (`addDownspout`) and of the windows that show it. What the person
 * picked stays (#5314); the rest by the gutter: 3×4 on a 6″ one (founder 11.11, #767: the default 2×3 only — a size the company set itself,
 * even 2×3, stays; 5″ is the company's size), the gutter's colour (founder 09.11) unless one of them is copper or zinc.
 * What is not chosen (`tbd`) goes the same way: a colour taken from a gutter whose own is not chosen is not chosen either.
 */
export function dsOnGutter(a: DsAttrs, run: Pick<RunAttrs, "size" | "material" | "finish" | "color" | "tbd">, ch?: Choices): DsAttrs {
  const { chosen: _c, ...n } = a;
  if (!dsChosen(a, "size") && run.size === "6" && n.shape === "rect" && n.size === "2x3" && (!ch || (!ch.dsSizeSet && ch.offer.dsSizes.rect.includes("3x4")))) n.size = "3x4";
  if (dsChosen(a, "color") || MILL_ONLY.has(n.material) || MILL_ONLY.has(run.material)) return n;
  const tbd = runOpen(run).includes("color") ? openWord([...dsOpen(n), "color"]) : n.tbd;
  return { ...n, finish: run.finish ?? (run.color ? "painted" : "mill"), ...(run.color ? { color: run.color } : {}), ...(tbd ? { tbd } : {}) };
}

export function changeDs(a: DsAttrs, patch: Partial<DsAttrs>, ch?: Choices): DsAttrs {
  let n: DsAttrs = closePicked({ ...a, ...patch }, patch, DS_KEYS);
  const shape = pick(DS_SHAPES, n.shape)!;
  n.shape = shape;
  const dsOwnKept = isOwnDsSize(shape, n.size) && (patch.shape === undefined || patch.shape === a.shape); // #2981
  // #495 а: the company's size when its default is of this shape, else the usual one offered (`usualDsSize`) — not the first in the list
  if (!DS_SIZES[shape].includes(n.size) && !dsOwnKept) {
    const offered = (ch?.offer.dsSizes[shape] ?? DS_SIZES[shape]).filter((x) => DS_SIZES[shape].includes(x));
    n.size = firstOf(offered, DS_SIZES[shape], ch?.ds.shape === shape ? ch.ds.size : usualDsSize(shape, offered));
  }
  const gauges = GAUGES_BY_MATERIAL[n.material];
  if (gauges && n.gauge && !gauges.includes(n.gauge)) n.gauge = firstOf(ch?.offer.gauges[n.material], gauges);
  if (gauges && !gauges.length) delete n.gauge;
  n = noColorOpen(fixFinish(n, ch?.ds.color ?? defaultColor(ch)), MILL_ONLY.has(n.material));
  // a wall type picked on the panel, or a new shape over a wall type: the company's kit for it (wallValue), so the engine
  // counts what the panel shows (review #372 №6)
  const shapeChanged = patch.shape !== undefined && patch.shape !== a.shape;
  if (ch && n.wall !== undefined && (WALLS as readonly string[]).includes(n.wall) && (patch.wall !== undefined || shapeChanged)) n.wall = wallValue(shape, n.wall as Wall, ch);
  // no wall stored is wood: a new shape takes the company's wood kit when it is not the module's
  else if (ch && shapeChanged && n.wall === undefined && wallValue(shape, "wood", ch) !== "wood") n.wall = wallValue(shape, "wood", ch);
  // a company kit of the old shape standing for a wall: the same wall, this shape's company kit
  else if (ch && shapeChanged && n.wall !== undefined && !(WALLS as readonly string[]).includes(n.wall) && !WALLS.some((w) => wallKitsFor(shape, w).includes(n.wall!))) {
    n.wall = wallValue(shape, wallOf(a.shape, a.wall).wall, ch);
  }
  // elbows of the other shape (A on a round one) become this shape's default style (a round one 75°, «Расход v2»), the count stays
  if (n.elbows?.some((e) => !ELBOW_STYLES[shape].includes(e.style))) {
    const qty = n.elbows.reduce((s, e) => s + e.qty, 0);
    const own = shape === "round" ? defaultElbowsFor({ shape: "round" })[0]?.style : undefined;
    n.elbows = [{ style: own && ELBOW_STYLES.round.includes(own) ? own : ELBOW_STYLES[shape][0]!, qty }];
  }
  // a round one has no offset styles A/B (G2): a B offset of a rect one is a plain offset there, the length and count stay
  if (shape === "round" && n.offsets?.some((o) => o.style !== undefined)) n.offsets = n.offsets.map(({ style: _s, ...o }) => o);
  // plain ↔ corrugated (G2, leader №24 п.7): the bending is the new kind's own — a plain one bent on site, a corrugated one ready-made
  if (patch.dsStyle !== undefined && patch.dsStyle !== a.dsStyle) {
    delete n.elbowBend;
    // a plain one with no bought elbow (a corrugated one's 0 kept as [{A, 0}]) is bent on site — never 0 elbows and 0 bends (review G2 №2)
    if (n.dsStyle === "plain" && shape === "rect" && !n.elbows?.some((e) => e.qty > 0)) delete n.elbows;
    // a Y funnel sits on a corrugated rectangular one only: on another it is a funnel (review G2 №7; the engine would drop it)
    if (n.head === "y_funnel" && !(shape === "rect" && n.dsStyle === "corrugated")) n.head = "funnel";
  }
  if (shapeChanged && n.head === "y_funnel" && shape !== "rect") n.head = "funnel";
  // a reducer goes to a smaller size of the same shape: another shape's size, its own or a larger one — gone
  if (n.reducers?.some((r) => !smallerSizes(shape, n.size).includes(r.to))) delete n.reducers;
  // a wall kit of the other shape: the same wall, this shape's default kit
  if (n.wall && !(WALLS as readonly string[]).includes(n.wall) && !WALLS.some((w) => wallKitsFor(shape, w).includes(n.wall!))) {
    const was = wallOf(a.shape, a.wall).wall;
    n.wall = ch ? wallValue(shape, was, ch) : was;
  }
  return same(a, n) ? a : n;
}

/**
 * elbows by style (founder 08.11: «A 2 шт, B 1 шт»): every style of the shape, 0 where none. Unset — the engine's default by kind
 * (`defaultElbowsFor`, #1776, «Расход v2»): a plain rectangular one bent on site 3 × A (the bends), a corrugated one 3 × A, a round
 * one 3 × 75°; into a drain — 2 (#5457)
 */
/**
 * The company's own defaults of the fittings (#1974, #2664): its bends on site, its elbows and offsets of a round one — the window, the
 * mark on the canvas and the work drawing say what the estimate counts (`resolveGutterRules(toRulesOverride(settings))`). Unset — the
 * engine's defaults (a company with no own settings).
 */
export type ElbowRules = Pick<GutterRules, "defaultElbows" | "defaultElbowsPlain" | "defaultElbowsRound" | "fieldBends" | "defaultOffsetsRound" | "counts17">;
/** a downspout into a drain has a set of its own (#5457): whoever asks for its elbows and offsets says where it ends */
export type DsEnd = Partial<Pick<DsAttrs, "bottom">>;

export function elbowCounts(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, rules: ElbowRules = DEFAULT_GUTTER_RULES): Record<string, number> {
  const shape = a.shape === "round" ? "round" : "rect";
  const out: Record<string, number> = Object.fromEntries(ELBOW_STYLES[shape].map((s) => [s, 0]));
  const k = { shape, ...(a.dsStyle ? { dsStyle: a.dsStyle } : {}), ...(a.elbows ? { elbows: a.elbows } : {}), ...(a.elbowBend ? { elbowBend: a.elbowBend } : {}), ...(a.bottom ? { bottom: a.bottom } : {}) } as const;
  // bent on site: the bends the engine counts (G2: no bought elbows — the company's bends), so the mark and the work drawing say them
  for (const e of bendOf(k) === "field" ? fieldElbowsOf(k, rules) : a.elbows ?? defaultElbowsFor(k, rules)) if (e.style in out) out[e.style] = (out[e.style] ?? 0) + e.qty;
  return out;
}

/**
 * The BOUGHT elbows by style (G2, leader №24's decision on stage 0, founder 23.11 05:25): what the window's Elbow rows count. A plain
 * one bent on site has none bought — 0, its bends are the engine's (`fieldBendOf`), never shown as elbows to buy.
 */
export function boughtElbowCounts(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, rules: ElbowRules = DEFAULT_GUTTER_RULES): Record<string, number> {
  const shape = a.shape === "round" ? "round" : "rect";
  if (bendOf({ ...a, shape }) === "field") return Object.fromEntries(ELBOW_STYLES[shape].map((s) => [s, 0]));
  return elbowCounts(a, rules);
}

/**
 * One style's BOUGHT count changed in the window (G2, leader №24 п.2–4): a plain rectangular one with any bought — ready-made, its
 * elbows parts, no bends; all bought back to 0 — bent on site again (the keys gone: `bendOf` says field, the company's bends). A
 * corrugated or round one is ready-made anyway: its list, 0 kept as 0 (`withElbowQty`). An angle of a style stays with it.
 */
export function boughtElbowPatch(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, style: string, qty: number, rules: ElbowRules = DEFAULT_GUTTER_RULES): Pick<DsAttrs, "elbows" | "elbowBend"> {
  const plain = a.shape !== "round" && a.dsStyle === "plain";
  const n = { ...boughtElbowCounts(a, rules), [style]: Math.max(0, Math.round(qty)) };
  const angleOf = (s: string) => (bendOf(a) === "ready" ? a.elbows?.find((e) => e.style === s && e.angle !== undefined)?.angle : undefined);
  const list = Object.entries(n).filter(([, q]) => q > 0).map(([s, q]) => {
    const angle = angleOf(s);
    return angle !== undefined ? { style: s, qty: q, angle } : { style: s, qty: q };
  });
  if (plain) return list.length ? { elbows: list, elbowBend: "ready" } : { elbows: undefined, elbowBend: undefined };
  return { elbows: list.length ? list : [{ style, qty: 0 }] };
}

/**
 * A downspout's own storey picked in the window (G2): written only when it differs from its gutter's (rule 16 — an old phone counts
 * by the gutter's storey; most drawings have no difference, so they carry no new key), else the key gone
 */
export function dsStoryPatch(runStory: number, story: number): Pick<DsAttrs, "story"> {
  return { story: story === runStory ? undefined : story };
}
/** the storey the window shows for a downspout: its own, else its gutter's */
export const dsStoryShown = (a: Pick<DsAttrs, "story">, runStory: number) => dsStoryOf(a, runStory);

/**
 * One style's count changed in the window: the patch. A downspout bent on site stays bent on site — its count is of bends
 * (review of PR-1б: an elbow list without `elbowBend` reads as ready-made, `bendOf`, and the estimate would swap bends for parts).
 */
export function elbowPatch(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, style: string, qty: number, rules: ElbowRules = DEFAULT_GUTTER_RULES): Pick<DsAttrs, "elbows" | "elbowBend"> {
  const elbows = withElbowQty(a, style, qty, rules);
  return bendOf(a) === "field" ? { elbows, elbowBend: "field" } : { elbows };
}

/** one style's count changed: the list the engine reads (styles with 0 left out; all 0 — one style at 0, not the default) */
export function withElbowQty(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, style: string, qty: number, rules: ElbowRules = DEFAULT_GUTTER_RULES): NonNullable<DsAttrs["elbows"]> {
  const n = { ...elbowCounts(a, rules), [style]: Math.max(0, Math.round(qty)) };
  const list = Object.entries(n).filter(([, q]) => q > 0).map(([s, q]) => ({ style: s, qty: q }));
  return list.length ? list : [{ style, qty: 0 }];
}

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => String(n).split("").map((d) => SUP[Number(d)] ?? d).join("");

/**
 * The fittings of a downspout in one short word over its mark (founder 08.11): rect elbows by letter, one per piece
 * (A 2 + B 1 → «AAB»); round ones by angle with the count small on top («45°²»); an offset — «O» and its inches small
 * on top («O⁴»), one per piece. Nothing — "".
 */
export function dsCode(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "offsets" | "elbowBend"> & DsEnd, rules: ElbowRules = DEFAULT_GUTTER_RULES): string {
  const counts = elbowCounts(a, rules);
  const round = a.shape === "round";
  let s = "";
  for (const [style, q] of Object.entries(counts)) {
    if (q <= 0) continue;
    s += round ? `${style}°${q > 1 ? sup(q) : ""}` : style.repeat(q);
  }
  for (const o of a.offsets ?? defaultOffsetsFor({ shape: round ? "round" : "rect", ...(a.bottom ? { bottom: a.bottom } : {}) }, rules)) if (o.qty > 0) s += `O${sup(o.lengthIn)}`.repeat(o.qty);
  return s;
}

/** the bends of a downspout bent on site (a plain rectangular one with no elbow bought) — nothing to buy: the estimate, «Просмотр замера» and the paper say «Гиб по месту × 3» (`dsLine`), not elbows. 0 — ready elbows */
export function siteBends(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsEnd, rules: ElbowRules = DEFAULT_GUTTER_RULES): number {
  const shape = a.shape === "round" ? "round" : "rect";
  return bendOf({ ...a, shape }) === "field" ? Object.values(elbowCounts(a, rules)).reduce((n, q) => n + Math.max(0, q), 0) : 0;
}

/** the same fittings one by one, for the words («3 elbow A», «1 offset 4″»; the designer's review of #5234: «AAA» tells a person nothing) */
export type DsFitting = { what: "elbow" | "bend" | "offset"; qty: number; /** the style's letter, the angle of a round one («45°»), an offset's inches («4″») */ of: string };
export function dsFittings(a: Pick<DsAttrs, "shape" | "dsStyle" | "elbows" | "offsets" | "elbowBend"> & DsEnd, rules: ElbowRules = DEFAULT_GUTTER_RULES): DsFitting[] {
  const round = a.shape === "round", bends = siteBends(a, rules);
  return [
    // (#5521 review: the canvas said «3 elbow A» of the bends, the window beside it — Elbow A 0)
    ...(bends > 0 ? [{ what: "bend" as const, qty: bends, of: "" }] : []),
    ...Object.entries(boughtElbowCounts(a, rules)).filter(([, q]) => q > 0).map(([s, qty]) => ({ what: "elbow" as const, qty, of: round ? `${s}°` : s })),
    ...(a.offsets ?? defaultOffsetsFor({ shape: round ? "round" : "rect", ...(a.bottom ? { bottom: a.bottom } : {}) }, rules)).filter((o) => o.qty > 0).map((o) => ({ what: "offset" as const, qty: o.qty, of: `${o.lengthIn}″` })),
  ];
}

const same = (a: object, b: object) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)));

/** feet, inches (a decimal one: 5.0625 is fine) and sixteenths (0–15) typed on the tape → inches (to 1/16″); nothing sensible (empty, 0, negative, too long) → null */
export const MAX_RUN_IN = 12 * 500;
export function tapeIn(ft: string, inch: string, sixteenths = 0): number | null {
  const f = ft.trim() === "" ? 0 : Number(ft);
  const i = inch.trim() === "" ? 0 : Number(inch);
  if (!Number.isFinite(f) || !Number.isFinite(i) || f < 0 || i < 0 || i >= 12 || !Number.isInteger(f)) return null;
  // 1/16″ (founder 11.11; 08.11: re-measured 8′ 9¼″)
  const n = Math.round((f * 12 + i + Math.max(0, Math.min(15, Math.round(sixteenths))) / DENOM) * DENOM) / DENOM;
  return n > 0 && n <= MAX_RUN_IN ? n : null;
}

/**
 * one number typed in inches, metres, centimetres or millimetres → inches to 1/16″; nothing sensible → null (the same
 * limits as the tape). «,» is a decimal point too.
 */
export function oneIn(v: string, unit: LenUnit): number | null {
  const x = Number(v.replace(",", "."));
  if (!Number.isFinite(x) || x <= 0) return null;
  const r = Math.round((unit === "in" || unit === "ftin" ? x : (x * MM_OF[unit]) / MM_PER_IN) * DENOM) / DENOM;
  return r > 0 && r <= MAX_RUN_IN ? r : null;
}

/**
 * A length in inches written into the fields of `unit` (#922): feet + inches + sixteenths for ftin, the inches alone, or
 * a metric number (millimetres whole, as the label shows it). Switching the unit shows the SAME length in the new one.
 */
export function unitFields(inches: number, unit: LenUnit): { ft: string; inc: string; e16: number; one: string } {
  const e = Math.round(inches * DENOM);
  const ftin = { ft: String(Math.floor(e / 192)), inc: String(Math.floor((e % 192) / 16)), e16: e % 16 };
  if (unit === "ftin") return { ...ftin, one: String(inches) };
  if (unit === "in") return { ...ftin, one: String(inches) };
  return { ...ftin, one: String(Math.round(inches * MM_PER_IN) / MM_OF[unit]) };
}

/** the sizes a downspout can reduce to: the smaller ones of its shape (DS_SIZES lists go small to large) */
export function smallerSizes(shape: string, size: string): string[] {
  const list = DS_SIZES[shape === "round" ? "round" : "rect"];
  const i = list.indexOf(size);
  return i > 0 ? list.slice(0, i) : [];
}

/** offsets the panel offers — the ones in stock (founder 16.11: «офсеты в наличии 1, 2, 4», Н4; the engine's `stdOffsetsIn`); any other
 *  is typed in «Свой» and goes as custom */
export const OFFSETS_IN = [1, 2, 4] as const;
export const DS_HEADS = ["none", "funnel", "conductor"] as const;
/** the panel's «Своя высота», feet: 0 = by the storey */
export const MAX_DS_HEIGHT_FT = 60;

/** feet and inches of a length, to the sixteenth: 11.97″ is a foot, never «12″» (the corner sketch fields) */
export const asFields = (n: number) => {
  const q = Math.round(n * DENOM); // whole sixteenths: 11.97″ is a foot, never «12″»
  return { ft: String(Math.floor(q / (12 * DENOM))), inch: String((q % (12 * DENOM)) / DENOM) };
};
