/**
 * The company's Gutters settings (docs/specs/33-gutters-settings.md П22, M7b): what the company installs, its colour
 * palette and the defaults of a new run and downspout. Stored in company_modules.settings (≤ 32 KB, owner / admin, only
 * while the module is active — module_save_settings). Pure.
 *
 * The stored object holds only what the company touched: a field it never changed is absent and follows the module's
 * default. «What we install» is stored as what the company does NOT install (`off`), so a size the module adds later
 * shows up by itself. Reading never trusts it (any admin, any old app version wrote it): a field of the wrong type or an
 * unknown value is ignored and the default is used. Writing changes one field over the stored object as it is — every
 * other key and value, also the ones this version does not know (a newer version's sizes, kits, sections), and `v`
 * stay untouched (review #372 №2–3): an older phone never deletes a newer phone's settings.
 */
import {
  DEFAULT_GUARD_KITS, DEFAULT_GUTTER_RULES, DEFAULT_HANGER_BY_MOUNT, DEFAULT_HANGER_KITS, DEFAULT_JOINTS, DEFAULT_WALL_KITS, GUTTER_MOUNTS, type DsBottomKind, type GutterMount, type GutterProfile,
  type GutterRulesOverride, type JointKind,
  ANCHORS,
  DEFAULT_SPIKE_LENGTH_IN,
  KITS_BEFORE_17,
  RULES_BEFORE_17, RULES_BEFORE_18, RULES_BEFORE_19,
  SPIKE_LENGTHS,
  WOOD_SCREW,
  WOOD_SCREWS,
} from "@octo/estimating-engine";
import { moduleUsable, type ModuleAccess } from "@/modules/registry";
import { isLenFormat, type LenFormat } from "./canvas/format";
import { COLORS, DEFAULT_SIZE, usualDsSize, DS_BOTTOMS, DS_SHAPES, DS_SIZES, DS_STYLES, GAUGES_BY_MATERIAL, MATERIALS, MILL_ONLY, OFFERED_PROFILES, PROFILES, SIZES_BY_PROFILE, WALL_KITS_BY_WALL, wallValue, WALLS, type Wall } from "./canvas/attrs";

export type DsShape = (typeof DS_SHAPES)[number];

/** what the company installs: the attribute panel offers only these (an element's own value always stays, П22.2 №7) */
export interface Offer {
  profiles: GutterProfile[];
  sizes: Record<GutterProfile, string[]>;
  materials: string[];
  gauges: Record<string, string[]>;
  hangers: string[];
  dsSizes: Record<DsShape, string[]>;
  dsStyles: (typeof DS_STYLES)[number][];
  bottoms: DsBottomKind[];
  wallKits: string[];
}

export interface RunDefaults {
  profile: GutterProfile;
  size: string;
  material: string;
  gauge?: string;
  finish: "mill" | "painted";
  color?: string;
}
export interface DsDefaults {
  shape: DsShape;
  size: string;
  dsStyle: (typeof DS_STYLES)[number];
  material: string;
  gauge?: string;
  finish: "mill" | "painted";
  color?: string;
  bottom: DsBottomKind;
  /** the length of a bottom that has one (extension, flex extension, drain), feet (#4158): written into a new downspout's bottom and when
   *  the bottom is picked in its window — seen and changed there; not the rule `dsExtensionIn` (a margin added to every downspout's pipe) */
  bottomLenFt: number;
  wall: Wall;
}

/** everything the canvas needs from the settings, resolved and valid */
export interface Choices {
  offer: Offer;
  /** colour names: words, never swatches (rule 2). #4463 (founder 16.12: «цвета не надо в настройке… стандартные, большой ассортимент,
   *  в одну кучу, не по поставщикам»): always the one big list `DEFAULT_PALETTE`; a stored `palette` is not read (rule 16 step 1) */
  palette: string[];
  /** #4463 PR-Б (founder 16.12: «крепление индивидуально, не должно зависеть от края крыши»): the «обычное» hanger of a profile's family —
   *  a new gutter and a gutter moved to the other family get it. Stored by family (`hangerUsual.k|half_round`); a company that never saved
   *  it keeps its old «край × крепление» choice for the edge its new gutters had (`hangerByMount[profile][run.mount]`, rule 16 step 1) */
  hangerUsual: Record<GutterProfile, string>;
  /** wall kit by downspout shape and wall (spec П18.7). #4463 PR-Б: not on the settings screen any more; still read (rule 16 step 1,
   *  leader 16.12 «С5»): a company that chose its own kit for a wall keeps it on its new downspouts — no estimate changes by itself */
  wallKitByWall: Record<DsShape, Record<Wall, string>>;
  run: RunDefaults;
  ds: DsDefaults;
  /** how every length is shown (#1092): feet-inches by default */
  lenFormat: LenFormat;
  /** the company chose a downspout size itself (the key is stored): it stays on a 6″ gutter too (#767) */
  dsSizeSet: boolean;
}

/** the supplier palettes from the founder's reference (docs/prototypes/gutters-ref/README.md): names, no prices */
export const PALETTES = {
  berger: ["Natural Clay", "Musket Brown A", "Royal Brown", "AMP Dark Bronze", "Black", "Grecian Green", "Dark Bronze", "80 White"],
  servicePartners: [
    "High Gloss White", "Satin", "Linen", "Low Gloss White", "Almond", "Crème", "Sandcastle", "Ivory", "Wicker", "Clay", "Wood Beige", "Buckskin Brown",
    "Colonial Grey", "Dark Grey", "Terratone", "Tuxedo Grey", "Royal Brown", "Musket Brown", "Harvest Brown", "Bronze", "Black", "Blue", "Green", "Red",
  ],
} as const;
/** a palette's name is the module's data, never an app string (#1885: no brand in i18n) */
export const PALETTE_NAMES: Record<keyof typeof PALETTES, string> = { berger: "Berger", servicePartners: "Service Partners" };
/**
 * The founder's full list (#679, founder 16.11: «вернуть мой полный список цветов, взять у двух поставщиков, объединить в
 * единый список»): both cards of docs/prototypes/gutters-ref, one name once (case ignored), English names, the bigger card
 * first. Names only — never a supplier's name in the app (#1885).
 */
export const PALETTE_ALL: readonly string[] = (() => {
  const out: string[] = [];
  for (const n of [...PALETTES.servicePartners, ...PALETTES.berger]) if (!out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
  return out;
})();
export const MAX_PALETTE = 60;
/**
 * The palette a company has before it sets its own (founder 27.11, #2983 / #2986: «очень мало цветов»): the module's words first —
 * the defaults and the drawings made before keep their colour («white» stays first) — then the founder's full list, a name the
 * words already say (Linen, Almond, Clay, Bronze, Black) once.
 */
export const DEFAULT_PALETTE: readonly string[] = (() => {
  const out: string[] = [...COLORS];
  for (const n of PALETTE_ALL) if (!out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
  return out.slice(0, MAX_PALETTE);
})();
export const MAX_COLOR_LEN = 40;
/** what module_save_settings takes (bytes of the JSON; Postgres counts its own jsonb a little differently — a margin) */
export const MAX_SETTINGS_BYTES = 30 * 1024;

const ALL_HANGERS = Object.keys(DEFAULT_HANGER_KITS);
const ALL_WALL_KITS = Object.keys(DEFAULT_WALL_KITS);
const roundFamily = (p: string) => p === "half_round" || p === "euro";
/** hanger kits of a profile's family: the half-round kits (hr_…) hang half round and euro, the rest K, fascia and box */
/** the hanger family a profile belongs to (spec П18.6): K-Style, Fascia, Box — «k»; Half Round, Euro — «half_round» */
export const familyOf = (profile: string): "k" | "half_round" => (roundFamily(profile) ? "half_round" : "k");
export const familyKits = (profile: string, kits: readonly string[] = ALL_HANGERS) => kits.filter((id) => id.startsWith("hr_") === roundFamily(profile));

export const MODULE_OFFER: Offer = {
  profiles: [...OFFERED_PROFILES],
  sizes: Object.fromEntries(PROFILES.map((p) => [p, [...SIZES_BY_PROFILE[p]]])) as Record<GutterProfile, string[]>,
  materials: [...MATERIALS],
  gauges: Object.fromEntries(Object.entries(GAUGES_BY_MATERIAL).map(([m, g]) => [m, [...g]])),
  hangers: ALL_HANGERS,
  dsSizes: { rect: [...DS_SIZES.rect], round: [...DS_SIZES.round] },
  dsStyles: [...DS_STYLES],
  bottoms: [...DS_BOTTOMS],
  wallKits: ALL_WALL_KITS,
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** what is offered: the module's values minus what the company switched off; all off (a broken store) → all */
function subset<K extends string>(off: unknown, known: readonly K[]): K[] {
  if (!Array.isArray(off)) return [...known];
  const got = known.filter((k) => !off.includes(k));
  return got.length ? got : [...known];
}
const one = <K extends string>(v: unknown, list: readonly K[], fallback: K): K => ((list as readonly unknown[]).includes(v) ? (v as K) : list.includes(fallback) ? fallback : list[0] ?? fallback);
/** a downspout's bottom as the drawing keeps it (the engine's) */
type DsBottom = { kind: DsBottomKind; lengthIn?: number; color?: string; pipe?: string };
/** the bottoms that have a length (#4158, founder 10.12: «когда я выбираю внизу extension, то оно должно спросить, сколько feet») */
export const BOTTOM_HAS_LEN: ReadonlySet<DsBottomKind> = new Set<DsBottomKind>(["extension", "flex"]);
/** the company's default bottom length, feet (#4158): 4 ft — what is usually laid to take the water off the foundation (crm-review) */
export const BOTTOM_LEN_FT = { min: 1, max: 20, def: 4, step: 1 } as const;
/** a bottom of this kind as it is set: with the company's length when the kind has one, written out (never a silent default in the estimate) */
export const bottomOf = (kind: DsBottomKind, lenFt: number): { kind: DsBottomKind; lengthIn?: number } => (BOTTOM_HAS_LEN.has(kind) ? { kind, lengthIn: lenFt * 12 } : { kind });
/**
 * The bottom as it is picked in the window (#4158): a kind with a length keeps the length already typed, else it takes the company's
 * (`ch.ds.bottomLenFt`), written out — seen and changed in the field under «Низ»; a kind with none drops it.
 */
export function bottomPicked(b: DsBottom, kind: DsBottomKind, lenFt: number): DsBottom {
  const { lengthIn, ...rest } = b;
  return BOTTOM_HAS_LEN.has(kind) ? { ...rest, kind, lengthIn: lengthIn ?? lenFt * 12 } : { ...rest, kind };
}

/** a typed bottom length, feet: 0.5–50, to a half foot; null — empty; "bad" — anything else */
export const bottomLenFt = (v: string): number | null | "bad" => {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n >= 0.5 && n <= 50 ? Math.round(n * 2) / 2 : "bad";
};

/** a whole number of feet in the rule's range, else its default */
const lenFtOf = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= BOTTOM_LEN_FT.min && v <= BOTTOM_LEN_FT.max ? v : BOTTOM_LEN_FT.def);
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u001f\u007f]/;

/** a colour name as the company typed it: trimmed, 1..40 characters, no control characters; else null */
export function colorName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  if (CTRL.test(v)) return null;
  const s = v.trim().replace(/ +/g, " ");
  return s && s.length <= MAX_COLOR_LEN ? s : null;
}
/** the palette: names, no repeats (case ignored), at most 60; none → the module's words */
export function readPalette(v: unknown): string[] {
  if (!Array.isArray(v)) return [...DEFAULT_PALETTE];
  const out: string[] = [];
  for (const x of v) {
    const n = colorName(x);
    if (n && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
    if (out.length >= MAX_PALETTE) break;
  }
  return out.length ? out : [...DEFAULT_PALETTE];
}

function readOffer(raw: Record<string, unknown>): Offer {
  const o = obj(raw.off);
  const sz = obj(o.sizes);
  const ga = obj(o.gauges);
  const ds = obj(o.dsSizes);
  return {
    profiles: subset(o.profiles, OFFERED_PROFILES),
    sizes: Object.fromEntries(PROFILES.map((p) => [p, subset(sz[p], SIZES_BY_PROFILE[p])])) as Record<GutterProfile, string[]>,
    materials: subset(o.materials, MATERIALS),
    // a material without thicknesses (zinc) stays empty: there is nothing to choose
    gauges: Object.fromEntries(Object.entries(GAUGES_BY_MATERIAL).map(([m, g]) => [m, g.length ? subset(ga[m], g) : []])),
    hangers: subset(o.hangers, ALL_HANGERS),
    dsSizes: { rect: subset(ds.rect, DS_SIZES.rect), round: subset(ds.round, DS_SIZES.round) },
    dsStyles: subset(o.dsStyles, DS_STYLES),
    bottoms: subset(o.bottoms, DS_BOTTOMS),
    wallKits: subset(o.wallKits, ALL_WALL_KITS),
  };
}

/** stock defaults kept valid: material → gauge → paint → colour from the palette (copper and zinc are bare) */
function stock(d: Record<string, unknown>, offer: Offer, palette: string[], fallback: { material: string; color: string }) {
  const material = one(d.material, offer.materials, fallback.material);
  const gauges = offer.gauges[material] ?? [];
  const gauge = gauges.length ? one(d.gauge, gauges, gauges[0]!) : undefined;
  const bare = MILL_ONLY.has(material);
  const finish: "mill" | "painted" = bare ? "mill" : d.finish === "mill" ? "mill" : "painted";
  // #4463 (code review №2): a colour stored from a supplier's palette («Black») is the same name of the one big list («black»), case ignored
  const named = typeof d.color === "string" ? palette.find((p) => p.toLowerCase() === (d.color as string).trim().toLowerCase()) : undefined;
  const color = finish === "painted" ? one(named, palette, palette.includes(fallback.color) ? fallback.color : palette[0]!) : undefined;
  return { material, ...(gauge ? { gauge } : {}), finish, ...(color ? { color } : {}) };
}

/** the company's format of lengths (#1092): a stored unknown value is feet-inches */
export const readLenFormat = (v: unknown): LenFormat => (isLenFormat(v) ? v : "ftin");

/** the settings as the canvas uses them: always complete and valid, whatever was stored */
export { usualDsSize };

export function choicesFor(raw: unknown): Choices {
  const r = obj(raw);
  const offer = readOffer(r);
  const palette = [...DEFAULT_PALETTE];
  const byMount = obj(r.hangerByMount);
  const hangerByMount = Object.fromEntries(
    PROFILES.map((p) => {
      const kits = familyKits(p, offer.hangers);
      const all = familyKits(p);
      const mine = obj(byMount[p]);
      return [
        p,
        Object.fromEntries(
          GUTTER_MOUNTS.map((m) => {
            const def = DEFAULT_HANGER_BY_MOUNT[p]?.[m] ?? all[0]!;
            // the company's kit, else the module's if the company installs it, else its first kit of this family
            return [m, one(mine[m], kits.length ? kits : all, kits.includes(def) || !kits.length ? def : kits[0]!)];
          }),
        ),
      ];
    }),
  ) as Record<GutterProfile, Record<GutterMount, string>>;
  // the edge the company's new gutters had (`run.mount`, no longer on the screen: a new gutter is on the fascia) — only to read the old table
  const oldMount = one(obj(r.run).mount, GUTTER_MOUNTS, "fascia");
  const usual = obj(r.hangerUsual);
  const hangerUsual = Object.fromEntries(
    PROFILES.map((p) => {
      const kits = familyKits(p, offer.hangers);
      return [p, one(usual[familyOf(p)], kits.length ? kits : familyKits(p), hangerByMount[p][oldMount])];
    }),
  ) as Choices["hangerUsual"];
  const byWall = obj(r.wallKitByWall);
  const wallKitByWall = Object.fromEntries(
    DS_SHAPES.map((sh) => {
      const mine = obj(byWall[sh]);
      return [
        sh,
        Object.fromEntries(
          WALLS.map((w) => {
            const all = WALL_KITS_BY_WALL[sh][w];
            const kits = all.filter((id) => offer.wallKits.includes(id));
            return [w, one(mine[w], kits.length ? kits : all, kits[0] ?? all[0]!)];
          }),
        ),
      ];
    }),
  ) as Choices["wallKitByWall"];

  const ru = obj(r.run);
  const profile = one(ru.profile, offer.profiles, "k");
  const run: RunDefaults = {
    profile,
    size: one(ru.size, offer.sizes[profile], DEFAULT_SIZE[profile]),
    ...stock(ru, offer, palette, { material: "aluminum", color: "white" }),
  };
  const dr = obj(r.ds);
  const shape = one(dr.shape, DS_SHAPES, "rect");
  const ds: DsDefaults = {
    shape,
    // #495 а: the usual size, else the nearest LARGER one offered (2×2 is first in the list — never the default by that alone), else the largest smaller
    size: one(dr.size, offer.dsSizes[shape], usualDsSize(shape, offer.dsSizes[shape])),
    dsStyle: one(dr.dsStyle, offer.dsStyles, "plain"),
    ...stock(dr, offer, palette, { material: "aluminum", color: "white" }),
    bottom: one(dr.bottom, offer.bottoms, "none"), // G2: a new downspout has nothing at the bottom unless the company says (founder 23.11 05:25)
    bottomLenFt: lenFtOf(dr.bottomLenFt),
    // #4335 (the founder 13.12: «стены по умолчанию — штукатурка»): a new downspout's wall
    wall: one(dr.wall, WALLS, "stucco"),
  };
  return { offer, palette, hangerUsual, wallKitByWall, run, ds, lenFormat: readLenFormat(r.lenFormat), dsSizeSet: dr.size !== undefined && offer.dsSizes[shape].includes(dr.size as never) };
}

/** the module's choices: what the canvas offered before the company's settings (M5c) */
export const MODULE_CHOICES: Choices = choicesFor({});

/** a new run's attributes from the company's defaults (the storey is the canvas's) */
export function newRunAttrs(ch: Choices, story = 1) {
  // #4463 PR-Б: a new gutter is on the fascia (85–95 % of jobs, #4465); the edge is the drawing's note only and picks no hanger
  return { ...ch.run, story, mount: "fascia" as GutterMount, hanger: ch.hangerUsual[ch.run.profile] };
}
/** a new downspout's attributes from the company's defaults; the wall is its default kit (П18.7) */
export function newDsAttrs(ch: Choices) {
  const { bottom, bottomLenFt, wall, ...rest } = ch.ds;
  const w = wallValue(rest.shape, wall, ch);
  // wood with its default kit is what the engine assumes without a wall (the M5c downspout had none)
  return { ...rest, bottom: bottomOf(bottom, bottomLenFt), ...(w !== "wood" ? { wall: w } : {}) };
}

/**
 * #4463 PR-Б «Крепления ›»: one hanger's own step (`rules.hangerStepIn[kit]`). The old one step (`rules.hangerSpacingIn`) is written
 * too, as the step of the usual K-Style hanger: an older app on another phone of the company reads only it.
 */
export function withHangerStep(raw: unknown, kit: string, stepIn: number): Record<string, unknown> {
  // every hanger's step as read now is written down first: the old one step changes below, and a hanger with no step of its own
  // would follow it (code review №1 — the usual K-Style's step moved every other hanger's)
  const own = { ...readRules(raw).hangerStepIn, [kit]: stepIn };
  return oldStep(setPath(raw, ["rules", "hangerStepIn"], own));
}
/** the old one step = the usual K-Style hanger's (an older app reads only it); every hanger's own step is already written */
const oldStep = (next: Record<string, unknown>) => setPath(next, ["rules", "hangerSpacingIn"], readRules(next).hangerStepIn[choicesFor(next).hangerUsual.k]);
/** #4463 PR-Б «Сделать обычным»: the family's usual hanger — every profile of the family (K-Style, Fascia, Box · Half Round, Euro), one write;
 *  the steps are written down and the old one step follows the new usual K-Style (an older app counts its new gutters as this one) */
export const withUsualHanger = (raw: unknown, kit: string, profile: string): Record<string, unknown> =>
  oldStep(setPath(setPath(raw, ["rules", "hangerStepIn"], readRules(raw).hangerStepIn), ["hangerUsual", familyOf(profile)], kit));

/**
 * One change of the stored settings: the value at `path` (undefined — the key is removed, the default again). Every other
 * stored key and value is kept as it was, `v` too (only a store without it gets 1). Never changes the settings in place.
 */
export function setPath(raw: unknown, path: readonly string[], value: unknown): Record<string, unknown> {
  const root: Record<string, unknown> = { ...obj(raw) };
  if (root.v === undefined) root.v = 1;
  let at = root;
  path.forEach((key, i) => {
    if (i === path.length - 1) {
      if (value === undefined) delete at[key];
      else at[key] = value;
      return;
    }
    const next = { ...obj(at[key]) };
    at[key] = next;
    at = next;
  });
  return root;
}

/** the groups of «what we install» and the module's values of each (by sub-group: a profile, a material, a shape) */
export const OFFER_GROUPS = {
  profiles: () => OFFERED_PROFILES,
  sizes: (p: string) => SIZES_BY_PROFILE[p as GutterProfile] ?? [],
  materials: () => MATERIALS,
  gauges: (m: string) => GAUGES_BY_MATERIAL[m] ?? [],
  hangers: () => ALL_HANGERS,
  dsSizes: (sh: string) => DS_SIZES[sh as DsShape] ?? [],
  dsStyles: () => DS_STYLES,
  bottoms: () => DS_BOTTOMS,
  wallKits: () => ALL_WALL_KITS,
} as const satisfies Record<string, (sub: string) => readonly string[]>;
export type OfferGroup = keyof typeof OFFER_GROUPS;

/**
 * Switch one value of «what we install» on or off: only that value moves in the stored `off` list (other values, also
 * unknown ones, stay). Off for the last offered value of its list → null: the company installs at least one.
 * `known` — the values this switch is about (the hanger switches are per profile family: at least one kit a family).
 */
export function toggleOffer(raw: unknown, group: OfferGroup, sub: string | null, value: string, known: readonly string[] = OFFER_GROUPS[group](sub ?? "")): Record<string, unknown> | null {
  const path = sub === null ? ["off", group] : ["off", group, sub];
  const g = obj(obj(raw).off)[group];
  const cur = sub === null ? g : obj(g)[sub];
  const off = Array.isArray(cur) ? (cur as unknown[]) : [];
  const turnOff = !off.includes(value);
  const next = turnOff ? [...off, value] : off.filter((x) => x !== value);
  if (turnOff && !known.some((k) => !next.includes(k))) return null;
  return setPath(raw, path, next.length ? next : undefined);
}

/** the settings fit what the server takes (≤ 32 KB) — checked before saving, so the owner sees why */
export const settingsFit = (raw: unknown) => new TextEncoder().encode(JSON.stringify(raw ?? {})).length <= MAX_SETTINGS_BYTES;

/* ---------- M7c: rules (spec П4) and use («проверить», П18.8) ---------- */

export type CornerMethod = "cut" | "strip" | "prefab";
export const CORNER_METHODS: readonly CornerMethod[] = ["cut", "strip", "prefab"];
export const STICK_FT = [10, 15, 20] as const;

/** a number rule: whole, its range and default (spec П4 ranges); the screen shows it in `unit` */
interface NumRule { min: number; max: number; def: number; step: number }
/** the company's rules as the screen keeps them: feet and percents where the owner thinks in them */
export const RULE_NUMS = {
  storyFt: { min: 8, max: 20, def: 10, step: 1 },
  hangerSpacingIn: { min: 12, max: 36, def: 24, step: 2 },
  /** a fixed waste, feet, for EVERY gutter stock (#1355); 0 — «без запаса». By default 3 ft of the coil for trimming since version 17 (#5445, the
   *  founder 26.12, #5460), 6 since version 20 (#5712, the founder 02.01: the coil's feed and trim); 0 before 17 (#4704) and for ready sections — they are bought whole */
  wasteFt: { min: 0, max: 100, def: 6, step: 1 },
  /** an INSIDE (and a bay) field-cut corner takes this much gutter, inches. Stays 0–12 until rule 16 step 2: a phone with the old app reads a value above 12 as «out of range» and takes 6 — two devices of one company would buy differently (review of #1381) */
  cutCornerIn: { min: 0, max: 12, def: 6, step: 1 },
  /** an OUTSIDE field-cut corner (#1355, founder 13.11: «для наружного 14 инчей. Для внутреннего 6 инчей»): 14 does not fit 0–12, hence 0–24 here, in a new field the old app does not read */
  cutCornerOutIn: { min: 0, max: 24, def: 14, step: 1 },
  /** a downspout for every started 50 ft (#5445, the founder 25.12: «чтобы было не каждые 40 фит, а каждые 50»; was 40) */
  runPerDsFt: { min: 30, max: 50, def: 50, step: 1 },
  expansionFt: { min: 40, max: 50, def: 50, step: 1 },
  dsExtensionIn: { min: 0, max: 60, def: 0, step: 6 },
  /** an automatic downspout stands this far from the end of its chain, inches (#1246); 3 ft by default (#1473, founder 14.11: «не на
   *  одном футе от края… а на 3 фута»); a company that saved its own value keeps it (read from its settings) */
  dsEdgeIn: { min: 6, max: 72, def: 36, step: 6 },
  /** #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку»): gutter stock a splash guard made of the coil takes, inches */
  splashCoilIn: { min: 6, max: 60, def: 30, step: 6 },
} as const satisfies Record<string, NumRule>;
/** #4704: «Запас» switched on with no feet of the company's own before takes these (the default, #5445; was 10 — #1355) */
export const WASTE_ON_FT = RULE_NUMS.wasteFt.def;
export const USE_NUMS = {
  rivets: { min: 0, max: 16, def: 0, step: 1 },
  sealant: { min: 0, max: 6, def: 0, step: 1 },
  pointsPerTube: { min: 4, max: 20, def: 20, step: 1 },
  // #4334 (the founder 13.12: «~20 саморезов на установку одного downspout — 15 и теряются»)
  // read only for what a version before 17 wrote; since it — `perJoint`
  dsScrewsPerDs: { min: 4, max: 60, def: 20, step: 1 },
  /** #5445 (the founder 25.12: «на каждый elbow 2 самореза, на outlet 2, хомут к даунспоту тоже 2»): screws (or rivets) a joint of the downspout */
  perJoint: { min: 0, max: 10, def: 2, step: 1 },
  solderPointsPerLb: { min: 4, max: 20, def: 10, step: 1 },
  guardPieceFt: { min: 3, max: 10, def: 4, step: 1 },
  /** screws a guard piece takes (Н6, spec 73 §4.4); the kit's own number by default */
  guardScrews: { min: 0, max: 6, def: 2, step: 1 },
} as const satisfies Record<string, NumRule>;

export interface Rules {
  storyFt: number;
  /** the one step of every hanger before #4463 PR-Б; read as the default of `hangerStepIn` and written with the usual K-Style's step
   *  (an older app on another phone of the company counts as before) */
  hangerSpacingIn: number;
  /** #4463 PR-Б: each hanger's own step, inches (`rules.hangerStepIn[kit]`); unset — the old one step */
  hangerStepIn: Record<string, number>;
  hangerExtra: boolean;
  wasteFt: number;
  cutCornerIn: number;
  cutCornerOutIn: number;
  runPerDsFt: number;
  expansionFt: number;
  expansionPart: boolean;
  dsStickFt: (typeof STICK_FT)[number];
  dsShareOffcuts: boolean;
  dsExtensionIn: number;
  /** the program puts a downspout on every chain by itself (#1246); one per `runPerDsFt` of chain, `dsEdgeIn` from the end */
  dsAuto: boolean;
  dsEdgeIn: number;
  /** a new drawing asks first which gutter and downspout it is of (#4153, founder 10.12); off — it opens empty, as before */
  askNew: boolean;
  seamless: boolean;
  corner: CornerMethod;
  /** #4305: a splash guard is made of the coil (its stock goes into the supplier's coil) — else bought ready; the client's estimate line is the same */
  splashCoil: boolean;
  splashCoilIn: number;
  /** #5457: «Gutter fabrication on site» is a line of the client's estimate; on, and no row on a settings page (#5460: an unneeded line is
   *  taken out of the estimate itself) */
  fabricationLine: boolean;
}
export interface Use {
  joints: Record<JointKind, { rivets: number; sealant: number; /** the solder points of a soldered joint (version 17: no longer the sealant's) */ solder: number }>;
  pointsPerTube: number;
  solderPointsPerLb: number;
  touchUpPaint: boolean;
  /** #4335: the screws and anchors holding a downspout to the wall are lines of the client's estimate (default yes, the founder 13.12) */
  wallInEstimate: boolean;
  /** #4338 (founder 13.12: the full list of materials in the estimate and the invoice): the «Materials» appendix — a page at the end of the client's
   *  estimate / invoice (what goes on the house, no prices, no order-only parts). The invoice's — on by default; the estimate's — off
   *  (#4495, founder 16.12 #4496 «А»: one list — the estimate's lines carry what the appendix added, «1 left + 1 right», «3 × 10′ lengths») */
  appendixEstimate: boolean;
  appendixInvoice: boolean;
  /** the joints of the downspouts AND the gutters (#4334: the founder «саморезы вместо заклёпок», by default screws) */
  dsJoin: "rivet" | "screw";
  /** #4334: screws a downspout takes (on screws) */
  dsScrewsPerDs: number;
  /** #5445: screws (or rivets) a joint of the downspout: the outlet, an elbow, an offset, a strap, two sticks */
  perJoint: number;
  /** #4334: the joints' screws and rivets are lines of the client's estimate (default yes) */
  joinInEstimate: boolean;
  guardPieceFt: Record<string, number>;
  /** spike lengths by gutter size are on (off by default: a priced spike keeps its price) */
  spikeBySize: boolean;
  /** spike length by gutter size, inches as text (spec П18.15, «проверить») */
  spikeLenIn: Record<string, (typeof SPIKE_LENGTHS)[number]>;
  woodScrew: (typeof WOOD_SCREWS)[number];
  washer: boolean;
  anchor: (typeof ANCHORS)[number];
  /** a sealant tube per joint color (or one plain sealant) */
  sealantByColor: boolean;
  /** «Защита и демонтаж» (spec 73 §4.4): screws a guard piece takes, by kind */
  guardScrews: Record<string, number>;
  /** «Вывоз мусора» its own line when anything comes off (§2.15 п.7) */
  haulLine: boolean;
}
/** gutter sizes a spike hangs (K, fascia, box) */
export const SPIKE_SIZES = Object.keys(DEFAULT_SPIKE_LENGTH_IN);

const num = (v: unknown, r: NumRule, def = r.def) => (typeof v === "number" && Number.isInteger(v) && v >= r.min && v <= r.max ? v : def);
const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);

/** the company's own feet of waste («без запаса» of before too), else `def` of the coil */
function wasteOf(raw: unknown, def: number): number {
  const r = obj(obj(raw).rules);
  return r.wasteFt === undefined && r.wastePct === 0 ? 0 : num(r.wasteFt, RULE_NUMS.wasteFt, bool(r.seamless, DEFAULT_GUTTER_RULES.seamless) ? def : 0);
}
export function readRules(raw: unknown): Rules {
  const r = obj(obj(raw).rules);
  const d = DEFAULT_GUTTER_RULES;
  return {
    storyFt: num(r.storyFt, RULE_NUMS.storyFt),
    hangerSpacingIn: num(r.hangerSpacingIn, RULE_NUMS.hangerSpacingIn),
    hangerStepIn: Object.fromEntries(ALL_HANGERS.map((id) => [id, num(obj(r.hangerStepIn)[id], RULE_NUMS.hangerSpacingIn, num(r.hangerSpacingIn, RULE_NUMS.hangerSpacingIn))])),
    hangerExtra: bool(r.hangerExtra, d.hangerAtEnds),
    // a company that chose «без запаса» before (the old `wastePct: 0`) keeps it; any other old percent is not read (rule 16): it gets the default
    wasteFt: wasteOf(raw, RULE_NUMS.wasteFt.def),
    cutCornerIn: num(r.cutCornerIn, RULE_NUMS.cutCornerIn),
    cutCornerOutIn: num(r.cutCornerOutIn, RULE_NUMS.cutCornerOutIn),
    runPerDsFt: num(r.runPerDsFt, RULE_NUMS.runPerDsFt),
    expansionFt: num(r.expansionFt, RULE_NUMS.expansionFt),
    expansionPart: bool(r.expansionPart, d.expansionJointPart),
    dsStickFt: (STICK_FT as readonly unknown[]).includes(r.dsStickFt) ? (r.dsStickFt as Rules["dsStickFt"]) : 10,
    dsShareOffcuts: bool(r.dsShareOffcuts, d.dsShareOffcuts),
    dsExtensionIn: num(r.dsExtensionIn, RULE_NUMS.dsExtensionIn),
    dsAuto: bool(r.dsAuto, true),
    askNew: bool(r.askNew, true),
    dsEdgeIn: num(r.dsEdgeIn, RULE_NUMS.dsEdgeIn),
    seamless: bool(r.seamless, d.seamless),
    corner: one(r.corner, CORNER_METHODS, "cut"),
    // #4305: «из катушки» by default (the founder's way); a company that buys them ready switches it off
    splashCoil: bool(r.splashCoil, true),
    splashCoilIn: num(r.splashCoilIn, RULE_NUMS.splashCoilIn),
    fabricationLine: bool(r.fabricationLine, d.fabricationLine),
  };
}

export const JOINT_KINDS = Object.keys(DEFAULT_JOINTS) as JointKind[];
export const GUARD_KINDS = Object.keys(DEFAULT_GUARD_KITS);
/** the kit's own screws a piece (the default of «Винтов на кусок») */
const kitScrews = (id: string) => DEFAULT_GUARD_KITS[id]?.parts.find((p) => p.part === "screw")?.per ?? 0;
export function readUse(raw: unknown): Use {
  const u = obj(obj(raw).use);
  const j = obj(u.joints);
  const g = obj(u.guardPieceFt);
  const perJoint = num(u.perJoint, USE_NUMS.perJoint);
  // the downspout's joints and its outlet go by the one number, unless the company set the joint's own
  const rivets = (kind: JointKind) => (kind === "ds" || kind === "outlet" ? perJoint : DEFAULT_JOINTS[kind].rivets);
  return {
    perJoint,
    joints: Object.fromEntries(
      JOINT_KINDS.map((kind) => {
        const x = obj(j[kind]);
        return [kind, { rivets: num(x.rivets, USE_NUMS.rivets, rivets(kind)), sealant: num(x.sealant, USE_NUMS.sealant, DEFAULT_JOINTS[kind].sealant),
          // the company's one number of points stands for the solder too, as it always did; the default sealant changed without it (#5445)
          solder: num(x.sealant, USE_NUMS.sealant, DEFAULT_JOINTS[kind].solder ?? DEFAULT_JOINTS[kind].sealant) }];
      }),
    ) as Use["joints"],
    pointsPerTube: num(u.pointsPerTube, USE_NUMS.pointsPerTube, DEFAULT_GUTTER_RULES.jointsPerSealantTube),
    solderPointsPerLb: num(u.solderPointsPerLb, USE_NUMS.solderPointsPerLb, DEFAULT_GUTTER_RULES.solderPointsPerLb),
    touchUpPaint: bool(u.touchUpPaint, DEFAULT_GUTTER_RULES.touchUpPaint),
    dsJoin: u.dsJoin === "rivet" ? "rivet" : "screw",
    dsScrewsPerDs: num(u.dsScrewsPerDs, USE_NUMS.dsScrewsPerDs, USE_NUMS.dsScrewsPerDs.def),
    joinInEstimate: bool(u.joinInEstimate, true),
    wallInEstimate: bool(u.wallInEstimate, true),
    appendixEstimate: bool(u.appendixEstimate, false),
    appendixInvoice: bool(u.appendixInvoice, true),
    guardPieceFt: Object.fromEntries(GUARD_KINDS.map((id) => [id, num(g[id], USE_NUMS.guardPieceFt, Math.round(DEFAULT_GUARD_KITS[id]!.pieceIn / 12))])),
    spikeBySize: bool(u.spikeBySize, false),
    spikeLenIn: Object.fromEntries(SPIKE_SIZES.map((sz) => [sz, one(obj(u.spikeLenIn)[sz], SPIKE_LENGTHS, DEFAULT_SPIKE_LENGTH_IN[sz] as (typeof SPIKE_LENGTHS)[number])])),
    woodScrew: one(u.woodScrew, WOOD_SCREWS, WOOD_SCREW as (typeof WOOD_SCREWS)[number]),
    washer: bool(u.washer, false),
    // #4335 (the founder 13.12): a stucco wall takes a plastic anchor and a screw — the default anchor
    anchor: one(u.anchor, ANCHORS, "plastic"),
    sealantByColor: bool(u.sealantByColor, DEFAULT_GUTTER_RULES.sealantByColor),
    guardScrews: Object.fromEntries(GUARD_KINDS.map((id) => [id, num(obj(u.guardScrews)[id], USE_NUMS.guardScrews, kitScrews(id))])),
    haulLine: bool(u.haulLine, DEFAULT_GUTTER_RULES.haulLine),
  };
}

/**
 * The engine's company rules from the settings (spec П22.1): only the whitelisted fields, in the engine's units
 * (inches, a decimal waste). The company's wall table does NOT go: a downspout stores the company's kit itself when it
 * differs (wallValue), so a wall type means the module's kit on the panel and in the engine alike, and a change of the
 * table never changes old drawings (review M7c №1, spec П22.6).
 */
export function toRulesOverride(raw: unknown): GutterRulesOverride {
  const r = readRules(raw);
  const u = readUse(raw);
  return {
    storyHeightIn: r.storyFt * 12,
    hangerSpacingIn: Object.fromEntries(Object.keys(DEFAULT_HANGER_KITS).map((id) => [id, r.hangerStepIn[id] ?? r.hangerSpacingIn])),
    hangerAtEnds: r.hangerExtra,
    // a fixed length for every gutter stock; the old percent (`wastePct`) stays in the saved data (rule 16) and is not read: «10 ft, можно менять» is the one rule (founder 14.11)
    wasteFt: r.wasteFt,
    cutCornerAllowanceIn: r.cutCornerIn,
    cutCornerOutAllowanceIn: r.cutCornerOutIn,
    maxRunPerDownspoutIn: r.runPerDsFt * 12,
    expansionJointIn: r.expansionFt * 12,
    expansionJointPart: r.expansionPart,
    // #5445: a piece is 10 ft, always; the company's old 15 / 20 ft is read only for what it signed before (`rulesOfVersion`)
    dsStickIn: DEFAULT_GUTTER_RULES.dsStickIn,
    dsShareOffcuts: r.dsShareOffcuts,
    dsExtensionIn: r.dsExtensionIn,
    seamless: r.seamless,
    // #4305: the engine adds it to the coil of the gutter a splash guard stands on (purchase only); bought ready — 0
    splashCoilIn: r.splashCoil ? r.splashCoilIn : 0,
    joints: Object.fromEntries(JOINT_KINDS.map((k) => [k, u.joints[k]])),
    jointsPerSealantTube: u.pointsPerTube,
    solderPointsPerLb: u.solderPointsPerLb,
    touchUpPaint: u.touchUpPaint,
    dsJoin: u.dsJoin,
    // #4334: one choice for the downspouts' and the gutters' joints; the screws in the stock's colour, a downspout by its own count
    gutterJoin: u.dsJoin,
    joinColored: true,
    dsScrewsPerDs: u.dsJoin === "screw" ? u.dsScrewsPerDs : 0,
    joinInEstimate: u.joinInEstimate,
    // #4335 (the founder 13.12): the screws and anchors holding a downspout to the wall — the client's estimate lines
    wallFastenersInEstimate: u.wallInEstimate,
    // a piece and its screws by the company (Н6): the kit's other parts stay; a kit without screws gets the #8 one when the company sets some
    guardKits: Object.fromEntries(GUARD_KINDS.map((id) => {
      const kit = DEFAULT_GUARD_KITS[id]!;
      const n = u.guardScrews[id]!;
      const screw = kit.parts.find((p) => p.part === "screw") ?? { part: "screw", per: n, attrs: { screw: "8x0.5" } };
      return [id, { ...kit, pieceIn: u.guardPieceFt[id]! * 12, parts: [...kit.parts.filter((p) => p.part !== "screw"), ...(n > 0 ? [{ ...screw, per: n }] : [])] }];
    })),
    haulLine: u.haulLine,
    fabricationLine: r.fabricationLine,
    kitLengthIn: { spike: u.spikeBySize ? { ...u.spikeLenIn } : {} },
    woodScrew: { screw: u.woodScrew, washer: u.washer },
    anchor: u.anchor,
    sealantByColor: u.sealantByColor,
  };
}

/** the first version of the parts rule with the founder's 16.11 norms (#5149) */
export const NORMS_5149 = 15;
/** the first version of 10 ft of downspout a storey (#5149, the founder 23.12) */
export const DS_PER_STORY = 16;
/** the first version of the counts by #5445 and #5457: a drain's set, a strap made of the coil, a piece of 10 ft (`RULES_BEFORE_17`) */
export const COUNTS_5457 = 17;
/** the first version of the old system's removal as one service a job (#5457) */
export const ONE_REMOVAL = 18;
/** the first version of that service of no storey (#5457) */
export const PLAIN_REMOVAL = 19;
/** the first version of 6 ft of the coil's waste (#5712, the founder 02.01); 3 ft before it, since 17 */
export const WASTE_SIX = 20;
const WASTE_BEFORE_20 = 3;
/** the parts that are bought are counted now just as this version counted them (19 changed a work only, 20 — the waste, which `rulesOfVersion` gives
 *  each version as it was): raise it with the next rule that changes them */
export const BOUGHT_SINCE = 18;
/** #5457: the feet of a line are whole, up — since the same version; none said — the count of now */
export const wholeFeet = (version: unknown): boolean => version === undefined || Number(version) >= ONE_REMOVAL;
/** the default norms before it: fasteners and sealant points a joint, points a tube */
const NORMS_BEFORE_5149 = {
  joints: {
    endcap: { rivets: 2, sealant: 1 }, outlet: { rivets: 4, sealant: 1 }, section: { rivets: 4, sealant: 2 },
    corner_cut: { rivets: 5, sealant: 2 }, corner_strip: { rivets: 5, sealant: 2 }, corner_prefab: { rivets: 5, sealant: 2 },
  },
  pointsPerTube: 8,
};
/**
 * #5149: the engine's rules for a document whose lines an older version wrote (a signed estimate's «Materials» in its invoices): the norms
 * are what they were then — a finished estimate and its invoices never change by themselves. The company's own saved numbers win, as ever.
 */
export function rulesOfVersion(raw: unknown, version: unknown): GutterRulesOverride {
  const v = Number(version);
  if (v >= WASTE_SIX) return toRulesOverride(raw);
  const before20 = { ...toRulesOverride(raw), wasteFt: wasteOf(raw, WASTE_BEFORE_20) };
  if (v >= PLAIN_REMOVAL) return before20;
  if (v >= ONE_REMOVAL) return { ...before20, ...RULES_BEFORE_19 };
  if (v >= COUNTS_5457) return { ...before20, ...RULES_BEFORE_18 };
  if (v >= DS_PER_STORY) return before17(raw);
  // before 10 ft a storey: the downspouts as they were signed — the feet, the sticks, the joints
  if (v >= NORMS_5149) return { ...before17(raw), dsPerStory: false };
  const use = obj(obj(raw).use), own = obj(use.joints);
  const joints = { ...own, ...Object.fromEntries(Object.entries(NORMS_BEFORE_5149.joints).map(([k, j]) => [k, { ...j, ...obj(own[k]) }])) };
  return { ...before17({ ...obj(raw), use: { ...use, joints, pointsPerTube: use.pointsPerTube ?? NORMS_BEFORE_5149.pointsPerTube } }), bentDsSealant: 0, dsPerStory: false };
}
/** the counts before version 17 (#5445, #5457): the kits, the joints' points, the stick and the waste the company had then; its own numbers win */
function before17(raw: unknown): GutterRulesOverride {
  const now = toRulesOverride({ ...obj(raw), use: { ...obj(obj(raw).use), perJoint: undefined } });
  const own = obj(obj(obj(raw).use).joints);
  const rules = obj(obj(raw).rules);
  const joints = Object.fromEntries(JOINT_KINDS.map((k) => {
    const sealant = num(obj(own[k]).sealant, USE_NUMS.sealant, KITS_BEFORE_17.joints[k]?.sealant ?? DEFAULT_JOINTS[k].sealant);
    return [k, { ...now.joints?.[k], sealant, solder: sealant }];
  }));
  return { ...now, ...RULES_BEFORE_17, joints, dsStickIn: readRules(raw).dsStickFt * 12, wasteFt: num(rules.wasteFt, RULE_NUMS.wasteFt, 0),
    maxRunPerDownspoutIn: num(rules.runPerDsFt, RULE_NUMS.runPerDsFt, 40) * 12 };
}

/**
 * Why the store saved nothing (saveModuleSettings → null): the module is off or its trial ended while the page was open,
 * or — the module active — its settings are being read again after someone else's change (core #374). Said under the
 * field (debt №7, spec П22.10 №6; review M7d №3).
 */
export const notSavedKey = (access: string | undefined): "notActive" | "rereading" => (moduleUsable(access as ModuleAccess | undefined) ? "rereading" : "notActive");
