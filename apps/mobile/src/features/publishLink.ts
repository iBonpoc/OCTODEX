/**
 * #4828: the order of «make the estimate's link live on the server» when the «Send» sheet opens — pure, the store gives the steps.
 *   demo — a local token at once (offline switch honoured: «Проверка: режим без сети»);
 *   cloud, no network — `offline`; an estimate change of the person stuck in the queue (the server answers with an error) — `stuck`
 *   at once, waiting would only waste 12 s; else the estimate's own changes leave their «Отменить» window (`release`), the call waits
 *   until they are on the server (`waitMs`) — refused there, `changed` (#5505) — then asks the server (`rpc`, which has its own timeout).
 * Unit: test/publishLink.test.ts.
 */
import type { PublishLink } from "@/cloud/estimateLink";

export interface PublishDeps<R = never> {
  cloud: boolean;
  online: () => boolean;
  localToken: () => string;
  release: () => void;
  /** the estimate's own changes still waiting: how many, and whether one is stuck */
  waiting: () => { count: number; stuck: boolean };
  /** #5505: the estimate on the screen is not the server's: `card` — the person chooses first, `unread` — it is being read,
   *  `queue` — its save is on the way */
  hold?: () => "card" | "unread" | "queue" | null;
  nudge: () => void;
  rpc: () => Promise<PublishLink | R>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  waitMs: number;
}

/** `R` — the answers of another link's call beside these (#5330: the signed copy's) */
export async function publishFlow<R = never>(d: PublishDeps<R>): Promise<PublishLink | R> {
  if (!d.online()) return { ok: false, reason: "offline" };
  if (!d.cloud) return { ok: true, token: d.localToken() };
  if (d.hold?.() === "card") return { ok: false, reason: "changed" };
  if (d.waiting().stuck) return { ok: false, reason: "stuck" };
  d.release();
  const until = d.now() + d.waitMs;
  for (;;) {
    const w = d.waiting();
    // a save refused while we waited: the link would open the version there, under the sum the person sees here
    const h = d.hold?.() ?? null;
    if (h === "card") return { ok: false, reason: "changed" };
    if (w.count === 0 && !h) break;
    if (w.stuck) return { ok: false, reason: "stuck" };
    if (d.now() > until) return { ok: false, reason: "slow" };
    d.nudge();
    await d.sleep(300);
  }
  return d.rpc();
}
