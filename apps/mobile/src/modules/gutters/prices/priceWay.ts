/**
 * #5428: from an estimate to the prices its lines wait for, and back. The measurement's lines go to the measurement's own
 * «Впишите цены» (it has the items not in the price list yet too); back, each line takes what the price list says now. Pure.
 */
import type { CustomLine } from "@octo/estimating-engine";
import type { DB } from "@/data/types";
import { moduleHref } from "../../registry";
import { pricesNowOf } from "../estimateLink";
import type { LineSource } from "../estimate";

const sourceOf = (l: CustomLine) => {
  const s = l.source as LineSource | undefined;
  return s?.module === "gutters" && s.measurementId && typeof s.key === "string" ? s : undefined;
};

export function pricesHref(lines: readonly CustomLine[]): string | undefined {
  const mid = lines.map((l) => sourceOf(l)?.measurementId).find(Boolean);
  return mid ? `${moduleHref("gutters", "check")}?m=${encodeURIComponent(mid)}` : undefined;
}

export function pricedLine(db: DB, l: CustomLine): CustomLine | undefined {
  const s = sourceOf(l);
  const n = s ? pricesNowOf(db, s.measurementId!).get(s.key) : undefined;
  if (!s || !n || n.unitPriceCents <= 0) return undefined;
  const { noPrice: _n, testPrice: _t, ...src } = s;
  return {
    ...l,
    unitPriceCents: n.unitPriceCents,
    ...(n.unitCostCents === undefined ? {} : { unitCostCents: n.unitCostCents }),
    ...(n.catalogItemId ? { catalogItemId: n.catalogItemId } : {}),
    source: { ...src, priceCents: n.unitPriceCents, ...(n.source.variant ? { variant: n.source.variant } : {}) } as unknown as CustomLine["source"],
  };
}
