import { D, dec, type Dec, type DecLike } from "./decimal.js";
import {
  DEFAULT_GUARD_KITS,
  DEFAULT_HANGER_BY_MOUNT,
  DEFAULT_HANGER_KITS,
  DEFAULT_JOINTS,
  DEFAULT_WALL_KITS,
  DEFAULT_WALL_KIT_BY_WALL,
  KITS_BEFORE_17,
  WOOD_SCREW,
  type GuardKit,
  type GutterMount,
  type HangerKit,
  type JointKind,
  type JointRule,
  type KitPart,
  type PartUse,
  type WallKit,
} from "./gutterKits.js";

/**
 * Gutters module: parts and labor from a measurement (docs/specs/33-gutters-module.md §3, П4;
 * parts, hangers and consumables — docs/specs/33-gutters-parts.md П18).
 * Input is the module's normalized measurement (no geometry: lengths are already in inches).
 * Output is quantities only, each with a stable `key` (the estimate line's sourceKey, spec §1 S5g),
 * the estimate section and what it is for: the client estimate, the supplier order, or both.
 * Prices come later from the company price list (core K1/K2); nothing here knows a price.
 * Lengths are integer inches in, decimal feet out (engine rule: no JS float math for lengths).
 */

export type GutterProfile = "k" | "half_round" | "euro" | "fascia" | "box";
/** "square" downspouts at suppliers are rectangular (2x2…5x6): rect with that size (spec П18.3 №6) */
export type DsShape = "rect" | "round";
/** id of a hanger kit (DEFAULT_HANGER_KITS or the company's own) */
export type HangerKind = string;
export type DsBottomKind = "none" | "extension" | "splash_block" | "flex" | "drain" | "lower_roof";

/** Estimate sections in the founder's order (spec §6, ТЗ «Смета»). */
export const GUTTER_SECTIONS = [
  "gutter",
  "corners_caps",
  "fasteners",
  "downspouts",
  "adapters",
  "guards",
  "ds_bottom",
  "consumables",
  "labor",
] as const;
export type GutterSection = (typeof GUTTER_SECTIONS)[number];

/** What a gutter is made of: these keys pick the price list item. Copper, zinc and galvanized have no color. */
export interface GutterStock {
  profile: GutterProfile;
  /** nominal size, inches: "5", "6", "7" */
  size: string;
  /** e.g. "aluminum", "steel", "galvalume", "copper", "zinc" (older drawings: "alu_032") */
  material: string;
  /** metal thickness: ".027", ".032", "26ga", "16oz" (company default by material and size) */
  gauge?: string;
  /** "painted" or "mill"; without it a color means painted */
  finish?: "mill" | "painted";
  color?: string;
}

export type RunEnd = { kind: "cap" } | { kind: "corner"; cornerId: string } | { kind: "join" };

export interface MeasuredRun extends GutterStock {
  id: string;
  /** 1, 2, 3, 4 (4 = 4 and up) */
  story: number;
  lengthIn: number;
  /** hanger kit id */
  hanger: HangerKind;
  /** roof edge the gutter hangs on: the module picks the default kit by it (defaultHangerKit) */
  mount?: GutterMount;
  /** own spacing on this run (snow, wind): wins over the kit */
  hangerSpacingIn?: number;
  /** a wedge under every hanger (pitched fascia) */
  wedges?: boolean;
  /** inches of the run covered by guards (0 = none; the founder: guards may cover only a part) */
  guardsIn?: number;
  /** guard kit id */
  guardType?: string;
  /** the old gutter here comes off (spec 73 «Замена»): «Снять старый желоб» by storey */
  tearOff?: boolean;
  /** false — «Только снять» (spec 73): the old gutter comes off and no new one goes up; only its tear-off is counted, it is no part
   *  of a corner, and its downspouts come off too. None — a new gutter, as before */
  install?: false;
  /** the old guards on a run that comes off are taken off too («Была сетка — снять», С3) */
  tearOffGuard?: boolean;
  /** start and end of the run as drawn */
  ends: [RunEnd, RunEnd];
  /** which side of the run the house is, looking from start to end: decides left/right end caps */
  houseSide: "L" | "R";
}

export interface MeasuredCorner extends GutterStock {
  id: string;
  kind: "out" | "in" | "bay";
  /** cut: field-cut and folded; strip: field-cut with a strip miter; prefab: a ready box or bay miter */
  method: "cut" | "strip" | "prefab";
  /** splash guard on an inside corner */
  splashGuard?: boolean;
  story: number;
}

export interface MeasuredDownspout {
  id: string;
  runId: string;
  shape: DsShape;
  /** "2x3", "3x4" for rect; "3", "4" for round */
  size: string;
  /** plain or corrugated */
  dsStyle?: "plain" | "corrugated";
  material: string;
  gauge?: string;
  finish?: "mill" | "painted";
  color?: string;
  /** own height in inches; default = story × story height (the founder: 10 ft per story) */
  heightIn?: number;
  /** the old downspout here comes off (С2): «Снять старый водосток» by its storey */
  tearOff?: boolean;
  /** false — «Только снять»: it comes off and no new one goes up (no parts, no outlet); a downspout of a removed run is removed too */
  install?: false;
  /**
   * elbows: rect A/B and their angles; round by angle "45".."90"; qty may be 0. `angle` — a rect A/B elbow's degrees (G2, v43;
   * none = 75°, the default): never in the price (spec 33-gutters-price-key §2 — a rect elbow is priced by A/B), only in the supplier
   * order and the work drawing (`orderAttrs`); a round one's angle is its `style`
   */
  elbows?: { style: string; qty: number; angle?: number }[];
  /** offsets, inches: standard ones by the rules (1, 2, 4); anything else is a custom part. `style` A/B (G2; none = A): in the order, not the price */
  offsets?: { lengthIn: number; qty: number; style?: "A" | "B" }[];
  /**
   * the downspout's own storey (G2): its length is 10 ft × this storey; none — the storey of its gutter (old drawings, and the window
   * writes it only when it differs). Elbows and labor do not depend on it
   */
  story?: number;
  /**
   * The elbows are bent on site (`field`) or ready-made (`ready`) — one for the whole downspout (spec 33-gutters-consumption §2.1).
   * Unset: `bendOf` decides (a plain rectangular one with no elbows of its own is bent on site). Old phones do not know it.
   */
  elbowBend?: ElbowBend;
  /** size changes on the way down, e.g. 3x4 → 2x3 */
  reducers?: { to: string; qty: number }[];
  bottom: { kind: DsBottomKind; lengthIn?: number; color?: string; /** drain pipe size, inches */ pipe?: string };
  /** the wall the downspout is fastened to: picks the wall kit (or a wall kit id) */
  wall?: string;
  /**
   * what sits on top (G2, the stand v43): a funnel, a Y funnel (a corrugated one only), a leader head — ornate 14″, tapered, molded.
   * `conductor` — older drawings' leader head: read and counted as before, new ones never pick it
   */
  head?: DsHead;
  /** older drawings: = head "funnel" */
  funnel?: boolean;
  outletScreen?: boolean;
  /**
   * #535 (founder 20.12: «эти аутлеты нужно делать на выбор… круглый даунспот — круглые аутлеты; квадратный — или квадратные, или
   * круглые»; spec 33-gutters-parts П18.16): the outlet cut in the gutter when it is not the pipe's own shape and size — a round 2⅜″ /
   * 2¾″ under a rectangular pipe. Unset — the pipe's (every old drawing: the same key and price). A round pipe never takes a rectangular
   * one (ignored). The outlet's screen follows the outlet. The «D» end outlet is its own part — never this
   */
  outlet?: { shape: DsShape; size: string };
  /**
   * #4160 (founder 10.12: «как мне удалить даунспот, а аутлет оставить?… через аутлет вода перетекает в нижний гаттерс»): only the outlet
   * is cut in the gutter, no downspout under it — the water drops into a lower gutter. Counted: the outlet (or the end outlet), its joint
   * kit, its screen, the old downspout's tear-off, and the work of cutting it («Outlet cut»); nothing of a pipe. Unset — a downspout as
   * always (every old drawing). «Только снять» (`install: false`) wins: nothing goes up.
   */
  outletOnly?: true;
  /**
   * #4197 PR-2b: an outlet only drops its water onto the gutter below — a splash guard on that gutter (the id of the run it goes on, the
   * drawing finds it). Counted only with `outletOnly`: `splashguard.<profile>.<size>` of that run (the same part as an inside corner's),
   * rule `splash_guard_outlet`; a run not put up, gone, or with no size — nothing. Unset — none (every old drawing).
   */
  splashGuardOn?: string;
  /** cutoff with a diverter (rain barrel) */
  diverter?: boolean;
  eaveBox?: "open" | "closed" | "sloped";
  /** half round: an end section with an outlet at this end of the run replaces the end cap and the outlet */
  endOutlet?: "start" | "end";
}

export type ElbowBend = "field" | "ready";
export type DsHead = "funnel" | "conductor" | "y_funnel" | "ornate14" | "tapered" | "molded";
/** leader heads of the stand (G2): one part, the style picks the item; none priced — an honest «нет цены» line until the company prices it */
export const LEADER_HEADS = ["ornate14", "tapered", "molded"] as const;
/** the angle of a rect A/B elbow without its own (v43) */
export const DEFAULT_ELBOW_ANGLE = 75;

export interface MeasuredChain {
  id: string;
  runId: string;
  story: number;
  /** chain length; default = story height */
  lengthIn?: number;
  /** #4622: the old one here comes off — the work of taking a downspout down, by its storey and feet */
  tearOff?: boolean;
  /** #4622: false — «Только снять»: it comes off, no Rain Chain and no adapter go up; a chain of a removed run comes off with it */
  install?: false;
}

/** A Y: two downspouts join into one (the second continues). */
export interface MeasuredWye {
  id: string;
  dsIds: [string, string];
}

export interface MeasurementInput {
  runs: MeasuredRun[];
  corners: MeasuredCorner[];
  downspouts: MeasuredDownspout[];
  chains?: MeasuredChain[];
  wyes?: MeasuredWye[];
  /** the haul of the old gutters, one line a job when anything comes off (§2.15 п.7); false — the measurement says no haul */
  haul?: boolean;
}

/** Company rules (spec П4, П18.10). Every value is a company setting with this default. */
export interface GutterRules {
  storyHeightIn: number;
  /** a fixed waste, feet, for EVERY gutter stock (each coil or section line is bought with it); 0 — no waste (#1355, founder 14.11: «10 фит запас на каждый вид желоба»; a percent is not counted any more) */
  wasteFt: number;
  /** extra gutter an INSIDE (and, until the founder says otherwise, a bay) field-cut corner uses, inches (a prefab corner uses none) */
  cutCornerAllowanceIn: number;
  /** extra gutter an OUTSIDE field-cut corner uses, inches (#1355, founder 13.11: «для наружного 14 инчей, для внутреннего 6»); a saved company without it gets the default */
  cutCornerOutAllowanceIn: number;
  /** #4305 (founder 13.12: «splash guard делаем из катушки — 2,5 фута на штуку»): gutter stock a splash guard is made of, inches — every
   *  splash guard adds it to the coil (or sections) of the gutter it stands on, in the supplier's purchase only; 0 — bought ready (the
   *  engine's default: nothing changes). The client's estimate line of the splash guard is the same either way */
  splashCoilIn: number;
  /** downspouts are bought in sticks */
  dsStickIn: number;
  /** an extension is cut from the offcuts of any downspout of its kind (first fit decreasing); off — only of its own. Never another downspout
   *  (the founder 23.12: «из обрезков не красиво, только на экстендеры») */
  dsShareOffcuts: boolean;
  /** added to every downspout's length (PRD 06 ds_extension_ft) */
  dsExtensionIn: number;
  /** seamless from a coil (one piece per run) or sectional */
  seamless: boolean;
  sectionLengthIn: number;
  hangerKits: Record<string, HangerKit>;
  /** company spacing by kit id; a run's own spacing wins */
  hangerSpacingIn: Record<string, number>;
  /** a hanger at both ends of every run: floor(length / spacing) + 1 (40 ft at 2 ft → 21); off: ceil(length / spacing) */
  hangerAtEnds: boolean;
  wallKits: Record<string, WallKit>;
  /** wall kit by downspout shape and wall */
  wallKitByWall: Record<string, Record<string, string>>;
  defaultWall: string;
  /** inches of downspout per wall fastener (2 per 10 ft) */
  dsFastenerSpacingIn: number;
  /** #4335 (the founder 13.12: «хомуты отдельной строкой со своей ценой; шурупы тоже в смету, клиент пусть видит»): the wood
   *  screws and anchors that hold a downspout to the wall are lines of the client's estimate (`both`, `fastens: "ds"` — apart from the
   *  same screw of a hanger kit, which stays for the order). The engine's default is false — counted as before; the app turns it on */
  wallFastenersInEstimate: boolean;
  guardKits: Record<string, GuardKit>;
  /** guard kit for a run with guards but no type */
  defaultGuard: string;
  joints: Record<JointKind, JointRule>;
  /** downspout joints: pop rivets or #8 x 1/2 screws */
  dsJoin: "rivet" | "screw";
  /** #4334 (the founder 13.12: «саморезы вместо заклёпок; окрашенные заклёпки и окрашенные саморезы — разные позиции; обычно саморезы,
   *  профессионалы — заклёпками»): the gutter's joints (end caps, outlets, corners, sections) on #8 screws or rivets; default rivets (as before) */
  gutterJoin: "rivet" | "screw";
  /** #4334: a joint's screws take the painted stock's colour, as its rivets do (a coloured screw is its own item); default false (as before) */
  joinColored: boolean;
  /** #4334: screws a downspout takes whatever its joints (the founder: «~20 на установку одного downspout — 15 и теряются»); 0 — by its joints (as before).
   *  Read only before version 17 (`counts17`): since it a downspout is counted by its joints (#5445, the founder 25.12) */
  dsScrewsPerDs: number;
  /** #4334: the joints' rivets and screws are lines of the client's estimate; default false — for the order only (as before) */
  joinInEstimate: boolean;
  /** sealant points per tube (#5149, the founder 16.11: «1 тюбик на 20 точек… я ещё замерю, проверю»; was 8) */
  jointsPerSealantTube: number;
  /** #5149 (the founder 16.11 §2.14 п.8: «когда делаешь загиб»): sealant points of a downspout bent on site; a soldered metal takes none */
  bentDsSealant: number;
  /** sealant in the joint's color (painted stock: one line per color; mill: plain sealant) — spec П18.15. Off by default:
   *  an item priced as plain «sealant» keeps its price until the company turns this on */
  sealantByColor: boolean;
  /** a length attribute of a kit part by gutter size, inches: { spike: { "5": "7" } } (spec П18.15). Empty by default:
   *  an item priced without a length keeps its price until the company turns lengths on (DEFAULT_SPIKE_LENGTH_IN) */
  kitLengthIn: Record<string, Record<string, string>>;
  /** the wood screw of the kits: its size and a washer (spec П18.15) */
  woodScrew: { screw: string; washer: boolean };
  /** the masonry anchor of the kits: "masonry" (any) or a size */
  anchor: string;
  /** soldered metals take solder instead of sealant (М1: copper and zinc) */
  solderedMaterials: string[];
  solderPointsPerLb: number;
  /** solder points of one downspout joint of a soldered metal (М2, founder 16.11: 1); none when the downspout joints are screwed */
  solderPointsPerDsJoint: number;
  /** the soldering kit's parts (М4–М6, Н10): pounds of solder a can of flux does, points a gas cylinder does, points a pack of
   *  abrasive does, cans of soda a job */
  solderLbPerFluxCan: number;
  solderPointsPerGas: number;
  solderPointsPerAbrasive: number;
  solderSodaPerJob: number;
  /** the metal of the screws, anchors and strap strip on a gutter or downspout of this metal (М8; founder 16.11 «винты к меди —
   *  медные»); a metal not listed keeps its fasteners as they were (no `metal` — the keys and prices of aluminum and steel stay) */
  fastenerMetal: Record<string, string>;
  /** one touch-up can per painted color with field cuts */
  touchUpPaint: boolean;
  /** end caps of these profiles come left and right */
  sidedCapProfiles: string[];
  /** elbows of a corrugated rectangular downspout without its own (A, B): founder 16.11 «у ребристого 3 штуки A» (#1776) */
  defaultElbows: { style: string; qty: number }[];
  /** …of a plain (smooth) rectangular one: founder 16.11 «у прямого водостока стандартно колен 0» — it is bent on site (#1776) */
  defaultElbowsPlain: { style: string; qty: number }[];
  /** …of a round one (30°…90°; «A» is not a round elbow, #871): the same three as a rectangular one, 75° (#5457, the founder 26.12; was one) */
  defaultElbowsRound: { style: string; qty: number }[];
  /** offsets of a round one without its own: none (#5457; was 1 × 2″, §2.15 №2) */
  defaultOffsetsRound: { lengthIn: number; qty: number }[];
  /** bends of a downspout bent on site when it has no elbows of its own (spec §2.1, Н2) */
  fieldBends: number;
  /** downspout one bend on site takes, inches, by its size «2x3» (founder 16.11 «зависит от размера водостока», §2.15 №3, Н7) */
  bendInBySize: Record<string, number>;
  /** …of a size not in the table */
  bendInDefault: number;
  /** 10 ft a storey (version 16, #5149). `false` — a document of an estimate an older version wrote: its downspouts are counted as they were then
   *  (the length with the bends rounded up, its sticks, joints and fasteners) — never a company's setting */
  dsPerStory: boolean;
  /**
   * #5445, #5457 (the founder 25–26.12, version 17): a downspout into a drain is 2 elbows, an offset and the adapter, and no pipe of the drain by
   * the foot; an extension is bought as the downspout's pipe only; a can of touch-up for every colour of the job; a leader head is one part;
   * cutting an outlet is no work of the client's. `false` — a document of an estimate an older version wrote (`RULES_BEFORE_17`), never a setting
   */
  counts17: boolean;
  /** #5457: «Gutter fabrication on site» — the feet of a gutter made from the coil, a work of its own in the client's estimate */
  fabricationLine: boolean;
  /**
   * #5457 (the founder 26.12, version 18): the old system comes off as ONE service a job, whatever comes off. `false` — a document of
   * an older version (`RULES_BEFORE_18`): the old gutter, the downspout and the guards by the foot; never a setting
   */
  oneRemoval: boolean;
  /** …and that service was of the highest storey anything comes off at: a document of version 18 (`RULES_BEFORE_19`). `false` — of no storey, the price is the
   *  person's in the estimate (the founder 26.12: «не может быть 1, 2, 3, 4 этаж… одну позицию»); never a setting */
  removalByStory: boolean;
  /** #5457 (the founder 26.12, version 18): feet are sold whole — the coil is rounded up by `wholeFt`. `false` — a document of an older version; never a setting */
  wholeFeet: boolean;
  /** an OLD downspout's tear-off is rounded up to this many feet (Д1, Н8); a new one is counted by `downspoutOrderIn` (#5149) */
  dsRoundUpFt: number;
  /** offsets sold ready-made; others are marked custom */
  stdOffsetsIn: number[];
  /** advice: max gutter length one downspout drains */
  maxRunPerDownspoutIn: number;
  /** advice: aluminum expansion joint spacing (the old single number; it is `expansionJointInByMetal.aluminum` unless that is set) */
  expansionJointIn: number;
  /** expansion joint spacing by metal (Ж6, Н9; founder 16.11: copper 40 ft, zinc 33 ft, steel none, aluminum as before) */
  expansionJointInByMetal: Record<string, number>;
  /** add the expansion joints as parts, not only as advice */
  expansionJointPart: boolean;
  /** «Вывоз мусора» its own line, one a job, when anything comes off (founder 16.11 §2.15 п.7); off — the tear-off price carries it */
  haulLine: boolean;
}

export const DEFAULT_GUTTER_RULES: GutterRules = {
  storyHeightIn: 120,
  // #4704 (the founder 19.12: «стандартно давай будет запас… 0. Но где-то должна быть строка такая, что типа запас»): none by default;
  // the company's «Запас» in Gutters settings → Estimate sets it
  wasteFt: 0,
  cutCornerAllowanceIn: 6,
  cutCornerOutAllowanceIn: 14,
  splashCoilIn: 0,
  dsStickIn: 120,
  dsShareOffcuts: true,
  dsExtensionIn: 0,
  seamless: true,
  sectionLengthIn: 120,
  hangerKits: DEFAULT_HANGER_KITS,
  hangerSpacingIn: {},
  hangerAtEnds: true,
  wallKits: DEFAULT_WALL_KITS,
  wallKitByWall: DEFAULT_WALL_KIT_BY_WALL,
  defaultWall: "wood",
  dsFastenerSpacingIn: 60,
  wallFastenersInEstimate: false,
  guardKits: DEFAULT_GUARD_KITS,
  defaultGuard: "micromesh",
  haulLine: true,
  joints: DEFAULT_JOINTS,
  dsJoin: "rivet",
  gutterJoin: "rivet",
  joinColored: false,
  dsScrewsPerDs: 0,
  joinInEstimate: false,
  jointsPerSealantTube: 20,
  bentDsSealant: 1,
  sealantByColor: false,
  kitLengthIn: {},
  woodScrew: { screw: WOOD_SCREW, washer: false },
  anchor: "masonry",
  solderedMaterials: ["copper", "zinc"],
  solderPointsPerLb: 10,
  solderPointsPerDsJoint: 1,
  solderLbPerFluxCan: 4,
  solderPointsPerGas: 40,
  solderPointsPerAbrasive: 40,
  solderSodaPerJob: 1,
  fastenerMetal: { copper: "copper", zinc: "stainless" },
  touchUpPaint: true,
  sidedCapProfiles: ["k", "fascia"],
  defaultElbows: [{ style: "A", qty: 3 }],
  defaultElbowsPlain: [],
  defaultElbowsRound: [{ style: "75", qty: 3 }],
  defaultOffsetsRound: [],
  fieldBends: 3,
  bendInBySize: { "2x2": 6, "2x3": 6, "3x4": 6, "4x5": 6 },
  bendInDefault: 6,
  dsPerStory: true,
  counts17: true,
  fabricationLine: true,
  oneRemoval: true,
  removalByStory: false,
  wholeFeet: true,
  dsRoundUpFt: 10,
  stdOffsetsIn: [1, 2, 4],
  maxRunPerDownspoutIn: 600,
  expansionJointIn: 600,
  expansionJointInByMetal: { aluminum: 600, copper: 480, zinc: 396 },
  expansionJointPart: false,
};

/** the steps the estimate's downspout may be rounded up to, feet (Н8) */
export const DS_ROUND_STEPS_FT: readonly number[] = [1, 5, 10];

/** Company rule overrides: kit maps merge with the defaults by id, the wall table by shape and wall, joints by field. */
export type GutterRulesOverride = Partial<Omit<GutterRules, "joints">> & {
  joints?: Partial<Record<JointKind, Partial<JointRule>>>;
};

/** what the rules were before version 19 (#5457): the one removal of the old system — by its highest storey */
export const RULES_BEFORE_19: GutterRulesOverride = { removalByStory: true };

/** what the rules were before version 18 (#5457): the old system off by the foot, three works; the feet of a line to 1/16″ */
export const RULES_BEFORE_18: GutterRulesOverride = { ...RULES_BEFORE_19, oneRemoval: false, wholeFeet: false };

/** what the rules were before version 17 (#5445, #5457): a document an older version wrote is counted by them — over the company's settings, under its
 *  own saved numbers of a joint (the app puts those on top) */
export const RULES_BEFORE_17: GutterRulesOverride = {
  ...RULES_BEFORE_18,
  counts17: false,
  fabricationLine: false,
  maxRunPerDownspoutIn: 480,
  defaultElbowsRound: [{ style: "75", qty: 1 }],
  defaultOffsetsRound: [{ lengthIn: 2, qty: 1 }],
  ...KITS_BEFORE_17,
};

/** rules that divide: must be whole inches / counts > 0, else the default (a blank field on a screen is 0) */
const POSITIVE: (keyof GutterRules)[] = ["storyHeightIn", "dsStickIn", "sectionLengthIn", "dsFastenerSpacingIn", "jointsPerSealantTube", "solderPointsPerLb", "maxRunPerDownspoutIn", "expansionJointIn", "solderLbPerFluxCan", "solderPointsPerGas", "solderPointsPerAbrasive"];
const okPos = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

export function resolveGutterRules(over?: GutterRulesOverride): GutterRules {
  const d = DEFAULT_GUTTER_RULES;
  // a settings screen may send { wastePct: undefined }: undefined never replaces a default
  const o = Object.fromEntries(Object.entries(over ?? {}).filter(([, v]) => v !== undefined)) as GutterRulesOverride;
  const joints = { ...d.joints };
  for (const [k, j] of Object.entries(o.joints ?? {}) as [JointKind, Partial<JointRule>][]) joints[k] = { ...d.joints[k], ...j };
  const wallKitByWall: Record<string, Record<string, string>> = { ...d.wallKitByWall };
  for (const [shape, walls] of Object.entries(o.wallKitByWall ?? {})) wallKitByWall[shape] = { ...d.wallKitByWall[shape], ...walls };
  const r: GutterRules = {
    ...d,
    ...(o as Partial<GutterRules>),
    hangerKits: { ...d.hangerKits, ...o.hangerKits },
    hangerSpacingIn: { ...d.hangerSpacingIn, ...o.hangerSpacingIn },
    wallKits: { ...d.wallKits, ...o.wallKits },
    wallKitByWall,
    guardKits: { ...d.guardKits, ...o.guardKits },
    joints,
    // only text lengths (a number would break the key); a copy, never the caller's object (review V1 №4, №7)
    kitLengthIn: Object.fromEntries(
      Object.entries({ ...d.kitLengthIn, ...o.kitLengthIn }).map(([part, t]) => [part, Object.fromEntries(Object.entries(t ?? {}).filter(([, v]) => typeof v === "string" && v.trim() !== ""))]),
    ),
    woodScrew: { ...d.woodScrew, ...o.woodScrew },
    bendInBySize: { ...d.bendInBySize, ...o.bendInBySize },
    fastenerMetal: { ...d.fastenerMetal, ...o.fastenerMetal },
    // the old single spacing a company set is its aluminum's (Н9: «старое expansionFt читается как шаг алюминия»)
    expansionJointInByMetal: { ...d.expansionJointInByMetal, ...o.expansionJointInByMetal },
  };
  r.woodScrew = { ...r.woodScrew, washer: r.woodScrew.washer === true };
  if (typeof r.sealantByColor !== "boolean") r.sealantByColor = d.sealantByColor;
  if (typeof r.woodScrew.screw !== "string" || !r.woodScrew.screw.trim()) r.woodScrew = { ...r.woodScrew, screw: d.woodScrew.screw };
  if (typeof r.anchor !== "string" || !r.anchor.trim()) r.anchor = d.anchor;
  for (const k of POSITIVE) if (!okPos(r[k])) (r as unknown as Record<string, unknown>)[k] = d[k];
  // the old single spacing a company set is its aluminum's (Н9: «старое expansionFt читается как шаг алюминия»), unless it set aluminum's own
  if (o.expansionJointIn !== undefined && o.expansionJointInByMetal?.aluminum === undefined) r.expansionJointInByMetal = { ...r.expansionJointInByMetal, aluminum: r.expansionJointIn };
  if (typeof r.hangerAtEnds !== "boolean") r.hangerAtEnds = d.hangerAtEnds;
  if (typeof r.dsPerStory !== "boolean") r.dsPerStory = d.dsPerStory;
  if (typeof r.counts17 !== "boolean") r.counts17 = d.counts17;
  if (typeof r.fabricationLine !== "boolean") r.fabricationLine = d.fabricationLine;
  if (typeof r.oneRemoval !== "boolean") r.oneRemoval = d.oneRemoval;
  if (typeof r.removalByStory !== "boolean") r.removalByStory = d.removalByStory;
  if (typeof r.wholeFeet !== "boolean") r.wholeFeet = d.wholeFeet;
  if (!Number.isInteger(r.dsExtensionIn) || r.dsExtensionIn < 0) r.dsExtensionIn = 0;
  if (!Number.isInteger(r.wasteFt) || r.wasteFt < 0) r.wasteFt = d.wasteFt;
  if (!Number.isInteger(r.cutCornerAllowanceIn) || r.cutCornerAllowanceIn < 0) r.cutCornerAllowanceIn = d.cutCornerAllowanceIn;
  if (!Number.isInteger(r.cutCornerOutAllowanceIn) || r.cutCornerOutAllowanceIn < 0) r.cutCornerOutAllowanceIn = d.cutCornerOutAllowanceIn;
  if (!Number.isFinite(r.splashCoilIn) || r.splashCoilIn < 0 || r.splashCoilIn > 120) r.splashCoilIn = d.splashCoilIn;
  // whole and ≥ 0, else the default (a blank field is 0 — for these 0 is a real choice: no bends, nothing eaten, no rounding)
  const wholeOr = (v: unknown, def: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : def);
  r.fieldBends = wholeOr(r.fieldBends, d.fieldBends);
  r.solderPointsPerDsJoint = wholeOr(r.solderPointsPerDsJoint, d.solderPointsPerDsJoint);
  r.solderSodaPerJob = wholeOr(r.solderSodaPerJob, d.solderSodaPerJob);
  if (!Array.isArray(r.solderedMaterials) || !r.solderedMaterials.every((m) => typeof m === "string")) r.solderedMaterials = d.solderedMaterials;
  // a spacing of a metal that is not a whole number > 0 is none for it (no joints), never a division by 0
  // a blank field (0) is the default, as every other norm (review PR-2 №5); a metal without a default and without a number — none
  r.expansionJointInByMetal = Object.fromEntries(Object.entries(r.expansionJointInByMetal).map(([k, v]) => [k, okPos(v) ? v : d.expansionJointInByMetal[k]] as const).filter((e): e is readonly [string, number] => okPos(e[1])));
  r.fastenerMetal = Object.fromEntries(Object.entries(r.fastenerMetal).filter(([, v]) => typeof v === "string" && v.trim() !== ""));
  r.bendInDefault = wholeOr(r.bendInDefault, d.bendInDefault);
  // the estimate's downspout step is one of 1 / 5 / 10 ft (Н8): a blank field (0) or anything else never stops the rounding silently
  if (!DS_ROUND_STEPS_FT.includes(r.dsRoundUpFt)) r.dsRoundUpFt = d.dsRoundUpFt;
  r.bendInBySize = Object.fromEntries(Object.entries(r.bendInBySize).map(([k, v]) => [k, wholeOr(v, d.bendInBySize[k] ?? r.bendInDefault)]));
  const list = <T extends { qty: number }>(v: unknown, def: T[], ok: (x: T) => boolean): T[] =>
    Array.isArray(v) && v.every((x) => !!x && typeof x === "object" && Number.isInteger((x as T).qty) && (x as T).qty >= 0 && ok(x as T)) ? (v as T[]) : def;
  r.defaultElbowsRound = list(r.defaultElbowsRound, d.defaultElbowsRound, (e) => typeof e.style === "string" && e.style.trim() !== "");
  r.defaultOffsetsRound = list(r.defaultOffsetsRound, d.defaultOffsetsRound, (o) => Number.isInteger(o.lengthIn) && o.lengthIn > 0);
  return r;
}

/** The default hanger kit for a profile and roof edge (company table, spec П18.6). */
export function defaultHangerKit(profile: GutterProfile, mount: GutterMount, byMount: Record<string, Record<string, string>> = DEFAULT_HANGER_BY_MOUNT): string {
  return byMount[profile]?.[mount] ?? "hidden";
}

export interface PartQty {
  /** stable key: the same part on the next recalculation has the same key */
  key: string;
  section: GutterSection;
  /** decimal string */
  qty: string;
  unit: "ft" | "ea" | "lb";
  use: PartUse;
  kind: "material" | "labor";
  /** what to look up in the price list (profile, size, material, color, …) */
  attrs: Record<string, string>;
  /**
   * what the supplier order and the work drawing need that never picks the price (G2): a rect elbow's angle, an offset's style B.
   * Never read by the price lookup (`matchAttrs` reads `attrs` only); its values are in the part's key, so two angles are two parts
   */
  orderAttrs?: Record<string, string>;
  /**
   * Why the engine added it (spec 33-gutters-consumption §2.13, «ничего молча», founder 16.11): the rule, its numbers and the company
   * setting where the number changes. Every part the engine derived itself has it; a part of the drawing (a gutter, a downspout, an
   * elbow, …) has none. Never in `attrs` — those pick the price item. The screen writes the words (i18n `mod.gutters.why.<rule>`).
   */
  why?: PartWhy;
  /** the gutter stock line (coil or sections): its inches by where they come from — drawn, corner allowances, reserve (§2.12) */
  coilBreakdown?: CoilBreakdown;
  /** #5457: the crew makes it of what is bought by the foot (a strap of the coil, a cut of the pipe for an extension): the client pays for the piece, the
   *  supplier's order never has it. Any other part of the estimate alone (a guard by the foot) is no piece made */
  made?: true;
}

/** the closed list of reasons (spec 33-gutters-consumption §2.13: a new rule is a row there first) */
export const WHY_RULES = [
  "sealant_points", "solder_points", "flux_per_solder", "gas_per_points", "abrasive_per_points", "soda_per_job",
  "rivets_per_joints", "ds_joint_screws", "ds_screws_per_ds", "joint_screws", "kit_screws", "kit_anchors", "hangers_spacing", "kit_per_hanger",
  "ds_straps_per_ds", "flat_coil_straps", "touch_up_per_color", "corner_allowance", "coil_reserve", "bend_in_place",
  "ds_per_story", "ds_round_up", "ds_sticks", "slip_joints", "outlet_per_ds", "endcap_free_end", "splash_guard_inside", "splash_guard_outlet", "expansion_joint",
  "guard_pieces", "adapter_per_bottom", "soldering_kit", "solder_work",
] as const;
export type WhyRule = (typeof WHY_RULES)[number];
export interface PartWhy {
  rule: WhyRule;
  /** the numbers of the text: lengths in inches (`…In`) or feet (`…Ft`) as the name says, counts whole */
  params: Record<string, string | number>;
  /** the company setting's field where the number changes */
  setting?: string;
  /** one line, more rules (a #8 screw of the downspout joints and of the straps): each with its own numbers */
  also?: PartWhy[];
}
export interface CoilBreakdown {
  /** the runs of this stock as drawn */
  drawnIn: number;
  /** the corner allowances (cut on site) of this stock */
  cornersIn: number;
  /** the reserve */
  wasteIn: number;
  /** #4305: the splash guards made of this stock (`splashCoilIn` each); absent when none */
  splashIn?: number;
}

export type GutterAdvice =
  /** a joined line (its first run's id, the whole line's length and downspouts) short of downspouts, #5149 */
  | { code: "run_long_for_downspouts"; runId: string; lengthIn: number; downspouts: number }
  | { code: "expansion_joint"; runId: string; joints: number }
  | { code: "downspout_without_run"; downspoutId: string }
  | { code: "lower_roof_from_first_story"; downspoutId: string }
  | { code: "corner_missing"; runId: string; cornerId: string }
  | { code: "run_without_downspout"; runId: string }
  | { code: "hanger_kit_unknown"; runId: string; hanger: string }
  | { code: "wall_kit_unknown"; downspoutId: string; wall: string }
  | { code: "guard_kit_unknown"; runId: string; guard: string }
  | { code: "end_outlet_not_cap"; downspoutId: string }
  | { code: "wye_downspout_missing"; wyeId: string }
  | { code: "wye_sizes_differ"; wyeId: string }
  | { code: "wye_same_downspout"; wyeId: string }
  | { code: "end_outlet_taken"; downspoutId: string }
  | { code: "strip_size_unknown"; downspoutId: string; size: string }
  /** copper next to aluminum or steel (a downspout on a gutter, two gutters at a corner): the metals corrode each other (§2.7) */
  | { code: "galvanic_pair"; ids: [string, string]; metals: [string, string] }
  /** a length or spacing that was not a whole number of inches ≥ 0 (or > 0 for spacing) was fixed */
  | { code: "input_fixed"; id: string; field: string };

export interface GutterPartsResult {
  parts: PartQty[];
  advice: GutterAdvice[];
}

/** a rect elbow's own angle as text when it is not the default 75° (a whole number of degrees 1…179), else none */
const elbowAngle = (a: unknown): string | undefined =>
  typeof a === "number" && Number.isInteger(a) && a > 0 && a < 180 && a !== DEFAULT_ELBOW_ANGLE ? String(a) : undefined;

/** a key segment: dots inside values (".032") would read as separators */
const seg = (v: string) => v.replace(/\./g, "");
const stockKey = (s: GutterStock) => [s.profile, s.size, s.material, ...(s.gauge ? [seg(s.gauge)] : []), s.color ?? "-"].join(".");
const stockAttrs = (s: GutterStock): Record<string, string> => ({
  profile: s.profile,
  size: s.size,
  material: s.material,
  ...(s.gauge ? { gauge: s.gauge } : {}),
  ...(s.finish ? { finish: s.finish } : {}),
  ...(s.color ? { color: s.color } : {}),
});
const ft = (inches: Dec): Dec => inches.div(12);
/** half of 1/32″ in feet and less: what is left of adding fractions up (80.0001), never a length somebody measured (1/16″ = 0.0052 ft) */
const FT_NOISE = "0.002";
/** #5457 (the founder 26.12: «they do not sell by the inch, they sell by the foot»): a line's feet to bill and to buy — whole, up: 83′ 4″ → 84; 80 stays 80 */
export const wholeFt = (feet: DecLike): Dec => {
  const up = dec(feet).sub(FT_NOISE).ceil();
  return up.lt(0) ? dec(0) : up;
};
const storyKey = (story: number) => String(Math.min(Math.max(story, 1), 4));
const painted = (s: { finish?: string; color?: string }) => (s.finish ? s.finish === "painted" : !!s.color);
/** the metal of fittings and fasteners: a copper gutter takes copper hangers and rivets, a steel one steel */
export function metalOf(material: string): string {
  if (material.startsWith("copper")) return "copper";
  if (material.startsWith("zinc")) return "zinc";
  if (/^(steel|galv|bond)/.test(material)) return "steel";
  return "aluminum";
}
/** the metal of a material only when it is known (an unknown material — vinyl, blank — is no metal: no galvanic advice for it) */
export function knownMetal(material: string | undefined): string | undefined {
  if (!material) return undefined;
  if (material.startsWith("alu")) return "aluminum";
  const m = metalOf(material);
  return m === "aluminum" ? undefined : m;
}
/** fasteners every kit and joint share (screws, anchors): one section whatever brought them first */
const CONSUMABLE_PARTS = new Set(["screw", "anchor"]);

interface KitCtx { gutter?: GutterStock; ds?: { shape: string; size: string; material: string; finish?: string; color?: string }; kitId?: string }
/** the fasteners whose metal follows the gutter's or the downspout's (М8) */
const METAL_FASTENERS = new Set(["screw", "anchor", "flat_coil"]);
/** a fastener's metal on this material (М8): copper — copper, zinc — stainless; other metals none (their keys stay as they were) */
const fastenerMetalOf = (material: string | undefined, rules: Pick<GutterRules, "fastenerMetal">): string | undefined =>
  material ? rules.fastenerMetal[metalOf(material)] : undefined;

/** a kit part's attributes and key: part + attribute values in key-name order */
/** the company's fastener choices (spec П18.15): the kits' wood screw and anchor, a part's length by gutter size */
function companyAttrs(p: KitPart, ctx: KitCtx, rules: Pick<GutterRules, "woodScrew" | "anchor" | "kitLengthIn">): Record<string, string> {
  if (p.part === "screw" && p.attrs?.screw === WOOD_SCREW)
    return { ...p.attrs, screw: rules.woodScrew.screw, ...(rules.woodScrew.washer ? { washer: "washer" } : {}) };
  if (p.part === "anchor" && p.attrs?.anchor === "masonry") return { ...p.attrs, anchor: rules.anchor };
  const len = ctx.gutter ? rules.kitLengthIn[p.part]?.[ctx.gutter.size] : undefined;
  return len ? { ...(p.attrs ?? {}), lengthIn: len } : { ...(p.attrs ?? {}) };
}

function kitPart(p: KitPart, ctx: KitCtx, rules: Pick<GutterRules, "woodScrew" | "anchor" | "kitLengthIn" | "fastenerMetal">) {
  const fm = METAL_FASTENERS.has(p.part) ? fastenerMetalOf(ctx.gutter?.material ?? ctx.ds?.material, rules) : undefined;
  const attrs: Record<string, string> = {
    ...(fm ? { metal: fm } : {}),
    ...companyAttrs(p, ctx, rules),
    ...(p.byKit && ctx.kitId ? { [p.part]: ctx.kitId } : {}),
    ...(p.bySize && ctx.gutter ? { profile: ctx.gutter.profile, size: ctx.gutter.size, metal: metalOf(ctx.gutter.material) } : {}),
    ...(p.byDs && ctx.ds ? { shape: ctx.ds.shape, size: ctx.ds.size, metal: metalOf(ctx.ds.material) } : {}),
  };
  // #5470: a piece made on site is another item of the price list than the bought one — a name, a price and a cost of its own
  const part = p.made ? `${p.part}_made` : p.part;
  const key = [part, ...Object.keys(attrs).sort().map((k) => seg(attrs[k]!))].join(".");
  return { key, attrs: { part, ...attrs } };
}

/** a rate, not a count: the same on every addition (a «per…», a spacing, a length of a piece) — never summed */
const RATE = /^(per|per[A-Z]\w*|spacingIn|stickIn|stepFt|everyIn|pieceIn|reserveFt|sectionIn|atEnds|outIn|inIn)$/;
/** the same rule on the same line: counts add up; rates and words must be equal, else it is another group of the rule */
function mergeWhy(into: PartWhy | undefined, w: PartWhy | undefined): PartWhy | undefined {
  if (!w) return into;
  const copy = (x: PartWhy): PartWhy => ({ ...x, params: { ...x.params } });
  if (!into) return copy(w);
  const fits = (x: PartWhy) =>
    x.rule === w.rule && x.setting === w.setting &&
    Object.entries(w.params).every(([k, v]) => !(k in x.params) || ((typeof v === "number" && typeof x.params[k] === "number" && !RATE.test(k)) || x.params[k] === v));
  const t = [into, ...(into.also ?? [])].find(fits);
  if (!t) {
    (into.also ??= []).push(copy(w));
    return into;
  }
  for (const [k, v] of Object.entries(w.params)) {
    const c = t.params[k];
    t.params[k] = typeof v === "number" && typeof c === "number" && !RATE.test(k) ? c + v : (c ?? v);
  }
  return into;
}

/** the totals of a rule added once at the end (tubes, pounds) and its setting */
const withParams = (w: PartWhy | undefined, more: Record<string, number>, setting?: string): PartWhy | undefined =>
  w ? { ...w, params: { ...w.params, ...more }, ...(setting ? { setting } : {}) } : undefined;

class Acc {
  private m = new Map<string, PartQty & { _q: Dec }>();
  add(p: Omit<PartQty, "qty" | "why">, q: DecLike, why?: PartWhy) {
    const cur = this.m.get(p.key);
    if (cur) {
      cur._q = cur._q.add(dec(q));
      const w = mergeWhy(cur.why, why);
      if (w) cur.why = w;
    } else this.m.set(p.key, { ...p, qty: "", _q: dec(q), ...(why ? { why: mergeWhy(undefined, why)! } : {}) });
  }
  list(): PartQty[] {
    const order = (s: GutterSection) => GUTTER_SECTIONS.indexOf(s);
    return [...this.m.values()]
      .filter((p) => !p._q.isZero())
      .map(({ _q, ...p }) => ({ ...p, qty: _q.toString() }))
      .sort((a, b) => order(a.section) - order(b.section) || a.key.localeCompare(b.key));
  }
}

/** the length a person typed, whole inches; none, an empty (`null`) or a 0 field — not typed: the downspout is counted by its storeys (#5149) */
export function typedHeightIn(ds: { heightIn?: number | null }): number | undefined {
  const w = typeof ds.heightIn === "number" && Number.isFinite(ds.heightIn) ? Math.round(ds.heightIn) : 0;
  return w > 0 ? w : undefined;
}

/** Downspout length (inches) by the rules: what the wall fasteners and an old one's tear-off are counted by. */
export function downspoutLengthIn(ds: MeasuredDownspout, story: number, rules: GutterRules): number {
  // before 10 ft a storey an empty or 0 length counted as 0 — an estimate of then stays as it was
  const typed = rules.dsPerStory ? typedHeightIn(ds) : ds.heightIn;
  if (typed !== undefined) return typed + rules.dsExtensionIn;
  const st = dsStoryOf(ds, story);
  const stories = rules.dsPerStory ? dsStoriesDown(ds, st) : ds.bottom.kind === "lower_roof" ? Math.max(st - 1, 0) : st;
  return stories * rules.storyHeightIn + rules.dsExtensionIn;
}

/** the piece a downspout is counted in — 10 ft (the founder 23.12) */
export const DS_PIECE_IN = 120;
/** what is cut for a downspout, inches: the length the person typed, else exactly 10 ft a storey — never the company's storey height, its extra
 *  pipe or the bends */
export function downspoutNeedIn(ds: MeasuredDownspout, runStory: number): number {
  return typedHeightIn(ds) ?? dsStoriesDown(ds, dsStoryOf(ds, runStory)) * DS_PIECE_IN;
}
/**
 * The downspout of the ESTIMATE, inches — the one number of the estimate, the drawing's review, the crew's sheet, the canvas and the window
 * (#5149, the founder 23.12: «В смете считай 10 фит даунспота на этаж. Обычно он обрезается, но остаток редко используется»): 10 ft for every
 * storey it goes down; a length the person typed (`heightIn`) — whole 10 ft pieces up (14 → 20).
 */
export function downspoutOrderIn(ds: MeasuredDownspout, runStory: number): number {
  return Math.ceil(downspoutNeedIn(ds, runStory) / DS_PIECE_IN) * DS_PIECE_IN;
}

/** how many storeys a downspout from storey `story` goes down: to the ground — all of them, onto a lower roof — one less; from the 1st storey
 *  there is no roof below — to the ground (said by the advice `lower_roof_from_first_story`) */
export function dsStoriesDown(ds: Pick<MeasuredDownspout, "bottom">, story: number): number {
  return ds.bottom.kind === "lower_roof" ? Math.max(story - 1, 1) : story;
}

/** a downspout's storey: its own (G2) when it is a whole number 1…4, else its gutter's */
export function dsStoryOf(ds: Pick<MeasuredDownspout, "story">, runStory: number): number {
  return typeof ds.story === "number" && Number.isInteger(ds.story) && ds.story >= 1 && ds.story <= 4 ? ds.story : runStory;
}

/**
 * Sticks to buy for downspouts of one kind (#5149, the founder 23.12): each pipe — the whole sticks its length needs (`needIn`, 14 ft of 15 ft
 * sticks — 1); what is cut off never goes into another pipe. An extension takes an offcut it fits in — of any pipe of the kind, or only of its
 * own (`shareOffcuts` off) — else a cut of a new stick (#4190, as before).
 */
export function dsKindSticks(pipes: readonly { needIn: number; extIn: number }[], loose: readonly number[], stickIn: number, shareOffcuts = true): number {
  if (!okPos(stickIn)) throw new Error("stick length must be whole inches > 0");
  const of = (p: { needIn: number }) => Math.ceil(p.needIn / stickIn);
  const off = (p: { needIn: number }) => of(p) * stickIn - p.needIn;
  const sticks = pipes.reduce((n, p) => n + of(p), 0);
  if (!shareOffcuts) return sticks + pipes.reduce((n, p) => n + (p.extIn > off(p) ? Math.ceil(p.extIn / stickIn) : 0), 0) + downspoutSticks([...loose], stickIn, false);
  return sticks + downspoutSticks([...pipes.map((p) => p.extIn), ...loose], stickIn, true, pipes.map(off).filter((x) => x > 0));
}

/**
 * Sticks to buy for cuts of one kind: every cut takes its full sticks, the remainders share sticks first fit decreasing (an offcut serves only a
 * shorter cut; cuts are never joined from offcuts). `offcuts` — what is there already.
 */
export function downspoutSticks(lengthsIn: number[], stickIn: number, shareOffcuts = true, offcuts: readonly number[] = []): number {
  if (!okPos(stickIn)) throw new Error("stick length must be whole inches > 0");
  lengthsIn = lengthsIn.map((l) => Math.max(0, Math.round(l)));
  if (!shareOffcuts) return lengthsIn.reduce((n, l) => n + Math.ceil(l / stickIn), 0);
  let sticks = 0;
  const rest: number[] = [];
  for (const l of lengthsIn) {
    sticks += Math.floor(l / stickIn);
    const r = l % stickIn;
    if (r > 0) rest.push(r);
  }
  const free: number[] = [...offcuts].sort((a, b) => a - b);
  for (const r of rest.sort((a, b) => b - a)) {
    const i = free.findIndex((f) => f >= r);
    if (i >= 0) free[i] = free[i]! - r;
    else { sticks += 1; free.push(stickIn - r); }
  }
  return sticks;
}

/** Purchase units: ceil(qty ÷ pack size), pack size = units of the line in one purchase unit (core C3, spec П16.6). */
export function purchaseQty(qty: DecLike, packSize: DecLike): Dec {
  const p = dec(packSize);
  if (!p.gt(0)) throw new Error("pack size must be > 0");
  const q = dec(qty);
  if (q.isNegative()) throw new Error("quantity must be ≥ 0");
  return q.div(p).ceil();
}

/**
 * The version of the gutter parts rule (#1165): raise it when `computeGutterParts` changes WHAT it counts for the same drawing
 * (a part, its quantity, an elbow rule — as #871 did). Not for a change in the core's money (a line, a discount): that is
 * `ENGINE_VERSION`, and it must not mark every estimate as «расчёт изменился». Estimates remember it in their lines. A whole number (the app compares it so: `before4164` in the module's estimate.ts).
 */
/**
 * #4197 PR-2b, #4228: the gutter an outlet's splash guard goes on — the ONE rule for the estimate and the crew's sheet (what the client pays
 * for is what the crew puts on): an outlet only, put up, with the switch (`splashGuardOn`), on a gutter put up that has a size. Else none.
 */
export function outletSplashRun<R extends Pick<MeasuredRun, "id" | "size" | "install">>(ds: Pick<MeasuredDownspout, "outletOnly" | "install" | "splashGuardOn">, runs: ReadonlyMap<string, R>): R | undefined {
  if (!ds.outletOnly || ds.install === false || !ds.splashGuardOn) return undefined;
  const r = runs.get(ds.splashGuardOn);
  return r && r.install !== false && r.size ? r : undefined;
}

export const GUTTER_PARTS_VERSION = "20"; // 20: #5712 (the founder 02.01) — the app buys 6 ft of the coil on top by default, not 3; // 19: #5457 (the founder 26.12) — the removal of the old system is of no storey: one service, one key, its price is set in the estimate; // 18: #5457 (the founder 26.12) — the old system comes off as one service a job (ea, 1) by the highest storey, not three works by the foot; the feet of an estimate's line and of the supplier's order are whole, up (`wholeFt`); // 17: #5445, #5457 (the founder 25–26.12) — into a drain 2 elbows, a 1″ offset and the adapter, no feet of the drain; a round one 3 × 75°, no offset; an extension bought as pipe only; the strap made of the coil, 1 screw and 1 anchor; a corner 2 points of sealant, a section 1; paint for every colour; «Gutter fabrication on site»; no outlet cut, no tile labor by the hanger. 16: #5149 (the founder 23.12) — a downspout is exactly 10 ft a storey, a typed length in whole 10 ft pieces (`downspoutOrderIn`); the bends on site, the storey's height and the extra pipe add no piece, an offcut goes into an extension only, a pipe onto a lower roof from the 1st storey goes to the ground; // 15: #5149 (the founder 16.11, §2.14) — defaults: an end cap and a section joint no fasteners (were 2 and 4), an outlet 2 (was 4), a corner 1 sealant point (was 2; a copper or zinc one — 1 solder point), 20 points a tube (was 8); a downspout bent on site 1 point; #4622 — an old Rain Chain's tear-off; // 14: #4704 (the founder 19.12) — defaults: a corner 5 rivets (was 6 cut, 8 strip and prefab), no waste (was 10 ft), a downspout strap on any wall 2 wall screws + 2 anchors and 2 #8 screws of the downspout's colour; formulas unchanged; // 13: #4191 — a flex extension is one piece (ea, 1), not feet; its length is the crew's only; // 12: #4197 PR-2b — a splash guard on the gutter under an outlet only (`splashGuardOn`, rule `splash_guard_outlet`); a drawing without it counts as before; // 11: #4190 — an extension's length is bought as pipe: the downspout sticks (`dsstick`, the supplier's «Order materials» sheet) include it; the estimate, the joints and the extension's piece are as before; // 10: #4160 — an outlet only (`outletOnly`): the outlet, its kit and screen, «Outlet cut» labor; no pipe or anything of it; // 9: #4164 — a painted downspout's extension is its colour (the drawing's input, `toMeasurement`, sets the bottom's colour; the rule here is unchanged — the parts of the same drawing are); // 8: spec 73 (PR-A) — tear-off by storey, «Только снять» (install: false), the old downspout and guards off, one haul a job, the guards' installation, seven guard kinds; // 7: G2 (v43) — a downspout's own storey sets its length, a plain one bent on site with no bought elbows (none, [], all 0) takes the company's bends, a rect elbow's angle and an offset's style B are parts of their own (key, `orderAttrs`, never the price), the stand's heads (Y funnel, leader heads); // 6: «Расход v2» PR-2 — zinc soldered too, a soldered downspout joint 1 point, ONE «Soldering kit» (solder, flux, gas, abrasive, soda inside) instead of solder and flux, the soldering work, copper / zinc fasteners with their metal, expansion joints by metal (spec 33-gutters-consumption §5а); // 5: «Расход v2» PR-1б — a plain rectangular downspout bent on site (3 bends, +6″ each, «гиб по месту»), a round one 1 × 75° and a 2″ offset, the estimate's downspout rounded up to 10 ft each (spec 33-gutters-consumption §2.1, §2.15 №1–6); 4: a plain rectangular downspout has no elbows by default, a corrugated one 3 × A, #1776; 3: the waste is a fixed 10 ft for every gutter stock by default, #1355; 2: waste 10% by default and a separate allowance for an outside corner (14″), #1355

/**
 * How a downspout's elbows are made (spec 33-gutters-consumption §2.1 п.2, founder 16.11 «гнут по месту только гладкий
 * прямоугольный»): its own `elbowBend`; else bent on site when it is rectangular, explicitly plain and has no elbows of its own;
 * else ready-made — an old drawing without `dsStyle` and elbows set by hand keep their parts (rule 16).
 */
export function bendOf(ds: Pick<MeasuredDownspout, "shape" | "dsStyle" | "elbows" | "elbowBend">): ElbowBend {
  if (ds.elbowBend === "field" || ds.elbowBend === "ready") return ds.elbowBend;
  return ds.shape === "rect" && ds.dsStyle === "plain" && ds.elbows === undefined ? "field" : "ready";
}

/**
 * The elbows a downspout gets when it has none of its own (#1776, founder 16.11; §2.1, §2.15 №2): one bent on site — the
 * company's bends (3) as «A», a style the drawing shows; a corrugated rectangular one — 3 × A ready; a plain rectangular one
 * made ready or without a kind — none; a round one — 3 × 75°; into a drain each has 2 (#5457). The app reads its default from here: one rule, not two copies.
 */
export function defaultElbowsFor(ds: Pick<MeasuredDownspout, "shape" | "dsStyle" | "elbowBend"> & DsTo, rules: ElbowDefaults = DEFAULT_GUTTER_RULES): { style: string; qty: number }[] {
  const of = (list: { style: string; qty: number }[]) => (intoDrain(ds, rules) ? list.map((e) => ({ ...e, qty: Math.min(e.qty, DRAIN_ELBOWS) })) : list);
  if (ds.shape === "round") return of(rules.defaultElbowsRound);
  if (bendOf({ ...ds, elbows: undefined }) === "field") return rules.fieldBends > 0 ? of([{ style: "A", qty: rules.fieldBends }]) : [];
  return ds.dsStyle === "corrugated" ? of(rules.defaultElbows) : rules.defaultElbowsPlain;
}
type ElbowDefaults = Pick<GutterRules, "defaultElbows" | "defaultElbowsPlain" | "defaultElbowsRound" | "fieldBends" | "counts17">;
/** where the downspout ends: a drain has a set of its own */
type DsTo = { bottom?: { kind: DsBottomKind } };
const intoDrain = (ds: DsTo, rules: Pick<GutterRules, "counts17">) => rules.counts17 && ds.bottom?.kind === "drain";
/** #5457 (the founder 26.12: «2 elbow сверху, внизу пластиковый коннектор и 1 offset, например 1 инч… дренаж немножко от стены отходит») */
export const DRAIN_ELBOWS = 2;
export const DRAIN_OFFSET_IN = 1;

/** The offsets a downspout gets when it has none of its own: into a drain — 1 × 1″ (#5457), others none (a round one before version 17 — 1 × 2″). */
export function defaultOffsetsFor(ds: Pick<MeasuredDownspout, "shape"> & DsTo, rules: Pick<GutterRules, "defaultOffsetsRound" | "counts17"> = DEFAULT_GUTTER_RULES): { lengthIn: number; qty: number }[] {
  if (intoDrain(ds, rules)) return [{ lengthIn: DRAIN_OFFSET_IN, qty: 1 }];
  return ds.shape === "round" ? rules.defaultOffsetsRound : [];
}

/**
 * What bending on site does to a downspout (§2.1 п.3, §2.2, Д6, Д7, Р4): each elbow is one bend, each offset two bends and its
 * own length; each bend takes the company's inches for the size. Ready-made elbows — nothing (they are parts).
 */
export function fieldBendOf(ds: Pick<MeasuredDownspout, "shape" | "size" | "dsStyle" | "elbows" | "offsets" | "elbowBend"> & DsTo, rules: ElbowDefaults & Pick<GutterRules, "defaultOffsetsRound" | "bendInBySize" | "bendInDefault"> = DEFAULT_GUTTER_RULES): { bends: number; perBendIn: number; offsetIn: number; addedIn: number } {
  // own keys only: a size like «constructor» never reads the object's prototype (as catalogMatch, security check C3 №5)
  const perBendIn = Object.prototype.hasOwnProperty.call(rules.bendInBySize, ds.size) ? rules.bendInBySize[ds.size]! : rules.bendInDefault;
  if (bendOf(ds) !== "field") return { bends: 0, perBendIn, offsetIn: 0, addedIn: 0 };
  let bends = 0;
  let offsetIn = 0;
  // a count or a length that is not a number is none (an old or broken record never gives NaN inches)
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
  for (const e of fieldElbowsOf(ds, rules)) bends += num(e.qty);
  for (const o of ds.offsets ?? defaultOffsetsFor(ds, rules)) {
    const q = num(o.qty);
    if (q <= 0) continue;
    bends += 2 * q;
    offsetIn += num(o.lengthIn) * q;
  }
  return { bends, perBendIn, offsetIn, addedIn: bends * perBendIn + offsetIn };
}

/**
 * The elbows a downspout bent on site is bent with (G2, leader №24's decision on stage 0): its own when it has any (an older
 * drawing's count of bends), else — none, [] or all 0 — the company's bends: «no bought elbows» on a plain one IS bending on site
 * (founder 23.11 05:25), never «no bends»
 */
export function fieldElbowsOf(ds: Pick<MeasuredDownspout, "shape" | "dsStyle" | "elbows" | "elbowBend"> & DsTo, rules: ElbowDefaults = DEFAULT_GUTTER_RULES): { style: string; qty: number }[] {
  const own = (ds.elbows ?? []).filter((e) => typeof e.qty === "number" && Number.isFinite(e.qty) && e.qty > 0);
  return own.length ? own : defaultElbowsFor(ds, rules);
}

/** an old downspout's tear-off length: rounded up to the step, inches (Д1); a step of 0 or less — as it is */
export function dsRoundedIn(lengthIn: number, stepFt: number): number {
  const step = stepFt * 12;
  return step > 0 ? Math.ceil(lengthIn / step) * step : lengthIn;
}

export function computeGutterParts(input: MeasurementInput, over?: GutterRulesOverride): GutterPartsResult {
  const rules = resolveGutterRules(over);
  const acc = new Acc();
  const advice: GutterAdvice[] = [];

  // lengths are whole inches ≥ 0 and spacings whole inches > 0 (geometry rounds; a typed 0 or −24 must not
  // give Infinity or negative parts): anything else is fixed and reported
  const whole = (id: string, field: string, v: number | undefined): number | undefined => {
    if (v === undefined) return v;
    const w = Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
    if (w !== v) advice.push({ code: "input_fixed", id, field });
    return w;
  };
  const spacingOrNone = (id: string, v: number | undefined): number | undefined => {
    if (v === undefined || okPos(v)) return v;
    advice.push({ code: "input_fixed", id, field: "hangerSpacingIn" });
    return undefined;
  };
  // a storey is a whole number from 1 (a broken one — text, 0, −3 — would give NaN or negative feet of work)
  const storey = (id: string, v: number): number => {
    if (Number.isInteger(v) && v >= 1) return v;
    advice.push({ code: "input_fixed", id, field: "story" });
    return 1;
  };
  input = {
    ...input,
    runs: input.runs.map((r) => ({ ...r, story: storey(r.id, r.story), lengthIn: whole(r.id, "lengthIn", r.lengthIn)!, guardsIn: whole(r.id, "guardsIn", r.guardsIn), hangerSpacingIn: spacingOrNone(r.id, r.hangerSpacingIn) })),
    downspouts: input.downspouts.map((d) => ({ ...d, heightIn: rules.dsPerStory && !d.heightIn ? undefined : whole(d.id, "heightIn", d.heightIn), bottom: { ...d.bottom, lengthIn: whole(d.id, "bottom.lengthIn", d.bottom.lengthIn) } })),
    chains: input.chains?.map((c) => ({ ...c, story: storey(c.id, c.story), lengthIn: whole(c.id, "lengthIn", c.lengthIn) })),
  };
  // «Только снять» (spec 73): what only comes off leaves the measurement here — only its tear-off is counted (below). A corner with
  // a removed run is no corner (the new run ends with a cap there); a downspout of a removed run comes off with it; a wye or a chain
  // of what comes off is gone too
  const allRuns = new Map(input.runs.map((r) => [r.id, r]));
  const goneRuns = input.runs.filter((r) => r.install === false);
  const goneRunIds = new Set(goneRuns.map((r) => r.id));
  const goneCorners = new Set(goneRuns.flatMap((r) => r.ends.flatMap((e) => (e.kind === "corner" ? [e.cornerId] : []))));
  const goneDs = input.downspouts.filter((d) => d.install === false || goneRunIds.has(d.runId));
  const goneDsIds = new Set(goneDs.map((d) => d.id));
  const tornRuns = [...input.runs.filter((r) => r.install !== false && r.tearOff), ...goneRuns];
  const tornDs = [...input.downspouts.filter((d) => !goneDsIds.has(d.id) && d.tearOff), ...goneDs];
  const goneChains = (input.chains ?? []).filter((c) => c.install === false || goneRunIds.has(c.runId));
  // a chain with no gutter is counted nowhere, as before
  const tornChains = [...(input.chains ?? []).filter((c) => !goneChains.includes(c) && c.tearOff), ...goneChains].filter((c) => allRuns.has(c.runId));
  if (goneRuns.length || goneDs.length || goneChains.length)
    input = {
      ...input,
      runs: input.runs.filter((r) => !goneRunIds.has(r.id)).map((r) => (r.ends.some((e) => e.kind === "corner" && goneCorners.has(e.cornerId))
        ? { ...r, ends: r.ends.map((e) => (e.kind === "corner" && goneCorners.has(e.cornerId) ? { kind: "cap" } : e)) as [RunEnd, RunEnd] }
        : r)),
      corners: input.corners.filter((c) => !goneCorners.has(c.id)),
      downspouts: input.downspouts.filter((d) => !goneDsIds.has(d.id)),
      chains: input.chains?.filter((c) => !goneChains.includes(c)),
      wyes: input.wyes?.filter((w) => !w.dsIds.some((id) => goneDsIds.has(id))),
    };
  const runs = new Map(input.runs.map((r) => [r.id, r]));
  const corners = new Map(input.corners.map((c) => [c.id, c]));

  /* joints: rivets by metal and color, sealant or solder points, touch-up colors */
  const sealantPts = new Map<string, number>();
  let solderPts = 0;
  // where the points of each tube colour (and of the solder) come from, for its «why» (§2.13): joints by kind
  const sealantWhy = new Map<string, PartWhy>();
  let solderWhy: PartWhy | undefined;
  const JW: Record<JointKind, [string, string]> = {
    section: ["sections", "perSection"], endcap: ["endcaps", "perEndcap"], outlet: ["outlets", "perOutlet"], ds: ["dsJoints", "perDsJoint"],
    corner_prefab: ["prefabCorners", "perPrefabCorner"], corner_cut: ["cutCorners", "perCutCorner"], corner_strip: ["stripCorners", "perStripCorner"],
  } as Record<JointKind, [string, string]>;
  const paintColors = new Set<string>();
  /** #5445 (the founder: «на каждый цвет — и gutter, и downspout»): every painted colour of the job, not only of the corners cut on site */
  const paintOf = (x: { finish?: string; color?: string }) => { if (rules.counts17 && painted(x) && x.color) paintColors.add(x.color); };
  const soldered = (material: string) => rules.solderedMaterials.includes(material) || rules.solderedMaterials.includes(knownMetal(material) ?? "");
  const seal = (color: string, cnt: string, per: string, n: number, each: number) => {
    const sc = rules.sealantByColor ? color : "-";
    sealantPts.set(sc, (sealantPts.get(sc) ?? 0) + each * n);
    sealantWhy.set(sc, mergeWhy(sealantWhy.get(sc), { rule: "sealant_points", params: { [cnt]: n, [per]: each, points: each * n } })!);
  };
  /** `of` — what the joints are (elbows, straps…), said in the reason of the line; `solderN` — the ones that are soldered (a strap is not) */
  const joint = (kind: JointKind, s: { material: string; finish?: string; color?: string }, n = 1, of: Record<string, number> = {}, solderN = n) => {
    if (n <= 0) return;
    const j = rules.joints[kind];
    const finish = painted(s) ? "painted" : "mill";
    const metal = metalOf(s.material);
    const color = finish === "painted" && s.color ? s.color : "-";
    const [cnt, per] = JW[kind] ?? [`${kind}s`, `per_${kind}`];
    const screwed = kind === "ds" ? rules.dsJoin === "screw" : rules.gutterJoin === "screw";
    const use = rules.joinInEstimate ? "both" : "purchase";
    // #5445 (the founder 25.12: «на каждое соединение будем считать»): since version 17 a downspout has no number of its own
    const perDs = kind === "ds" && !rules.counts17 ? rules.dsScrewsPerDs : 0;
    if (screwed && (j.rivets > 0 || perDs > 0)) {
      const fm = fastenerMetalOf(s.material, rules);
      // #4334: a coloured screw is its own item (the stock's colour, as the rivet's); a downspout by its own count when the company set one
      const tint = rules.joinColored && color !== "-" ? { finish, color } : undefined;
      const per = perDs > 0;
      const qty = per ? perDs : j.rivets * n;
      acc.add({ key: [fm ? `screw.${seg(fm)}.8x05` : "screw.8x05", ...(tint ? [tint.color] : [])].join("."), section: "consumables", unit: "ea", use, kind: "material", attrs: { part: "screw", ...(fm ? { metal: fm } : {}), screw: "8x0.5", ...(tint ?? {}) } }, qty,
        per
          ? { rule: "ds_screws_per_ds", params: { downspouts: 1, screws: qty }, setting: "dsScrewsPerDs" }
          : kind === "ds"
            ? { rule: "ds_joint_screws", params: { joints: n, perJoint: j.rivets, screws: j.rivets * n, ...of }, setting: "dsJoin" }
            : { rule: "joint_screws", params: { [cnt]: n, perJoint: j.rivets, screws: j.rivets * n }, setting: "gutterJoin" });
    } else if (!screwed && j.rivets > 0) {
      acc.add({ key: `rivet.42.${metal}.${finish}.${color}`, section: "consumables", unit: "ea", use, kind: "material", attrs: { part: "rivet", rivet: "42", material: metal, finish, ...(color !== "-" ? { color } : {}) } }, j.rivets * n,
        { rule: "rivets_per_joints", params: { [cnt]: n, [per]: j.rivets, rivets: j.rivets * n, ...of }, setting: "joints" });
    }
    // a soldered metal by its family too («copper_16oz» is copper — as its fasteners and expansion joints; review PR-2 №4)
    if (soldered(s.material)) {
      // a downspout joint of a soldered metal is soldered too (М2) — unless it is screwed (dsJoin)
      const pts = kind === "ds" ? (screwed ? 0 : rules.solderPointsPerDsJoint) : j.solder ?? j.sealant;
      solderPts += pts * solderN;
      if (pts > 0) solderWhy = mergeWhy(solderWhy, { rule: "solder_points", params: { [cnt]: solderN, [per]: pts, points: pts * solderN }, ...(kind === "ds" ? { setting: "solderPointsPerDsJoint" } : {}) });
    } else if (j.sealant > 0) seal(color, cnt, per, n, j.sealant);
    if (j.paint && finish === "painted" && s.color) paintColors.add(s.color);
  };

  /** the reason of a kit's part: its main piece by the kit's own rule, a screw / an anchor by the pieces it fastens, the rest one per piece */
  type KitHost = { main: (n: number) => PartWhy; host: string; wall?: string; /** #4335: its wood screws and anchors go into the estimate */ toEstimate?: boolean };
  const kitWhy = (p: KitPart, n: number, h: KitHost): PartWhy => {
    if (p.use === "both" || p.made || p.part === "hanger") return h.main(n * p.per);
    // only the wood screw is the company's choice (woodScrew); a #8 is not
    if (p.part === "screw") return { rule: "kit_screws", params: { part: h.host, screw: p.attrs?.screw ?? "-", units: n, perUnit: p.per, screws: n * p.per }, ...(p.attrs?.screw === WOOD_SCREW ? { setting: "woodScrew" } : {}) };
    if (p.part === "anchor") return { rule: "kit_anchors", params: { wall: h.wall ?? "-", units: n, perUnit: p.per, anchors: n * p.per }, setting: "anchor" };
    return { rule: "kit_per_hanger", params: { part: p.part, hangers: n, per: p.per } };
  };
  const kitParts = (parts: KitPart[], section: GutterSection, n: DecLike, ctx: KitCtx, strips?: Map<string, { attrs: Record<string, string>; inches: Dec; straps: number; perStrapIn: number }>, dsId?: string, host?: KitHost) => {
    for (const p of parts) {
      // #5445: the strap is a joint of the downspout as an elbow is — on the company's screws or rivets, counted with the others below
      if (ctx.ds && rules.counts17 && p.part === "screw" && p.attrs?.screw === "8x0.5") continue;
      // #4334: a downspout counted by its own screws (dsScrewsPerDs, «~20 на установку») — the strap's #8 screws are among them
      if (ctx.ds && rules.dsJoin === "screw" && rules.dsScrewsPerDs > 0 && p.part === "screw" && p.attrs?.screw === "8x0.5") continue;
      // #4335: a wall kit's wood screw and anchor — the client's lines, apart from a hanger kit's same screw
      const wallUp = !!host?.toEstimate && ((p.part === "screw" && p.attrs?.screw === WOOD_SCREW) || p.part === "anchor");
      const made = kitPart(wallUp ? { ...p, attrs: { ...p.attrs, fastens: "ds" } } : p, ctx, rules);
      // #4704: a painted downspout's strap screws are its colour — the same item as a coloured joint screw (key `screw[.metal].8x05.<colour>`),
      // whatever `joinColored` (the founder: «2 окрашенных винта … к даунспоту»); on that line as a joint's screws are (`joinInEstimate`), so the
      // merged line never depends on which came first (review №2)
      const tint = p.byColor && ctx.ds?.color && painted(ctx.ds) ? { finish: "painted", color: ctx.ds.color } : undefined;
      const { key, attrs } = tint ? { key: `${made.key}.${tint.color}`, attrs: { ...made.attrs, ...tint } } : made;
      const use: PartUse = tint ? (rules.joinInEstimate ? "both" : "purchase") : wallUp ? "both" : p.use ?? "purchase";
      if (p.stripInBySize) {
        const per = ctx.ds ? p.stripInBySize[ctx.ds.size] : undefined;
        if (per === undefined || !strips) {
          if (ctx.ds && dsId) advice.push({ code: "strip_size_unknown", downspoutId: dsId, size: ctx.ds.size });
          continue;
        }
        const cur = strips.get(key);
        const inches = dec(per).mul(p.per).mul(dec(n));
        const straps = dec(n).mul(p.per).toNumber();
        if (cur) { cur.inches = cur.inches.add(inches); cur.straps += straps; }
        else strips.set(key, { attrs, inches, straps, perStrapIn: per });
        continue;
      }
      acc.add({ key, section: CONSUMABLE_PARTS.has(p.part) ? "consumables" : section, unit: "ea", use, kind: "material", attrs, ...(p.made ? { made: true as const } : {}) }, dec(n).mul(p.per), host ? kitWhy(p, dec(n).toNumber(), host) : undefined);
    }
  };

  /* gutter by stock: the client sees the installed length; the supplier gets length + corners + waste */
  // by stock: the drawn length, the corner allowances (how many outside / inside, of how much) and the runs — the line's breakdown (§2.12)
  type Buy = { stock: GutterStock; inches: Dec; drawnIn: number; cornersIn: number; splashIn: number; runs: number; outN: number; inN: number };
  const purchaseIn = new Map<string, Buy>();
  const addPurchase = (s: GutterStock, inches: DecLike, from: "run" | "out" | "in" | "splash") => {
    const k = stockKey(s);
    const cur = purchaseIn.get(k) ?? { stock: s, inches: dec(0), drawnIn: 0, cornersIn: 0, splashIn: 0, runs: 0, outN: 0, inN: 0 };
    purchaseIn.set(k, cur);
    cur.inches = cur.inches.add(dec(inches));
    const n = dec(inches).toNumber();
    if (from === "run") { cur.drawnIn += n; cur.runs += 1; }
    else if (from === "splash") cur.splashIn += n;
    else { cur.cornersIn += n; if (from === "out") cur.outN += 1; else cur.inN += 1; }
  };

  // ends replaced by an end section with an outlet (half round "D")
  // run:end → the downspout that has it; a second downspout on the same end gets an ordinary outlet
  const endOutlets = new Map<string, string>();
  for (const ds of input.downspouts) {
    if (!ds.endOutlet) continue;
    const run = runs.get(ds.runId);
    const i = ds.endOutlet === "start" ? 0 : 1;
    const k = `${ds.runId}:${i}`;
    if (!run) continue;
    if (run.ends[i].kind !== "cap") advice.push({ code: "end_outlet_not_cap", downspoutId: ds.id });
    else if (endOutlets.has(k)) advice.push({ code: "end_outlet_taken", downspoutId: ds.id });
    else endOutlets.set(k, ds.id);
  }

  for (const r of input.runs) {
    const len = dec(r.lengthIn);
    acc.add({ key: `gutter.${stockKey(r)}`, section: "gutter", unit: "ft", use: "estimate", kind: "material", attrs: stockAttrs(r) }, ft(len));
    addPurchase(r, len, "run");
    if (!rules.seamless) {
      const joins = Math.max(Math.ceil(r.lengthIn / rules.sectionLengthIn) - 1, 0);
      if (joins > 0) {
        acc.add({ key: `slipjoint.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "slip_joint" } }, joins, { rule: "slip_joints", params: { sections: joins + 1, sectionIn: rules.sectionLengthIn, joints: joins }, setting: "sectionLengthIn" });
        joint("section", r, joins);
      }
    }

    // end caps: K and fascia come left and right by where the house is; round and box caps fit either end
    r.ends.forEach((e, i) => {
      if (e.kind === "corner" && !corners.has(e.cornerId)) advice.push({ code: "corner_missing", runId: r.id, cornerId: e.cornerId });
      if (e.kind !== "cap" || endOutlets.has(`${r.id}:${i}`)) return;
      if (rules.sidedCapProfiles.includes(r.profile)) {
        // standing outside and facing the house: with the house on the right of the drawing direction,
        // the start of the run is on your right (right cap) and the end on your left; mirrored for the house on the left
        const side = (i === 0) === (r.houseSide === "R") ? "R" : "L";
        acc.add({ key: `endcap.${side}.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "end_cap", side } }, 1, { rule: "endcap_free_end", params: { side, ends: 1 } });
      } else {
        acc.add({ key: `endcap.-.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "end_cap" } }, 1, { rule: "endcap_free_end", params: { side: "-", ends: 1 } });
      }
      joint("endcap", r);
    });

    // hangers: the kit's parts × (a hanger every `spacing` and one at each end: floor(length / spacing) + 1; company can switch to ceil)
    const kit = rules.hangerKits[r.hanger];
    const spacing = [r.hangerSpacingIn, rules.hangerSpacingIn[r.hanger], kit?.spacingIn].find(okPos) ?? 24;
    const hangers = len.gt(0) ? (rules.hangerAtEnds ? len.div(spacing).floor().add(1) : len.div(spacing).ceil()) : dec(0);
    // rounded on every run: the line is the sum of the runs' own counts — `runs` says how many, `hangers` is the line (never recount it)
    const hangerWhy = (h: number): PartWhy => ({ rule: "hangers_spacing", params: { runs: 1, lengthIn: r.lengthIn, spacingIn: spacing, atEnds: rules.hangerAtEnds ? 1 : 0, hangers: h }, setting: "hangerSpacingIn" });
    const hn = hangers.toNumber();
    if (kit) kitParts(kit.parts, "fasteners", hangers, { gutter: r, kitId: r.hanger }, undefined, undefined, { main: hangerWhy, host: "hanger" });
    else {
      advice.push({ code: "hanger_kit_unknown", runId: r.id, hanger: r.hanger });
      acc.add({ key: `hanger.${seg(r.hanger)}.${r.profile}.${r.size}`, section: "fasteners", unit: "ea", use: "both", kind: "material", attrs: { part: "hanger", hanger: r.hanger, profile: r.profile, size: r.size } }, hangers, hangerWhy(hn));
    }
    if (r.wedges) acc.add({ key: `wedge.${r.profile}.${r.size}`, section: "fasteners", unit: "ea", use: "purchase", kind: "material", attrs: { part: "wedge", profile: r.profile, size: r.size } }, hangers, { rule: "kit_per_hanger", params: { part: "wedge", hangers: hn, per: 1 } });

    let coveredIn = 0;
    if (r.guardsIn && r.guardsIn > 0) {
      const g = Math.min(r.guardsIn, r.lengthIn);
      coveredIn = g;
      const type = r.guardType ?? rules.defaultGuard;
      acc.add({ key: `guard.${type}.${r.profile}.${r.size}`, section: "guards", unit: "ft", use: "estimate", kind: "material", attrs: { guard: type, profile: r.profile, size: r.size } }, ft(dec(g)));
      const gk = rules.guardKits[type];
      if (gk && okPos(gk.pieceIn)) {
        const pieces = Math.ceil(g / gk.pieceIn);
        const guardWhy = (n: number): PartWhy => ({ rule: "guard_pieces", params: { runs: 1, coveredIn: g, pieceIn: gk.pieceIn, pieces: n } });
        acc.add({ key: `guardpiece.${type}.${r.profile}.${r.size}`, section: "guards", unit: "ea", use: "purchase", kind: "material", attrs: { part: "guard", guard: type, profile: r.profile, size: r.size, lengthIn: String(gk.pieceIn) } }, pieces, guardWhy(pieces));
        kitParts(gk.parts, "guards", pieces, { gutter: r }, undefined, undefined, { main: guardWhy, host: "guard" });
      } else advice.push({ code: "guard_kit_unknown", runId: r.id, guard: type });
    }

    // labor: install by story; tear-off; the kit's own labor (tile)
    acc.add({ key: `labor.install.story${storyKey(r.story)}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "install", story: storyKey(r.story) } }, ft(len));
    // the guards' installation: the covered feet (З5)
    if (coveredIn > 0) acc.add({ key: "labor.guard_install", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "guard_install" } }, ft(dec(coveredIn)));
    // #5457: a gutter rolled on site from the coil — the client sees the work (sections come made)
    if (rules.fabricationLine && rules.seamless) acc.add({ key: "labor.fabricate", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "fabricate" } }, ft(len));
    paintOf(r);
    if (kit?.laborWork) acc.add({ key: `labor.${kit.laborWork}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: kit.laborWork } }, ft(len));

    // expansion joints on long aluminum runs: advice, and a part if the company adds them
    // by metal (Ж6): aluminum 50 ft, copper 40 ft, zinc 33 ft; steel none
    // aluminum is «alu…» only, as before (an unknown material is not given aluminum's spacing)
    const m = metalOf(r.material);
    const every = m === "aluminum" && !r.material.startsWith("alu") ? undefined : rules.expansionJointInByMetal[m];
    if (every && r.lengthIn > every) {
      const n = Math.ceil(r.lengthIn / every) - 1;
      advice.push({ code: "expansion_joint", runId: r.id, joints: n });
      if (rules.expansionJointPart) acc.add({ key: `expjoint.${stockKey(r)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(r), part: "expansion_joint" } }, n, { rule: "expansion_joint", params: { runs: 1, lengthIn: r.lengthIn, everyIn: every, joints: n }, setting: "expansionJointInByMetal" });
    }
  }

  for (const c of input.corners) {
    if (c.method === "prefab") {
      acc.add({ key: `corner.${c.kind}.${stockKey(c)}`, section: "corners_caps", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(c), part: "miter", corner: c.kind } }, 1);
      joint("corner_prefab", c);
    } else {
      if (c.method === "strip") acc.add({ key: `stripmiter.${stockKey(c)}`, section: "corners_caps", unit: "ea", use: "purchase", kind: "material", attrs: { ...stockAttrs(c), part: "strip_miter" } }, 1);
      acc.add({ key: "labor.corner_cut", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "corner_cut" } }, 1);
      addPurchase(c, c.kind === "out" ? rules.cutCornerOutAllowanceIn : rules.cutCornerAllowanceIn, c.kind === "out" ? "out" : "in"); // an outside corner takes more than an inside one or a bay (#1355)
      joint(c.method === "strip" ? "corner_strip" : "corner_cut", c);
    }
    if (c.splashGuard) {
      acc.add({ key: `splashguard.${c.profile}.${c.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_guard", profile: c.profile, size: c.size } }, 1, { rule: "splash_guard_inside", params: { corners: 1 } });
      // #4305: made of the corner's own stock — its coil buys it
      if (rules.splashCoilIn > 0) addPurchase(c, rules.splashCoilIn, "splash");
    }
  }

  const dsPerRun = new Map<string, number>();
  // the sticks of a kind: each downspout's pipe to order with its extension (#4190), and the extensions of another downspout's colour (`loose`)
  const sticksByKind = new Map<string, { attrs: Record<string, string>; pipes: { needIn: number; pipeIn: number; extIn: number }[]; loose: number[] }>();
  const kindSticks = (key: string, attrs: Record<string, string>) => {
    const k = sticksByKind.get(key) ?? { attrs: { ...attrs, stickIn: String(rules.dsStickIn) }, pipes: [], loose: [] };
    sticksByKind.set(key, k);
    return k;
  };
  const strips = new Map<string, { attrs: Record<string, string>; inches: Dec; straps: number; perStrapIn: number }>();
  for (const ds of input.downspouts) {
    const run = runs.get(ds.runId);
    // #535: the outlet's own shape and size (the pipe's when none is chosen, or a rectangular one asked of a round pipe)
    // (a «D» end outlet is its own part by the pipe — its screen follows it, never the choice: code-review)
    const own = ds.outlet && ds.outlet.size && !ds.endOutlet && !(ds.shape === "round" && ds.outlet.shape !== "round") ? ds.outlet : undefined;
    const oShape = own?.shape ?? ds.shape;
    const oSize = own?.size ?? ds.size;
    if (!run) { advice.push({ code: "downspout_without_run", downspoutId: ds.id }); continue; }
    dsPerRun.set(run.id, (dsPerRun.get(run.id) ?? 0) + 1); // an outlet only drains the gutter too (#4160): no «run_without_downspout»
    const outlet = () => {
      if (ds.endOutlet && endOutlets.get(`${run.id}:${ds.endOutlet === "start" ? 0 : 1}`) === ds.id) {
        acc.add({ key: `endoutlet.${stockKey(run)}.${ds.shape}.${ds.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(run), part: "end_outlet", gutterSize: run.size, shape: ds.shape, size: ds.size } }, 1, { rule: "outlet_per_ds", params: { downspouts: 1 } });
      } else {
        acc.add({ key: `outlet.${stockKey(run)}.${oShape}.${oSize}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...stockAttrs(run), part: "outlet", gutterSize: run.size, shape: oShape, size: oSize } }, 1, { rule: "outlet_per_ds", params: { downspouts: 1 } });
      }
      joint("outlet", run);
    };
    // #4160: an outlet only — the outlet, its kit and screen, the work of cutting it; no pipe, sticks, straps, elbows, offsets,
    // reducers, heads, diverter, bottom, downspout labor, and none of their advice (the tear-off of an old one is counted below)
    if (ds.outletOnly) {
      outlet();
      if (ds.outletScreen) acc.add({ key: `outletscreen.${oShape}.${oSize}`, section: "guards", unit: "ea", use: "both", kind: "material", attrs: { part: "outlet_screen", shape: oShape, size: oSize } }, 1);
      // #5457 (the founder: «клиенту не показываем»): cutting an outlet is part of the gutter's installation
      if (!rules.counts17) acc.add({ key: "labor.outlet_cut", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "outlet_cut" } }, 1);
      // #4197 PR-2b: a splash guard on the gutter below, where the outlet's water falls (the same part as an inside corner's)
      const below = outletSplashRun(ds, runs); // gone ones are not in `runs`
      if (below) {
        acc.add({ key: `splashguard.${below.profile}.${below.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_guard", profile: below.profile, size: below.size } }, 1, { rule: "splash_guard_outlet", params: { outlets: 1 } });
        // #4305: made of the lower gutter's stock
        if (rules.splashCoilIn > 0) addPurchase(below, rules.splashCoilIn, "splash");
      }
      continue;
    }
    if (ds.bottom.kind === "lower_roof" && dsStoryOf(ds, run.story) <= 1 && typedHeightIn(ds) === undefined) advice.push({ code: "lower_roof_from_first_story", downspoutId: ds.id });
    // the wall's length (fasteners) and the downspout's: bending on site eats downspout (§2.2); what is billed — 10 ft a storey
    const lenIn = downspoutLengthIn(ds, run.story, rules);
    const fb = fieldBendOf(ds, rules);
    const pipeIn = lenIn + fb.addedIn;
    const needIn = downspoutNeedIn(ds, run.story);
    const orderIn = rules.dsPerStory ? downspoutOrderIn(ds, run.story) : dsRoundedIn(pipeIn, rules.dsRoundUpFt);
    paintOf(ds);
    const sz = [ds.shape, ds.size, ...(ds.dsStyle ? [ds.dsStyle] : [])].join(".");
    const color = ds.color ?? "-";
    const dsAttrs = { shape: ds.shape, size: ds.size, ...(ds.dsStyle ? { dsStyle: ds.dsStyle } : {}), material: ds.material, ...(ds.gauge ? { gauge: ds.gauge } : {}), ...(ds.finish ? { finish: ds.finish } : {}), ...(ds.color ? { color: ds.color } : {}) };
    const dsKey = [sz, ds.material, ...(ds.gauge ? [seg(ds.gauge)] : []), color].join(".");
    acc.add({ key: `ds.${dsKey}`, section: "downspouts", unit: "ft", use: "estimate", kind: "material", attrs: dsAttrs }, ft(dec(orderIn)),
      // every downspout of the line says it (one that needed no rounding too): the reason's feet are always the line's (§2.13)
      rules.dsPerStory ? { rule: "ds_per_story", params: { downspouts: 1, lengthIn: pipeIn, stepFt: DS_PIECE_IN / 12, ft: orderIn / 12 } }
        : rules.dsRoundUpFt > 1 ? { rule: "ds_round_up", params: { downspouts: 1, lengthIn: pipeIn, stepFt: rules.dsRoundUpFt, ft: orderIn / 12 }, setting: "dsRoundUpFt" } : undefined);
    // #4190: an extension is the bottom elbow and a cut of the same pipe — its length is bought as pipe (the sticks only: the estimate,
    // the joints, the fasteners and the extension's own piece are as before). Of this downspout's colour — one piece with its pipe (bent on
    // site it goes on; «own offcuts» cuts it from its own); of another colour (set by hand) — a piece of the sticks of that colour
    const ext = ds.bottom.kind === "extension" && (ds.bottom.lengthIn ?? 0) > 0 ? ds.bottom.lengthIn! : 0;
    const extColor = ds.bottom.color;
    const extOwn = ext > 0 && (!extColor || extColor === ds.color);
    kindSticks(dsKey, dsAttrs).pipes.push({ needIn, pipeIn, extIn: extOwn ? ext : 0 });
    if (ext > 0 && !extOwn) kindSticks([sz, ds.material, ...(ds.gauge ? [seg(ds.gauge)] : []), extColor].join("."), { ...dsAttrs, color: extColor! }).loose.push(ext);
    if (fb.bends > 0 && rules.bentDsSealant > 0 && !soldered(ds.material)) seal(painted(ds) && ds.color ? ds.color : "-", "bentDownspouts", "perBentDownspout", 1, rules.bentDsSealant);
    if (fb.bends > 0)
      acc.add({ key: "labor.bend", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "bend" } }, fb.bends,
        { rule: "bend_in_place", params: { downspouts: 1, bends: fb.bends, perBendIn: fb.perBendIn, addedIn: fb.addedIn }, setting: "bendInBySize" });

    // wall fasteners: the kit for this shape and wall, 2 per 10 ft
    const wall = ds.wall ?? rules.defaultWall;
    const wallKitId = rules.wallKitByWall[ds.shape]?.[wall] ?? wall;
    const wk = rules.wallKits[wallKitId];
    const fasteners = Math.max(1, Math.ceil(lenIn / rules.dsFastenerSpacingIn));
    if (wk) kitParts(wk.parts, "fasteners", fasteners, { ds }, strips, ds.id, { main: (n) => ({ rule: "ds_straps_per_ds", params: { downspouts: 1, lengthIn: lenIn, everyIn: rules.dsFastenerSpacingIn, straps: n }, setting: "dsFastenerSpacingIn" }), host: wk.parts.find((x) => x.use === "both" || x.made)?.part ?? (wk.parts.some((x) => x.stripInBySize) ? "flat_coil" : "ds_strap"), wall, toEstimate: rules.wallFastenersInEstimate });
    else advice.push({ code: "wall_kit_unknown", downspoutId: ds.id, wall });

    outlet(); // the outlet and its joint kit (#4160: one helper with the outlet only)

    // downspout joints: every stick, elbow, offset, reducer and the bottom piece joins the one above; a bend on site is no piece
    // and no part (§2.1 п.3, п.5)
    let pieces = Math.ceil((rules.dsPerStory ? needIn : pipeIn) / rules.dsStickIn);
    let solderN = pieces; // the soldering is counted as it was: by the pieces
    // #5445 (the founder 25.12): the joints are the outlet (its own, above), each elbow, offset and bottom piece, where two sticks meet and each strap
    const of: Record<string, number> = {};
    if (rules.counts17) {
      pieces = Math.max(pieces - 1, 0);
      if (pieces > 0) of.sticks = pieces;
      const strap = wk?.parts.some((p) => p.part === "screw" && p.attrs?.screw === "8x0.5") ? fasteners : 0;
      if (strap > 0) { of.straps = strap; pieces += strap; }
    }
    const count = (what: string, n: number) => { pieces += n; solderN += n; if (rules.counts17) of[what] = (of[what] ?? 0) + n; };
    const ready = bendOf(ds) === "ready";
    for (const e of (ready ? ds.elbows ?? defaultElbowsFor(ds, rules) : []) as NonNullable<MeasuredDownspout["elbows"]>) {
      if (e.qty <= 0) continue;
      count("elbows", e.qty);
      // a rect A/B elbow at another angle than 75° is a part of its own — in the key and the order, never in the price (G2)
      const angle = ds.shape === "rect" ? elbowAngle(e.angle) : undefined;
      acc.add({ key: angle ? `elbow.${e.style}.a${angle}.${dsKey}` : `elbow.${e.style}.${dsKey}`, section: "downspouts", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "elbow", style: e.style }, ...(angle ? { orderAttrs: { angle } } : {}) }, e.qty);
    }
    for (const o of (ready ? ds.offsets ?? defaultOffsetsFor(ds, rules) : []) as NonNullable<MeasuredDownspout["offsets"]>) {
      if (o.qty <= 0) continue;
      count("offsets", o.qty);
      const std = rules.stdOffsetsIn.includes(o.lengthIn);
      // style B (rect only) — a part of its own, in the order, not the price (G2); A or none — the key as before
      const b = ds.shape === "rect" && o.style === "B";
      acc.add({ key: b ? `offset.B.${o.lengthIn}.${dsKey}` : `offset.${o.lengthIn}.${dsKey}`, section: "downspouts", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "offset", lengthIn: String(o.lengthIn), ...(std ? {} : { custom: "1" }) }, ...(b ? { orderAttrs: { offsetStyle: "B" } } : {}) }, o.qty);
    }
    for (const rd of ds.reducers ?? []) {
      if (rd.qty <= 0) continue;
      count("reducers", rd.qty);
      acc.add({ key: `reducer.${rd.to}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "reducer", to: rd.to } }, rd.qty);
    }
    const head = ds.head ?? (ds.funnel ? "funnel" : undefined);
    if (head === "funnel") acc.add({ key: `funnel.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "funnel" } }, 1);
    // #5445: an older drawing's leader head has no style — the same part and price as the styled ones
    if (head === "conductor" && rules.counts17) acc.add({ key: `leaderhead.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "leader_head" } }, 1);
    else if (head === "conductor") acc.add({ key: `conductorhead.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "conductor_head" } }, 1);
    // a Y funnel sits on a corrugated rectangular one only (the stand): on another it is no part, and it is said
    if (head === "y_funnel") {
      if (ds.shape === "rect" && ds.dsStyle === "corrugated") acc.add({ key: `yfunnel.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "y_funnel" } }, 1);
      else advice.push({ code: "input_fixed", id: ds.id, field: "head" });
    }
    if ((LEADER_HEADS as readonly string[]).includes(head ?? "")) acc.add({ key: `leaderhead.${head}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "leader_head", head: head! } }, 1);
    if (ds.diverter) acc.add({ key: `diverter.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "diverter" } }, 1);
    if (ds.eaveBox) acc.add({ key: `eavebox.${ds.eaveBox}.${dsKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { ...dsAttrs, part: "eave_box", eaveBox: ds.eaveBox } }, 1);
    if (ds.outletScreen) acc.add({ key: `outletscreen.${oShape}.${oSize}`, section: "guards", unit: "ea", use: "both", kind: "material", attrs: { part: "outlet_screen", shape: oShape, size: oSize } }, 1);

    const b = ds.bottom;
    const bc = b.color ? `.${b.color}` : "";
    const bAttrs = { shape: ds.shape, size: ds.size, ...(b.color ? { color: b.color } : {}) };
    // #4191 (founder 12.12: «Гибкий удлинитель штуками»): a flex extension is one piece in the estimate and the order, as an extension;
    // its length is the crew's only (the drawing keeps it, the crew's PDF says it — #4218)
    // #5457: an extension is a cut of its downspout's own pipe — the client pays for the piece, the supplier's order has its length in the sticks; one
    // with no length is in no stick, so it stays a piece of the order. Its kind is the downspout's: in the order, never in the price
    if (b.kind === "extension" && rules.counts17) {
      const kind = ds.dsStyle ? `.${ds.dsStyle}` : "";
      acc.add({ key: `bottom.extension.${ds.shape}.${ds.size}${kind}${bc}${ext > 0 ? "" : ".nolen"}`, section: "ds_bottom", unit: "ea", use: ext > 0 ? "estimate" : "both", kind: "material", attrs: { part: b.kind, ...bAttrs }, ...(ext > 0 ? { made: true as const } : {}), ...(ds.dsStyle ? { orderAttrs: { dsStyle: ds.dsStyle } } : {}) }, 1);
      count("bottoms", 1);
    } else if (b.kind === "extension" || b.kind === "splash_block" || b.kind === "flex") {
      acc.add({ key: `bottom.${b.kind}.${ds.shape}.${ds.size}${bc}`, section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: b.kind, ...bAttrs } }, 1);
      if (b.kind !== "splash_block") count("bottoms", 1);
    } else if (b.kind === "drain") {
      // #5457: no pipe of the drain by the foot — it is the yard's, what we put on is the adapter
      if (!rules.counts17) acc.add({ key: `bottom.${b.kind}.${ds.shape}.${ds.size}${bc}`, section: "ds_bottom", unit: "ft", use: "both", kind: "material", attrs: { part: b.kind, ...bAttrs } }, ft(dec(b.lengthIn ?? 0)));
      count("bottoms", 1);
      acc.add({ key: `bottom.drain_adapter.${ds.shape}.${ds.size}${b.pipe ? `.${b.pipe}` : ""}`, section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: "drain_adapter", shape: ds.shape, size: ds.size, ...(b.pipe ? { pipe: b.pipe } : {}) } }, 1, { rule: "adapter_per_bottom", params: { part: "drain_adapter", bottoms: 1 } });
    } else if (b.kind === "lower_roof") {
      acc.add({ key: "bottom.splash_pan", section: "ds_bottom", unit: "ea", use: "both", kind: "material", attrs: { part: "splash_pan" } }, 1);
    }
    joint("ds", ds, pieces, of, solderN);
    acc.add({ key: `labor.downspout.story${storyKey(run.story)}`, section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "downspout", story: storyKey(run.story) } }, 1);
  }

  // tear-off (С1–С4, spec 73): the old gutter and downspout by storey, the old guards, one haul a job. Since version 18 (#5457) — one service a job
  // whatever comes off; since version 19 — of no storey (`offAt` — the storeys it came off at, for a document of version 18)
  const offAt: number[] = [];
  for (const r of tornRuns) {
    if (rules.oneRemoval) { offAt.push(r.story); continue; }
    const st = storyKey(r.story);
    acc.add({ key: `labor.tearoff.story${st}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff", story: st } }, ft(dec(r.lengthIn)));
    if (r.tearOffGuard) acc.add({ key: "labor.guard_remove", section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "guard_remove" } }, ft(dec(r.lengthIn)));
  }
  /** a downspout or a chain comes off: feet by its storey, rounded as the new one is (Д1: one rule in one estimate), and says so (§2.3) */
  const tearDs = (lenIn: number, storey: number) => {
    if (rules.oneRemoval) { offAt.push(storey); return; }
    const billIn = dsRoundedIn(lenIn, rules.dsRoundUpFt);
    const st = storyKey(storey);
    acc.add({ key: `labor.tearoff_ds.story${st}`, section: "labor", unit: "ft", use: "estimate", kind: "labor", attrs: { work: "tearoff_ds", story: st } }, ft(dec(billIn)),
      rules.dsRoundUpFt > 1 ? { rule: "ds_round_up", params: { downspouts: 1, lengthIn: lenIn, stepFt: rules.dsRoundUpFt, ft: billIn / 12 }, setting: "dsRoundUpFt" } : undefined);
  };
  for (const d of tornDs) {
    const run = allRuns.get(d.runId);
    // a new downspout without its run is said once, by the loop above
    if (!run) { if (goneDsIds.has(d.id)) advice.push({ code: "downspout_without_run", downspoutId: d.id }); continue; }
    tearDs(downspoutLengthIn(d, run.story, rules), dsStoryOf(d, run.story)); // its own length, no bends on site
  }
  // #4622: an old Rain Chain comes off by the same work
  for (const c of tornChains) tearDs(c.lengthIn ?? c.story * rules.storyHeightIn, c.story);
  if (offAt.length) {
    const st = rules.removalByStory ? storyKey(Math.max(...offAt)) : undefined;
    acc.add({ key: `labor.system_removal${st ? `.story${st}` : ""}`, section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "system_removal", ...(st ? { story: st } : {}) } }, 1);
  }
  if ((tornRuns.length || tornDs.length || tornChains.length) && rules.haulLine && input.haul !== false)
    acc.add({ key: "labor.haul", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "haul" } }, 1);

  for (const { attrs, pipes, loose } of sticksByKind.values()) {
    const key = `dsstick.${[attrs.shape, attrs.size, ...(attrs.dsStyle ? [attrs.dsStyle] : []), attrs.material, ...(attrs.gauge ? [seg(attrs.gauge)] : []), attrs.color ?? "-"].join(".")}`;
    const sticks = rules.dsPerStory
      ? dsKindSticks(pipes, loose, rules.dsStickIn, rules.dsShareOffcuts)
      : downspoutSticks([...pipes.map((p) => p.pipeIn + p.extIn), ...loose], rules.dsStickIn, rules.dsShareOffcuts);
    const extIn = [...pipes.map((p) => p.extIn), ...loose].reduce((a, b) => a + b, 0);
    acc.add({ key, section: "downspouts", unit: "ea", use: "purchase", kind: "material", attrs }, sticks, { rule: "ds_sticks", params: { downspouts: pipes.length, lengthIn: pipes.reduce((a, p) => a + (rules.dsPerStory ? p.needIn : p.pipeIn), 0) + extIn, stickIn: rules.dsStickIn, shared: rules.dsShareOffcuts ? 1 : 0, sticks, ...(extIn > 0 ? { extensionIn: extIn } : {}) }, setting: "dsStickIn" });
  }
  for (const [key, { attrs, inches, straps, perStrapIn }] of strips) {
    const f = rules.wholeFeet ? wholeFt(ft(inches)) : ft(inches).ceil();
    acc.add({ key, section: "fasteners", unit: "ft", use: "purchase", kind: "material", attrs }, f, { rule: "flat_coil_straps", params: { straps, perStrapIn, ft: f.toNumber() } });
  }

  const dsById = new Map(input.downspouts.map((d) => [d.id, d]));
  for (const w of input.wyes ?? []) {
    const [a, b] = w.dsIds.map((id) => dsById.get(id));
    if (!a || !b) { advice.push({ code: "wye_downspout_missing", wyeId: w.id }); continue; }
    if (a === b) { advice.push({ code: "wye_same_downspout", wyeId: w.id }); continue; }
    if (a.outletOnly || b.outletOnly) { advice.push({ code: "wye_downspout_missing", wyeId: w.id }); continue; } // #4160: no pipe to join
    if (a.shape !== b.shape || a.size !== b.size) advice.push({ code: "wye_sizes_differ", wyeId: w.id });
    const wKey = [b.shape, b.size, ...(b.dsStyle ? [b.dsStyle] : []), b.material, ...(b.gauge ? [seg(b.gauge)] : []), b.color ?? "-"].join(".");
    acc.add({ key: `wye.${wKey}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "wye", shape: b.shape, size: b.size, material: b.material, ...(b.color ? { color: b.color } : {}) } }, 1);
  }

  for (const ch of input.chains ?? []) {
    const run = runs.get(ch.runId);
    if (!run) continue;
    dsPerRun.set(run.id, (dsPerRun.get(run.id) ?? 0) + 1);
    const len = dec(ch.lengthIn ?? ch.story * rules.storyHeightIn);
    acc.add({ key: "rainchain", section: "downspouts", unit: "ft", use: "both", kind: "material", attrs: { part: "rain_chain" } }, ft(len));
    acc.add({ key: `rainchain_adapter.${run.profile}.${run.size}`, section: "adapters", unit: "ea", use: "both", kind: "material", attrs: { part: "rain_chain_adapter", profile: run.profile, size: run.size } }, 1, { rule: "adapter_per_bottom", params: { part: "rain_chain_adapter", bottoms: 1 } });
  }

  for (const r of input.runs) {
    const n = dsPerRun.get(r.id) ?? 0;
    if (n === 0 && !r.ends.some((e) => e.kind !== "cap")) advice.push({ code: "run_without_downspout", runId: r.id });
  }
  // #5149: the one rule of the number — a downspout for every started `maxRunPerDownspoutIn` of a JOINED line (the runs that share a corner; a
  // corner is of one storey), as the drawing counts it (`checks.ts` `dsNeed`); not of each run on its own. A run ending in a straight join
  // does not say whose end it meets — such a line's length is not known here, so nothing is said of it (the drawing's own check says)
  const lineOf = new Map(input.runs.map((r) => [r.id, r.id]));
  const headOf = (id: string): string => { let x = id; while (lineOf.get(x) !== x) x = lineOf.get(x)!; return x; };
  const cornerRun = new Map<string, string>();
  for (const r of input.runs) for (const e of r.ends) if (e.kind === "corner") {
    const o = cornerRun.get(e.cornerId);
    if (o === undefined) cornerRun.set(e.cornerId, r.id); else lineOf.set(headOf(r.id), headOf(o));
  }
  const lines = new Map<string, MeasuredRun[]>();
  for (const r of input.runs) lines.set(headOf(r.id), [...(lines.get(headOf(r.id)) ?? []), r]);
  for (const line of lines.values()) {
    if (line.some((r) => r.ends.some((e) => e.kind === "join"))) continue;
    const lengthIn = line.reduce((s, r) => s + r.lengthIn, 0);
    const have = line.reduce((s, r) => s + (dsPerRun.get(r.id) ?? 0), 0);
    if (have > 0 && have < Math.ceil(lengthIn / rules.maxRunPerDownspoutIn)) advice.push({ code: "run_long_for_downspouts", runId: line[0]!.id, lengthIn, downspouts: have });
  }

  // purchase: gutter stock with corner allowance and waste, whole feet (seamless coil) or sections.
  // Waste (#1355, founder 14.11: «на каждый вид желоба берём 10 фит запас»): a FIXED length for every stock (profile, size, material, gauge, colour — each coil or
  // section line); 0 — none.
  for (const b of purchaseIn.values()) {
    const { stock, inches: base } = b;
    const wasteIn = dec(rules.wasteFt).mul(12);
    const inches = base.add(wasteIn);
    const attrs = stockAttrs(stock);
    // the line's inches by where they come from (§2.12: drawn + corners + reserve = the line before rounding up), and why — the reserve,
    // and the corner allowances when there are any
    const breakdown: CoilBreakdown = { drawnIn: b.drawnIn, cornersIn: b.cornersIn, wasteIn: wasteIn.toNumber(), ...(b.splashIn > 0 ? { splashIn: b.splashIn } : {}) };
    const corners: PartWhy[] = b.outN + b.inN > 0 ? [{ rule: "corner_allowance", params: { outCount: b.outN, outIn: rules.cutCornerOutAllowanceIn, inCount: b.inN, inIn: rules.cutCornerAllowanceIn } }] : [];
    const why: PartWhy = { rule: "coil_reserve", params: { runs: b.runs, reserveFt: Number(rules.wasteFt) }, setting: "wasteFt", ...(corners.length ? { also: corners } : {}) };
    if (rules.seamless) {
      // #4479 (#4411): no blank width on the coil line — «Поставщик знает, для какого гаттерса какой нужен койл»
      acc.add({ key: `coil.${stockKey(stock)}`, section: "gutter", unit: "ft", use: "purchase", kind: "material", attrs: { ...attrs, buy: "coil" }, coilBreakdown: breakdown }, rules.wholeFeet ? wholeFt(ft(inches)) : ft(inches).ceil(), why);
    } else {
      acc.add({ key: `section.${stockKey(stock)}`, section: "gutter", unit: "ea", use: "purchase", kind: "material", attrs: { ...attrs, buy: "section", lengthIn: String(rules.sectionLengthIn) }, coilBreakdown: breakdown }, inches.div(rules.sectionLengthIn).ceil(), why);
    }
  }

  // consumables
  // a tube is one color: tubes by color (mill / unpainted joints: plain sealant, the key of older versions)
  for (const [c, pts] of [...sealantPts].sort(([a], [b]) => a.localeCompare(b)))
    if (pts > 0)
      acc.add({ key: c === "-" ? "sealant" : `sealant.${seg(c)}`, section: "consumables", unit: "ea", use: "both", kind: "material", attrs: { part: "sealant", ...(c !== "-" ? { color: c } : {}) } }, Math.ceil(pts / rules.jointsPerSealantTube),
        withParams(sealantWhy.get(c), { points: pts, perTube: rules.jointsPerSealantTube, tubes: Math.ceil(pts / rules.jointsPerSealantTube) }, "jointsPerSealantTube"));
  // М3–М7 (founder 16.11 №19: «один пункт Набор для пайки, внутри состав по отдельности»): ONE «Soldering kit» on the job, its make-up
  // (solder, flux, gas, abrasive, soda) in its «why» for the order and the check; the soldering work by the points
  if (solderPts > 0) {
    const solderLb = Math.ceil(solderPts / rules.solderPointsPerLb);
    const kit = {
      points: solderPts,
      solderLb,
      fluxCans: Math.max(1, Math.ceil(solderLb / rules.solderLbPerFluxCan)),
      gasCylinders: Math.max(1, Math.ceil(solderPts / rules.solderPointsPerGas)),
      abrasivePacks: Math.max(1, Math.ceil(solderPts / rules.solderPointsPerAbrasive)),
      soda: rules.solderSodaPerJob,
      perLb: rules.solderPointsPerLb,
    };
    acc.add({ key: "soldering_kit", section: "consumables", unit: "ea", use: "both", kind: "material", attrs: { part: "soldering_kit" } }, 1,
      { rule: "soldering_kit", params: kit, setting: "solderPointsPerLb", ...(solderWhy ? { also: [solderWhy] } : {}) });
    acc.add({ key: "labor.solder", section: "labor", unit: "ea", use: "estimate", kind: "labor", attrs: { work: "solder" } }, solderPts,
      { rule: "solder_work", params: { points: solderPts } });
  }
  // copper next to aluminum or steel corrodes (§2.7, `galvanic_pair`): a downspout on a gutter, two gutters at a corner. Advice only:
  // the estimate is never held (question 10). A straight join of two gutters («join» end) names no neighbour in the input — not seen yet
  // (spec §5а: when the join carries its neighbour)
  const pairs = new Set<string>();
  const galvanic = (aId: string, aMat: string, bId: string, bMat: string) => {
    const ma = knownMetal(aMat), mb = knownMetal(bMat);
    if (!ma || !mb || (ma === "copper") === (mb === "copper") || !["aluminum", "steel"].includes(ma === "copper" ? mb : ma)) return;
    const k = [aId, bId].sort().join("|");
    if (pairs.has(k)) return;
    pairs.add(k);
    advice.push({ code: "galvanic_pair", ids: [aId, bId], metals: [ma, mb] });
  };
  for (const d of input.downspouts) {
    const r = runs.get(d.runId);
    if (r && !d.outletOnly) galvanic(r.id, r.material, d.id, d.material); // #4160: an outlet only is the gutter's own metal
  }
  const atCorner = new Map<string, MeasuredRun[]>();
  for (const r of input.runs) for (const e of r.ends) if (e.kind === "corner") atCorner.set(e.cornerId, [...(atCorner.get(e.cornerId) ?? []), r]);
  for (const rs of atCorner.values()) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) galvanic(rs[i]!.id, rs[i]!.material, rs[j]!.id, rs[j]!.material);

  if (rules.touchUpPaint) for (const c of paintColors) acc.add({ key: `paint.${c}`, section: "consumables", unit: "ea", use: "purchase", kind: "material", attrs: { part: "touch_up_paint", color: c } }, 1, { rule: "touch_up_per_color", params: { color: c }, setting: "touchUpPaint" });

  return { parts: acc.list(), advice };
}

/* ---------------- Sizing advice (spec П4; SMACNA / IPC) ---------------- */

/** Pitch factor for the plan (horizontal) roof area: rise per 12. */
export function pitchFactor(risePer12: DecLike): Dec {
  const r = dec(risePer12);
  if (r.lte(3)) return dec("1.00");
  if (r.lte(5)) return dec("1.05");
  if (r.lte(8)) return dec("1.10");
  if (r.lte(11)) return dec("1.20");
  return dec("1.30");
}

export interface SizingRules {
  /** capacity in sq ft of roof at 1 in/hr rain, by gutter size key (e.g. "k5", "k6") */
  gutterCapacity: Record<string, DecLike>;
  /** rule of thumb: sq ft of (pitch-adjusted) roof one downspout drains, by size key — not scaled by rain; «проверить» */
  downspoutCapacity: Record<string, DecLike>;
}

/** Defaults from the research (This Old House / SMACNA rule of thumb); companies override. Marked «проверить» in the spec. */
export const DEFAULT_SIZING: SizingRules = {
  gutterCapacity: { k5: 5520, k6: 7960 },
  // #495 а: 2×2 — by the cross-section against 2×3 (4 sq in to 6: 600 × 4/6), a demo rule the company overrides
  downspoutCapacity: { "2x2": 400, "2x3": 600, "3x4": 1200 },
};

export interface SizingAdvice {
  /** plan area × pitch factor × rain, sq ft·in/hr */
  load: Dec;
  /** smallest gutter that carries the load, or null if none does */
  gutter: string | null;
  /** downspouts needed per downspout size: max(by adjusted area, by run length, 1) */
  downspouts: Record<string, number>;
}

/**
 * One gutter run: the plan area that drains into it, the roof pitch, the design rain (in/hr) and the run length.
 * Per-company basis: SMACNA 5-min/10-yr (cautious) or code 60-min/100-yr.
 */
export function sizeGutterRun(a: { planAreaSqFt: DecLike; risePer12: DecLike; rainInHr: DecLike; runLengthIn: number }, rules: GutterRules = DEFAULT_GUTTER_RULES, sizing: SizingRules = DEFAULT_SIZING): SizingAdvice {
  const area = dec(a.planAreaSqFt).mul(pitchFactor(a.risePer12));
  const load = area.mul(dec(a.rainInHr));
  const fits = Object.entries(sizing.gutterCapacity)
    .map(([k, v]) => [k, dec(v)] as const)
    .sort((x, y) => x[1].comparedTo(y[1]))
    .find(([, cap]) => cap.gte(load));
  const byLength = Math.ceil(a.runLengthIn / rules.maxRunPerDownspoutIn);
  const downspouts: Record<string, number> = {};
  for (const [k, v] of Object.entries(sizing.downspoutCapacity)) {
    downspouts[k] = Math.max(area.div(dec(v)).ceil().toNumber(), byLength, 1);
  }
  return { load: load.toDecimalPlaces(2, D.ROUND_HALF_UP), gutter: fits ? fits[0] : null, downspouts };
}
