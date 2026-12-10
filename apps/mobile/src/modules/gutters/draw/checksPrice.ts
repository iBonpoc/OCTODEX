/**
 * #3459 PR2b (spec 79 §5.4): «нет цены» on the canvas — not a third plate, an item of «Проверить: N» and its own group «Цены» in
 * «Проверка чертежа». The count is the card's (`measurementTotal().noPrice`, #4133) and the role rule is the card's (`noPriceBanner`,
 * #4142) — no second rule: those who change prices get the item; the technician does not (crm-reviewer 10.12: an item he can do
 * nothing with would keep «Проверить» up for ever — the measurement card already tells him the office sets the prices).
 */
import type { Role } from "@/data/types";
import { noPriceBanner } from "../view/noPriceBanner";

/** the lines with no price the canvas tells of (0 — no item) */
export const canvasNoPrice = (role: Role, noPrice: number): number => (noPriceBanner(role, noPrice)?.tone === "warn" ? noPrice : 0);

/** «Проверить: N» — the drawing's hints and the price item as one */
export const checksCount = (hints: number, noPrice: number): number => hints + (noPrice > 0 ? 1 : 0);
