/**
 * #5318: the toasts about a job's materials and its draft orders are ONE on the screen — a new one takes the place of the last
 * (`grow`, the toast's own way), with the new action's «Вернуть». A word that only stops something («Сначала сохраните») keeps the
 * «Вернуть» of the action it replaces (`keep`), so it is not lost unsaid.
 */
import { useMemo } from "react";
import type { GuardedUndo } from "@/data/undo";
import { useToast } from "@/ui/overlays";

let last: { id: number; undo?: GuardedUndo } | null = null;

export function useDraftToast() {
  const toast = useToast();
  return useMemo(
    () => ({
      show(text: string, undo?: GuardedUndo, keep?: "keep") {
        const on = last && toast.showing(last.id) ? last : null;
        const u = undo ?? (keep ? on?.undo : undefined);
        last = { id: toast.show(text, u, on ? { grow: on.id } : undefined), undo: u };
      },
    }),
    [toast],
  );
}
