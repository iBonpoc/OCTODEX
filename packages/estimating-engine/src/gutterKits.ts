/**
 * Gutters module: kits — what one hanger, one downspout wall fastener, one guard piece and one joint take
 * (docs/specs/33-gutters-parts.md П18.6–П18.8). Data, not code: a company turns kits off, renames them,
 * changes what they use or adds its own (module settings, M7). No prices here (rule 9).
 * Every quantity marked «проверить» in the spec is a company default, not a manufacturer figure.
 */

export type PartUse = "estimate" | "purchase" | "both";

/** One part of a kit, `per` pieces per kit unit (one hanger, one wall fastener, one guard piece). */
export interface KitPart {
  part: string;
  per: number;
  attrs?: Record<string, string>;
  /** add the gutter's profile and size (hangers, shanks, circles, ferrules, spikes) */
  bySize?: boolean;
  /** add the kit id under the part's name (hanger: "hidden"): every kit is its own price item */
  byKit?: boolean;
  /** add the downspout's shape and size (straps, hooks, bands) */
  byDs?: boolean;
  /** #4704: the part takes the downspout's colour when it is painted (a coloured #8 is its own item, the key of a joint's coloured screw) */
  byColor?: boolean;
  /** a strip cut from flat coil: inches per kit unit by downspout size; summed, then whole feet */
  stripInBySize?: Record<string, number>;
  /** default "purchase"; the visible part of a kit is "both" */
  use?: PartUse;
  /** #5457: made on site of the coil — a part of its own (`<part>_made`) with the price of the bought one, and never ordered */
  made?: boolean;
}

export interface HangerKit {
  /** inches between hangers */
  spacingIn: number;
  parts: KitPart[];
  /** extra labor line per foot of gutter on this kit (tile roofs: PRD 06 fee.tile) */
  laborWork?: string;
}

export interface WallKit {
  parts: KitPart[];
}

export interface GuardKit {
  /** guards are sold in pieces of this length */
  pieceIn: number;
  /** parts per piece (screws) */
  parts: KitPart[];
}

export type JointKind = "endcap" | "outlet" | "corner_cut" | "corner_strip" | "corner_prefab" | "section" | "ds";

export interface JointRule {
  /** #42 pop rivets per joint */
  rivets: number;
  /** sealant points per joint (a tube = jointsPerSealantTube points); soldered metals take solder instead */
  sealant: number;
  /** solder points per joint of a soldered metal; none — as many as the sealant's (#5445: the sealant's numbers changed, the soldering's did not) */
  solder?: number;
  /** a field cut on painted stock: one touch-up can per color */
  paint?: boolean;
}

/** screws, anchors and per-kit counts are company defaults («проверить», spec П18.6–П18.8), not manufacturer figures */
const SCREW_WOOD = { part: "screw", per: 2, attrs: { screw: "10x1.5" } } as const; // WOOD_SCREW
const main = (): KitPart => ({ part: "hanger", per: 1, byKit: true, bySize: true, use: "both" });
const shank = (n: string): HangerKit => ({
  spacingIn: 24,
  parts: [
    { part: "shank", per: 1, attrs: { shank: n }, bySize: true, use: "both" },
    { part: "circle", per: 1, bySize: true },
    { part: "bolt", per: 1, attrs: { bolt: "10-24x0.75" } },
    { ...SCREW_WOOD },
  ],
});

/** Gutter hangers (spec П18.6). The hanger part carries `hanger: <id>` so each kit is its own price item. */
export const DEFAULT_HANGER_KITS: Record<string, HangerKit> = {
  hidden: { spacingIn: 24, parts: [main()] },
  hidden_noscrew: { spacingIn: 24, parts: [main(), { part: "screw", per: 1, attrs: { screw: "10x1.5" } }] },
  hidden_clip: { spacingIn: 24, parts: [main()] },
  hidden_boss: { spacingIn: 24, parts: [main()] },
  hidden_hd: { spacingIn: 24, parts: [main()] },
  /** speed screw hidden hangers (screw in the hanger), without and with a clip (spec П18.15, VGS list) */
  hidden_speed: { spacingIn: 24, parts: [main()] },
  hidden_speed_clip: { spacingIn: 24, parts: [main()] },
  hangfast: { spacingIn: 24, parts: [main()] },
  spike: { spacingIn: 24, parts: [{ part: "spike", per: 1, bySize: true, use: "both" }, { part: "ferrule", per: 1, bySize: true }] },
  fascia_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  fascia_crossbar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  rafter: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  roof_bar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  wrap_around: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  tbar_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_shank_fascia: shank("10"),
  hr_shank_rafter: shank("11"),
  hr_shank_sheathing: shank("12"),
  hr_shank_crown: shank("6"),
  hr_shank_angled: shank("30"),
  hr_rival_strap: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_regal_bar: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
  hr_face_clip: { spacingIn: 24, parts: [main(), { ...SCREW_WOOD }] },
};

/** Where the gutter hangs (roof edge, spec П18.4); "tile" = a tile roof over the deck. */
export const GUTTER_MOUNTS = ["fascia", "rafter", "roof", "crown", "angled", "tile"] as const;
export type GutterMount = (typeof GUTTER_MOUNTS)[number];

/** The default hanger kit by profile and roof edge (company setting). */
export const DEFAULT_HANGER_BY_MOUNT: Record<string, Record<GutterMount, string>> = {
  k: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  fascia: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  box: { fascia: "hidden", rafter: "rafter", roof: "roof_bar", crown: "wrap_around", angled: "wrap_around", tile: "tbar_strap" },
  half_round: { fascia: "hr_shank_fascia", rafter: "hr_shank_rafter", roof: "hr_shank_sheathing", crown: "hr_shank_crown", angled: "hr_shank_angled", tile: "hr_shank_sheathing" },
  euro: { fascia: "hr_shank_fascia", rafter: "hr_shank_rafter", roof: "hr_shank_sheathing", crown: "hr_shank_crown", angled: "hr_shank_angled", tile: "hr_shank_sheathing" },
};

/** #4704 (the founder 19.12: «2 окрашенных винта для крепежа хомута к даунспоту номер 8 и 2 дюбеля к стене»): the strap → downspout
 *  #8 screws take the downspout's colour; the wall screws go with an anchor on any wall */
const DS_SCREW = { part: "screw", per: 2, attrs: { screw: "8x0.5" }, byColor: true } as const;
const ANCHOR = { part: "anchor", per: 2, attrs: { anchor: "masonry" } } as const;
const fastener = (part: string, ...rest: KitPart[]): WallKit => ({ parts: [{ part, per: 1, byDs: true, use: "both" }, ...rest] });

/** Downspout wall fasteners (spec П18.7), one kit per fastener. */
export const DEFAULT_WALL_KITS: Record<string, WallKit> = {
  // #5457 (the founder 26.12): one wall screw and one anchor a strap, whatever the wall. The usual strap is made on site of the coil: the client
  // pays for the piece, the supplier is not asked for it; the ready one is the Downspout Band
  ds_strap_made: { parts: [{ part: "ds_strap", per: 1, byDs: true, use: "estimate", made: true }, { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }] },
  ds_strap: fastener("ds_strap", { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }),
  ds_strap_masonry: fastener("ds_strap", { ...ANCHOR, per: 1 }, { ...SCREW_WOOD, per: 1 }, { ...DS_SCREW }),
  coil_strap: { parts: [{ part: "flat_coil", per: 1, stripInBySize: { "2x2": 10, "2x3": 12, "3x4": 16, "3": 12, "4": 15 } }, { ...ANCHOR }, { ...SCREW_WOOD }, { ...DS_SCREW }] },
  sickle_hook: fastener("sickle_hook"),
  u_bracket: fastener("u_bracket", { ...SCREW_WOOD }),
  u_bracket_masonry: fastener("u_bracket", { ...ANCHOR }, { ...SCREW_WOOD }),
  conductor_bracket: fastener("conductor_bracket", { ...SCREW_WOOD }),
  brick_hook: fastener("brick_hook"),
  brick_hook_hd: fastener("brick_hook_hd"),
  conductor_band: fastener("conductor_band", { ...SCREW_WOOD }),
  conductor_band_masonry: fastener("conductor_band", { ...ANCHOR }, { ...SCREW_WOOD }),
  hinged_hook: fastener("hinged_hook", { ...SCREW_WOOD }),
  pipe_cleat: fastener("pipe_cleat", { ...SCREW_WOOD }),
  pipe_cleat_masonry: fastener("pipe_cleat", { ...ANCHOR }, { ...SCREW_WOOD }),
};

/** The default wall kit by downspout shape and wall. #5457 (the founder 26.12): the strap made of the coil on every wall — the wall decides nothing. */
export const DEFAULT_WALL_KIT_BY_WALL: Record<string, Record<string, string>> = {
  rect: { wood: "ds_strap_made", stucco: "ds_strap_made", brick: "ds_strap_made" },
  round: { wood: "ds_strap_made", stucco: "ds_strap_made", brick: "ds_strap_made" },
};

/** Guards (spec П18.8): piece length and screws per piece («проверить»). */
export const DEFAULT_GUARD_KITS: Record<string, GuardKit> = {
  micromesh: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  screen: { pieceIn: 72, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  /** a guard that locks onto the gutter lip (spec П18.15): 4 ft pieces, 2 screws a piece («проверить») */
  lock_screen: { pieceIn: 48, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  /** spec 33-gutters-consumption §2.5 З1 (founder 16.11 §2.15 п.11): the professional kinds; pieces and screws are company settings («тест.») */
  hinged: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  mesh_frame: { pieceIn: 48, parts: [{ part: "screw", per: 2, attrs: { screw: "8x0.5" } }] },
  reverse_curve: { pieceIn: 48, parts: [{ part: "screw", per: 3, attrs: { screw: "8x0.5" } }] },
  /** a brush lies in the gutter: 3 ft pieces, no screws */
  brush: { pieceIn: 36, parts: [] },
};

/** the guard kinds a gutter may be given, in the order of the choice (З1); the kits stay all — an old measurement's kind still counts */
export const GUARD_CHOICES = ["micromesh", "screen", "lock_screen", "hinged", "mesh_frame", "reverse_curve", "brush"] as const;

/** the wood screw every kit uses (SCREW_WOOD) — the company may take another size or one with a washer (spec П18.15) */
export const WOOD_SCREW = "10x1.5";
export const WOOD_SCREWS = ["10x1", "10x1.5", "10x2"] as const;
/** masonry anchors: any (the default) or a size (spec П18.15) */
export const ANCHORS = ["masonry", "plastic", "3/16x7/8", "1/4x1"] as const;
/** spike lengths, inches, sold by suppliers (spec П18.15) */
export const SPIKE_LENGTHS = ["6.5", "7", "7.5", "8", "9", "10"] as const;
/** spike length by gutter size, inches («проверить»): K 5″ → 7″, 6″ → 8″, 7″ → 9″, 8″ → 10″ */
export const DEFAULT_SPIKE_LENGTH_IN: Record<string, string> = { "5": "7", "6": "8", "7": "9", "8": "10" };

/** Rivets, sealant points and touch-up paint per joint (spec П18.8, «проверить»). #4704 (the founder 19.12: «На угол у нас идет пусть
 *  будет 5 заклепок»): every corner 5 (was 6 cut, 8 strip and prefab). #5149 (the founder 16.11, spec 33-gutters-consumption §2.14 п.1, 2,
 *  5, 8 and §2.15 п.13): an end cap goes on with a clip, no fasteners (was 2); an outlet 2 (was 4); every corner 1 sealant point (was 2); a
 *  section joint's screws come with the slip joint (was 4), its sealant stays 2. A company that saved its own numbers keeps them.
 *  #5445 (the founder 25.12): a corner takes 2 points of sealant, a section joint 1; the soldering points stay (a corner 1, a section 2). */
export const DEFAULT_JOINTS: Record<JointKind, JointRule> = {
  endcap: { rivets: 0, sealant: 1 },
  outlet: { rivets: 2, sealant: 1 },
  corner_cut: { rivets: 5, sealant: 2, solder: 1, paint: true },
  corner_strip: { rivets: 5, sealant: 2, solder: 1, paint: true },
  corner_prefab: { rivets: 5, sealant: 2, solder: 1 },
  section: { rivets: 0, sealant: 1, solder: 2 },
  ds: { rivets: 2, sealant: 0 },
};

/**
 * #5445, #5457: what the kits and joints were before version 17 — for a document an older version wrote (`RULES_BEFORE_17`), never for a new one.
 */
const strapBefore17 = (): WallKit => fastener("ds_strap", { ...ANCHOR }, { ...SCREW_WOOD }, { ...DS_SCREW });
export const KITS_BEFORE_17 = {
  hangerKits: { tbar_strap: { ...DEFAULT_HANGER_KITS.tbar_strap!, laborWork: "tile" } } as Record<string, HangerKit>,
  wallKits: { ds_strap: strapBefore17(), ds_strap_masonry: strapBefore17() } as Record<string, WallKit>,
  wallKitByWall: {
    rect: { wood: "ds_strap", stucco: "ds_strap_masonry", brick: "brick_hook" },
    round: { wood: "hinged_hook", stucco: "pipe_cleat_masonry", brick: "conductor_band_masonry" },
  } as Record<string, Record<string, string>>,
  /** sealant and solder points a joint */
  joints: {
    corner_cut: { sealant: 1, solder: 1 }, corner_strip: { sealant: 1, solder: 1 }, corner_prefab: { sealant: 1, solder: 1 }, section: { sealant: 2, solder: 2 },
  } as Partial<Record<JointKind, Partial<JointRule>>>,
};
