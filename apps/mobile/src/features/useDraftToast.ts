/**
 * #5318: the toasts about a job's materials and its draft orders are ONE on the screen — a new one takes the place of the last
 * (`grow`, the toast's own way), with the new action's «Вернуть». A word that only stops something («Сначала сохраните», `bad`) is
 * the toast's refusal: it stands over the «Вернуть» of the action, which stays (#5478).
 */
import { useMemo } from "react";
import { useToast } from "@/ui/overlays";

/** what the toast itself takes as «Вернуть» — the store's undo and nothing else */
type Undo = Parameters<ReturnType<typeof useToast>["show"]>[1];

let last: number | null = null;

export function useDraftToast() {
  const toast = useToast();
  return useMemo(
    () => ({
      show(text: string, undo?: Undo, bad?: "bad") {
        // #5478: a word that only stops something is a refusal — it stands over the «Вернуть» on screen and leaves it be
        if (bad) return void toast.show(text, undefined, { tone: "bad" });
        const on = last !== null && toast.showing(last) ? last : null;
        last = toast.show(text, undo, on !== null ? { grow: on } : undefined);
      },
    }),
    [toast],
  );
}
