/**
 * #5132 (DS §13 «Скелетон»): the company's first read on this device — signed in, nothing of the company on the phone yet. Then a
 * screen has nothing to show and must not say «пусто»: a skeleton while the read goes, the error with «Повторить» when it failed or
 * did not answer for `actionTimeoutMs`. The rule — `firstLoadRule.ts`.
 */
import { useEffect, useReducer, useRef } from "react";
import { motion } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { firstLoadRecords, firstLoadState } from "./firstLoadRule";
import { useSkeleton } from "./skeleton";
import type { SkeletonPhase } from "./skeletonRules";

export type LoadPhase = SkeletonPhase | "failed";

/** what stands in the content's place; `retry` reads the company again. `preview` — a showcase frame: always the content */
export function useFirstLoad(preview?: boolean): { phase: LoadPhase; retry: () => Promise<unknown> } {
  const { mode, online, syncError, db, refresh } = useStore();
  const since = useRef<number | null>(null);
  const [, again] = useReducer((n: number) => n + 1, 0);
  const s = { mode, online, failed: !!syncError, company: !!db.company, records: firstLoadRecords(db), timeoutMs: motion.actionTimeoutMs };
  // the clock of this waiting starts when the screen first has nothing to show
  if (preview || firstLoadState({ ...s, online: true, failed: false, waitedMs: 0 }) === "none") since.current = null;
  else since.current ??= Date.now();
  const state = since.current === null ? "none" : firstLoadState({ ...s, waitedMs: Date.now() - since.current });
  useEffect(() => {
    if (state !== "waiting" || since.current === null) return;
    const id = setTimeout(again, Math.max(0, since.current + motion.actionTimeoutMs - Date.now()));
    return () => clearTimeout(id);
  }, [state]);
  const phase = useSkeleton(state === "waiting");
  return { phase: phase === "content" && state === "failed" ? "failed" : phase, retry: refresh };
}
