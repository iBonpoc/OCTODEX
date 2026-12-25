/**
 * #5318 (spec 90 §3.9): the list or a draft of a job is opened — its open drafts follow the need, and it is said. Once a focus: an
 * «Вернуть» of the toast is not undone again while the screen stands.
 */
import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useDraftToast } from "@/features/useDraftToast";

export function useSyncDrafts(jobId: string | undefined, on: boolean) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useDraftToast();
  const latest = useRef({ store, t, toast, on });
  latest.current = { store, t, toast, on };
  useFocusEffect(
    useCallback(() => {
      const { store: s, t: tr, toast: say, on: may } = latest.current;
      if (!jobId || !may) return;
      const r = s.syncJobDrafts(jobId);
      if (!r.ok || !r.updated) return;
      say.show([tr("stock90.synced"), r.gone.length ? tr("stock90.gone", { name: r.gone.join(", ") }) : ""].filter(Boolean).join(". "), r.undo);
    }, [jobId]),
  );
}
