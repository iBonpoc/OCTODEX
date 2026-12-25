/**
 * #4557 (founder 17.12, #4556 «Да добавить»; DS §14.6 «Потянуть, чтобы обновить», §16 7.6): what the lists' pull to refresh does — pure,
 * no react-native (vitest). The hook and the indicator — `pullRefresh.ts` and `Screen` (`onRefresh`).
 * - cloud and online — my waiting changes go first (the store's `syncNow`), then the server is read now (the store's `refresh`, the same as
 *   its 30 s poll): what I changed is not shown back as the server's older copy;
 * - no network — a short toast; what is on the screen stays (rule 6: the phone's copy is shown);
 * - the demo — the gesture is there and reads nothing (no server): the indicator stays `motion.durSlow`, so the pull is seen to answer.
 */
export type PullRefreshPlan = "demo" | "offline" | "read";

/** what a pull does now */
export function pullRefreshPlan(x: { mode: "demo" | "cloud"; online: boolean }): PullRefreshPlan {
  if (x.mode !== "cloud") return "demo";
  return x.online ? "read" : "offline";
}

/** runs a pull: sends my waiting changes, then reads the server (awaited — the indicator spins until the answer), or says there is no network */
export async function runPullRefresh(
  plan: PullRefreshPlan,
  io: { send: () => Promise<void>; refresh: () => Promise<unknown>; offline: () => void; wait: () => Promise<void> },
): Promise<void> {
  if (plan === "read") {
    try {
      await io.send();
    } catch {
      // a change the server did not take stays in the queue (its own line says so); the read still goes
    }
    try {
      await io.refresh();
    } catch {
      // the store says its own errors (the queue line); the pull only stops spinning
    }
    return;
  }
  if (plan === "offline") return io.offline();
  await io.wait();
}
