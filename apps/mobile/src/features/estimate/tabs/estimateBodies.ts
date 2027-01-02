/**
 * What stands in «Файлы» and «История» of an estimate (#5639, spec 96): the one files' and the one history's component of every card,
 * `src/features/card/CardFiles` and `CardHistory`. One that is not in the app yet is not here — and has no tab; none — no row at all.
 */
import type { ComponentType } from "react";
import type { Estimate } from "@/data/types";
import type { EstimateTab } from "./estimateTab";

export type EstimateBody = ComponentType<{ e: Estimate }>;
export const ESTIMATE_BODIES: Partial<Record<Exclude<EstimateTab, "estimate">, EstimateBody>> = {};
