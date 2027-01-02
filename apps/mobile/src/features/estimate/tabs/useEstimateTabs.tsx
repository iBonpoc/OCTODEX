import { useEffect, useRef, type ReactNode } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { space } from "@octo/design-tokens";
import type { Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { useScreenScroll } from "@/ui/requiredForm";
import { ViewTabs } from "@/ui/viewTabs";
import { ESTIMATE_BODIES } from "./estimateBodies";
import { estimateTab, tabAddress, type EstimateTab, type EstimateTabParams } from "./estimateTab";

const LABEL = { estimate: "est.detail", files: "c5105.files", history: "c5105.history" } as const;

/** the tabs of an estimate, the one that is open and what stands in it; no «Файлы» and no «История» in the app — no tabs */
export function useEstimateTabs(e: Estimate) {
  const { t } = useI18n();
  const params = useLocalSearchParams<EstimateTabParams>();
  const others = (["files", "history"] as const).filter((k) => ESTIMATE_BODIES[k]);
  const keys: EstimateTab[] = others.length ? ["estimate", ...others] : [];
  const tab = estimateTab(params, keys);
  const Body = tab === "estimate" ? undefined : ESTIMATE_BODIES[tab];
  return { tab, items: keys.map((key) => ({ key, label: t(LABEL[key]) })), onTab: (k: EstimateTab) => router.setParams(tabAddress(k)), body: Body ? <Body e={e} /> : undefined };
}

/** the row over a draft's editor: the sticky one of every card */
export function EstimateTabsRow({ items, tab, onTab }: { items: { key: EstimateTab; label: string }[]; tab: EstimateTab; onTab: (k: EstimateTab) => void }) {
  const { t } = useI18n();
  return items.length ? <ViewTabs testID="estimate-screen-sections" label={t("est.detail")} items={items} value={tab} onChange={onTab} /> : null;
}

/** «Смета» of a draft is its editor: under another tab it stays as it is — what is typed, the open line — only not seen; back on it, the page is where it was left */
export function KeptPane({ shown, testID, children }: { shown: boolean; testID?: string; children: ReactNode }) {
  const scroll = useScreenScroll();
  const left = useRef(0);
  useEffect(() => {
    if (!shown) return;
    if (left.current && scroll) scroll.scrollBy(left.current - (scroll.offsetNow?.() ?? scroll.offset()));
    return () => {
      left.current = scroll?.offset() ?? 0;
      // the other tab is read from its beginning
      scroll?.toTop?.(false);
    };
  }, [shown, scroll]);
  return <View testID={testID} style={[{ gap: space[3] }, shown ? null : { display: "none" }]}>{children}</View>;
}
