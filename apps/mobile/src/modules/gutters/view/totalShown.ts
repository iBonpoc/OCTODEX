/**
 * #4143: what «Итого по замеру» says — the core's rule, not a copy (the module takes it from the core; never the other way):
 * no line priced — «Без цены»; some — the sum of the priced ones and «без цены: N»; all — the sum. See `features/estimate/noPrice.ts`.
 */
export { totalShown, type TotalShown } from "@/features/estimate/noPrice";
