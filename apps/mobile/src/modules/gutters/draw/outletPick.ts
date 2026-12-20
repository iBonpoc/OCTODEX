/**
 * #535 (founder 20.12: «если человек выбирает круглый даунспот, то он может выбрать круглые аутлеты. Если выбирает квадратный, то он
 * может выбрать или квадратные, или круглые аутлеты»; spec 33-gutters-parts П18.16): the outlets a downspout may take — the pipe's own
 * (the default: nothing stored) and the round ones of the supplier's list. A round pipe — round only (its own size is the first). Pure.
 */
import type { DsShape } from "@octo/estimating-engine";

/** the round outlets of the supplier's list (VGS 18.05.2026: 2⅜″ and 2¾″) */
export const ROUND_OUTLETS = ["2-3/8", "2-3/4"] as const;

export type OutletChoice = { shape: DsShape; size: string };
/** a value of the field: "" — the pipe's own; else «shape:size» */
export const outletKey = (o?: OutletChoice): string => (o ? `${o.shape}:${o.size}` : "");

/** the field's values for a pipe of `shape` × `size`: the pipe's own first, then the round ones that differ from it */
export function outletOptions(ds: { shape: DsShape; size: string }): string[] {
  const round = ROUND_OUTLETS.filter((s) => !(ds.shape === "round" && s === ds.size)).map((s) => `round:${s}`);
  return ["", ...round];
}

/** what the field writes: "" — none (the pipe's); a rectangular outlet asked of a round pipe — none (never offered) */
export function outletPatch(ds: { shape: DsShape }, key: string): { outlet: OutletChoice | undefined } {
  if (!key) return { outlet: undefined };
  const [shape, size] = key.split(":") as [DsShape, string];
  if (!size || (ds.shape === "round" && shape !== "round")) return { outlet: undefined };
  return { outlet: { shape, size } };
}

/** the outlet the engine counts (its rule, `gutterParts`): the chosen one — none, or a rectangular one of a round pipe, is the pipe's */
export function outletOf(ds: { shape: string; size: string; outlet?: OutletChoice; endOutlet?: unknown }): OutletChoice | undefined {
  const o = ds.outlet;
  return o && o.size && !ds.endOutlet && !(ds.shape === "round" && o.shape !== "round") ? o : undefined;
}
