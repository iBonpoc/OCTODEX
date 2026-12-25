import { component } from "@octo/design-tokens";

/**
 * #5381: the company's logo on the client's page is shown WHOLE (`contain`). Its box is `logo / 2` high and as wide as the picture's
 * own shape asks, from a square (a tall or a square one) up to `logo` (a wider one is shown smaller, never cut). Size unknown — square.
 */
export function logoBox(w?: number, h?: number): { width: number; height: number } {
  const side = component.logo / 2;
  const ratio = w && h ? w / h : 1;
  return { width: Math.round(Math.min(component.logo, Math.max(side, side * ratio))), height: side };
}
