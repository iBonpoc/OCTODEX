/**
 * #5428: «Вписать цены» from an estimate and the way back — the lines that waited take their prices (and give them back on
 * «Вернуть»). The rules — features/checkPrices.ts; a module's measurement has its own screen (modules/registry).
 */
import { useEffect, useRef } from "react";
import { router, useIsFocused, type Href } from "expo-router";
import type { CustomLine } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { canEditCatalog } from "@/features/access";
import { pricesWay, syncPriced, type Asked } from "@/features/checkPrices";
import { sendIssues } from "@/features/estimateDoc";
import { exampleLine } from "@/features/sendEstimate";
import { isFirstSend } from "@/features/estimateStatus";
import { examplePriceOf, modulePricedLine, modulePricesHref } from "@/modules/registry";

/** the lines of each draft the screen was opened for: kept while the card's sheet closes and opens */
const waiting = new Map<string, Asked>();

/** the way to the prices of the lines `ids` wait for; `asked` — remembered for the way back */
export function usePriceWay() {
  const store = useStore();
  return (lines: readonly CustomLine[], ids: ReadonlySet<string>) =>
    canEditCatalog(store.role)
      ? pricesWay(lines, ids, store.db.catalog, { example: (it) => examplePriceOf(store.db.company, it), moduleHref: modulePricesHref })
      : undefined;
}

export const priceLine = (db: Parameters<typeof modulePricedLine>[0]) => (l: CustomLine) => modulePricedLine(db, l);

/** a draft's card: back from the screen, the lines take their prices (once a card) */
export function useDraftPriceReturn(e: Estimate): void {
  const store = useStore();
  const focused = useIsFocused();
  const saved = useRef(e);
  saved.current = e;
  useEffect(() => {
    const d = saved.current;
    const asked = waiting.get(d.id);
    if (!focused || !asked || d.status !== "draft" || !d.doc) return;
    let any = false;
    const options = d.doc.options.map((o) => {
      const lines = syncPriced(o.lines, asked, store.db.catalog, priceLine(store.db));
      any = any || !!lines;
      return lines ? { ...o, lines } : o;
    });
    if (any) store.saveEstimate({ id: d.id, customerId: d.customerId, propertyId: d.propertyId, title: d.title, doc: { ...d.doc, options }, ...(d.leadId ? { leadId: d.leadId } : {}) });
  }, [focused, store.db.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** the step from a draft's card or its send check to the prices; none — nothing to write there */
export function useDraftPrices(e: Estimate): (() => void) | undefined {
  const wayOf = usePriceWay();
  const store = useStore();
  if (e.status !== "draft" || !e.doc) return undefined;
  const issues = sendIssues(e.doc, { firstSend: isFirstSend(e), example: exampleLine(store.db) });
  const way = wayOf(e.doc.options.flatMap((o) => o.lines), new Set([...issues.noPrice, ...issues.testPrice].map((x) => x.lineId)));
  if (!way) return undefined;
  return () => {
    waiting.set(e.id, way.asked);
    router.push(way.href as Href);
  };
}
