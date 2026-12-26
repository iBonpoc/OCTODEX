/**
 * #4704 (the founder 19.12): the engine's defaults changed in version 14 — a corner 5 rivets (was 6 cut, 8 strip and prefab), no waste
 * (was 10 ft), a downspout strap on any wall 2 anchors and 2 #8 screws of the downspout's colour. The frozen outputs (goldens) were made
 * with the version 13 defaults: run with these, they prove the formulas did not change; the new defaults are tested apart
 * (packages/estimating-engine/test/gutterDefaults4704.test.ts, gutterSettings).
 */
import { KITS_BEFORE_17, RULES_BEFORE_17, DEFAULT_WALL_KITS, type GutterRulesOverride, type WallKit } from "@octo/estimating-engine";

const v13Kit = (k: WallKit): WallKit => ({ parts: k.parts.filter((p) => p.part !== "anchor").map(({ byColor: _c, ...p }) => p) });

/** the app's settings (`readRules` / `readUse`) of the v13 defaults */
export const V13_SETTINGS = {
  rules: { wasteFt: 10 },
  use: {
    joints: {
      // #5149: version 15 changed these too — the numbers of version 13 are passed back
      endcap: { rivets: 2, sealant: 1 },
      outlet: { rivets: 4, sealant: 1 },
      section: { rivets: 4, sealant: 2 },
      corner_cut: { rivets: 6, sealant: 2 },
      corner_strip: { rivets: 8, sealant: 2 },
      corner_prefab: { rivets: 8, sealant: 2 },
    },
    pointsPerTube: 8,
  },
};

/** the engine's wall kits of v13: the strap without anchors on wood, its #8 screws never coloured */
export const V13_WALL_KITS: GutterRulesOverride["wallKits"] = {
  ds_strap: v13Kit(KITS_BEFORE_17.wallKits.ds_strap!),
  coil_strap: v13Kit(DEFAULT_WALL_KITS.coil_strap!),
  ds_strap_masonry: { parts: KITS_BEFORE_17.wallKits.ds_strap_masonry!.parts.map(({ byColor: _c, ...p }) => p) },
};

/** the engine's own rules of then, not app settings: a downspout bent on site took no sealant point before version 15 (#5149), the counts before
 *  version 17 (#5445, #5457: `RULES_BEFORE_17`; its joints and wall kits are given apart) */
const { joints: _j, wallKits: _w, ...counts16 } = RULES_BEFORE_17;
export const V13_BENT: GutterRulesOverride = { ...counts16, bentDsSealant: 0 };

/** an app's settings object with the v13 defaults under it (the settings' own values win) */
export const withV13 = <T extends { rules?: object; use?: object }>(s: T) => ({
  ...s,
  rules: { ...V13_SETTINGS.rules, ...s.rules },
  use: { ...V13_SETTINGS.use, ...s.use },
});
