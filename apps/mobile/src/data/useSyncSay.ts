import { useEffect, useState } from "react";
import { badgeState, overdueAt, type BadgeState } from "./syncLink";
import { useStore } from "./store";

/**
 * What the app says about sending, for every place that says it (#5509; the rule — syncLink.badgeState): the line over the tab bar, the chip,
 * «Главная», «Ещё». It comes by itself when a change has waited too long: a timer to that moment, nothing else has to draw the screen again.
 */
export function useSyncSay(): { state: BadgeState; queued: number; stuck: number } {
  const { online, link, queue, stuckOps, queueMovedAt } = useStore();
  const [tick, again] = useState(0);
  const now = Date.now();
  const at = overdueAt(queue, now, queueMovedAt);
  const overdue = at !== null && at <= now;
  // the moment as a value: the same queue drawn again does not start the wait anew
  const wait = overdue ? null : at;
  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => again((n) => n + 1), Math.max(0, wait - Date.now()));
    return () => clearTimeout(timer);
    // `tick`: a timer that came a moment early waits the rest
  }, [wait, tick]);
  return { state: badgeState(online, link, queue.length, stuckOps.length, overdue), queued: queue.length, stuck: stuckOps.length };
}
