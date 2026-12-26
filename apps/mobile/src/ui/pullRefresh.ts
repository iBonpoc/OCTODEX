/** #4557: the lists' pull to refresh (DS §14.6) — `onRefresh` for `Screen`; what it does — `pullRefreshRule.ts` */
import { useCallback } from "react";
import { motion } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useToast } from "./overlays";
import { pullRefreshPlan, runPullRefresh } from "./pullRefreshRule";

export function usePullRefresh(): () => Promise<void> {
  const { mode, online, refresh, syncNow } = useStore();
  const { t } = useI18n();
  const toast = useToast();
  return useCallback(() => runPullRefresh(pullRefreshPlan({ mode, online }), { send: syncNow, refresh, offline: () => toast.show(t("list.refresh.offline"), undefined, { tone: "bad" }), wait: () => new Promise<void>((r) => setTimeout(r, motion.durSlow)) }), [mode, online, refresh, syncNow, toast, t]);
}
