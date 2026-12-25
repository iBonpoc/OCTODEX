/**
 * #5318: the toasts about a job's materials and its draft orders are ONE on the screen — a new one takes the place of the last
 * (`grow`, the toast's own way), with the new action's «Вернуть». A word that only stops something («Сначала сохраните») keeps the
 * «Вернуть» of the action it replaces (`keep`), so it is not lost unsaid.
 */
import { useMemo } from "react";
import { useToast } from "@/ui/overlays";

/** what the toast itself takes as «Вернуть» — the store's undo and nothing else */
type Undo = Parameters<ReturnType<typeof useToast>["show"]>[1];

let last: { id: number; undo?: Undo } | null = null;

export function useDraftToast() {
  const toast = useToast();
  return useMemo(
    () => ({
      show(text: string, undo?: Undo, keep?: "keep") {
        const on = last && toast.showing(last.id) ? last : null;
        const u = undo ?? (keep ? on?.undo : undefined);
        last = { id: toast.show(text, u, on ? { grow: on.id } : undefined), undo: u };
      },
    }),
    [toast],
  );
}
