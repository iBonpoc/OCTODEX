/**
 * #4704 (the founder 19.12): version 14 changed three DEFAULTS, not a formula — a corner 5 rivets (was 6 cut, 8 strip and prefab),
 * no waste (was 10 ft), a downspout strap with 2 anchors on any wall and its #8 screws (the masonry strap's too) of the downspout's colour. Tests that prove a
 * (#5149: version 15 changed more defaults — the fasteners of end caps, outlets and section joints, the sealant points and the tube; they are
 * passed back here too, with no point for a downspout bent on site.)
 * (#5445, #5457: version 17 — `RULES_BEFORE_17`, the engine's own, is under them.)
 * FORMULA (or a frozen output) pass this override and keep the numbers of version 13: if they still match, the formulas did not change.
 */
import { DEFAULT_WALL_KITS, KITS_BEFORE_17, type WallKit } from "../../src/gutterKits.js";
import { RULES_BEFORE_17, type GutterRulesOverride } from "../../src/gutterParts.js";

/** a strap kit's #8 screws as version 13 had them: without the downspout's colour */
const uncoloured = (k: WallKit): WallKit => ({ ...k, parts: k.parts.map(({ byColor: _byColor, ...p }) => p) });
/** a strap kit as version 13 had it on a wood wall: no anchor, the #8 screws without the downspout's colour */
const v13Strap = (k: WallKit): WallKit => uncoloured({ ...k, parts: k.parts.filter((p) => p.part !== "anchor") });

/** the defaults of version 13 that #4704 changed — everything else is the engine's own */
export const V13_DEFAULTS: GutterRulesOverride = {
  ...RULES_BEFORE_17,
  wasteFt: 10,
  joints: {
    endcap: { rivets: 2 }, outlet: { rivets: 4 }, section: { rivets: 4, sealant: 2, solder: 2 },
    corner_cut: { rivets: 6, sealant: 2, solder: 2 }, corner_strip: { rivets: 8, sealant: 2, solder: 2 }, corner_prefab: { rivets: 8, sealant: 2, solder: 2 },
  },
  jointsPerSealantTube: 8,
  bentDsSealant: 0,
  wallKits: {
    ds_strap: v13Strap(KITS_BEFORE_17.wallKits.ds_strap!),
    coil_strap: v13Strap(DEFAULT_WALL_KITS.coil_strap!),
    // the masonry strap kept its anchors; only its #8 screws took the colour
    ds_strap_masonry: uncoloured(KITS_BEFORE_17.wallKits.ds_strap_masonry!),
  },
};

/** the v13 defaults under a test's own override (its own keys win; joints and wall kits merge) */
export const v13 = (over: GutterRulesOverride = {}): GutterRulesOverride => ({
  ...V13_DEFAULTS,
  ...over,
  joints: { ...V13_DEFAULTS.joints, ...over.joints },
  wallKitByWall: Object.fromEntries(Object.entries(V13_DEFAULTS.wallKitByWall!).map(([sh, w]) => [sh, { ...w, ...over.wallKitByWall?.[sh] }])),
  wallKits: { ...V13_DEFAULTS.wallKits, ...over.wallKits },
});
