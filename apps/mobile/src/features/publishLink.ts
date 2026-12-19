/**
 * #4828: the order of «make the estimate's link live on the server» when the «Send» sheet opens — pure, the store gives the steps.
 *   demo — a local token at once (offline switch honoured: «Проверка: режим без сети»);
 *   cloud, no network — `offline`; an estimate change of the person stuck in the queue (the server answers with an error) — `stuck`
 *   at once, waiting would only waste 12 s; else the estimate's own changes leave their «Отменить» window (`release`), the call waits
 *   until they are on the server (`waitMs`), then asks the server (`rpc`, which has its own timeout).
 * Unit: test/publishLink.test.ts.
 */
import type { PublishLink } from "@/cloud/estimateLink";

export interface PublishDeps {
  cloud: boolean;
  online: () => boolean;
  localToken: () => string;
  release: () => void;
  /** the estimate's own changes still waiting: how many, and whether one is stuck */
  waiting: () => { count: number; stuck: boolean };
  nudge: () => void;
  rpc: () => Promise<PublishLink>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  waitMs: number;
}

export async function publishFlow(d: PublishDeps): Promise<PublishLink> {
  if (!d.online()) return { ok: false, reason: "offline" };
  if (!d.cloud) return { ok: true, token: d.localToken() };
  if (d.waiting().stuck) return { ok: false, reason: "stuck" };
  d.release();
  const until = d.now() + d.waitMs;
  for (;;) {
    const w = d.waiting();
    if (w.count === 0) break;
    if (w.stuck) return { ok: false, reason: "stuck" };
    if (d.now() > until) return { ok: false, reason: "slow" };
    d.nudge();
    await d.sleep(300);
  }
  return d.rpc();
}
