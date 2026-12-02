/**
 * Ставки-образец для $ под рисунком (CLAUDE.md rule 9: sample prices only, no «test» mark anywhere; real prices never in code).
 * Cents per unit by `${section}.${unit}` of the engine's parts. The real estimate prices from the company's list (M8).
 */
import type { PreviewRates } from "@octo/estimating-engine";

export const TEST_RATES: PreviewRates = {
  "gutter.ft": 1000, // образец
  "gutter.ea": 0, // образец: куски секционного желоба входят в фут
  "corners_caps.ea": 1500, // образец
  "fasteners.ea": 0, // образец: крепления входят в фут водостока
  "fasteners.ft": 0, // образец
  "downspouts.ft": 900, // образец
  "downspouts.ea": 600, // образец
  "adapters.ea": 500, // образец
  "guards.ft": 800, // образец
  "guards.ea": 0, // образец
  "ds_bottom.ea": 800, // образец
  "ds_bottom.ft": 500, // образец
  "consumables.ea": 0, // образец
  "consumables.lb": 0, // образец
  "labor.ft": 300, // образец
  "labor.ea": 2500, // образец
};
