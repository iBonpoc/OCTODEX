/**
 * «Проверить» on the screen «Thumbtack» (#5663, docs/specs/34 §3е): pure rules. First GoRix is asked whether it is ready (`selfAnswer`: nothing is written by
 * it), then the person sends a signal from Thumbtack's page and comes back. What came is only a signal newer than the last one before the check, by the
 * link that is checked; «no signal» is said a minute after the COMING BACK (choosing the business there takes time), and the waiting goes on after it.
 */
import { cameSince, latestSignal } from "./thumbtack";
import type { IntakeSignal } from "./intakeSettings";

/** this long after the person came back from Thumbtack without a signal — what to look at there */
export const CHECK_WAIT_MS = 60_000;

/** ready; off — switched off; gone — no such link for this person; down — no connection, or GoRix did not answer */
export type SelfAnswer = "ready" | "off" | "gone" | "down";
/** the answer of …/lead-intake/check. «Not found» only in the function's own words: a 404 of anything else on the way is no answer */
export function selfAnswer(status: number, body: unknown): SelfAnswer {
  const b = (body ?? {}) as { ok?: unknown; state?: unknown; code?: unknown };
  if (status === 200 && b.ok === true && (b.state === "ready" || b.state === "off")) return b.state;
  return status === 404 && b.code === "not_found" ? "gone" : "down";
}

export interface Check {
  /** the way in that is checked */
  id: string;
  /** its newest signal when the check began, as the server had it then */
  baseline?: string;
  /** when Thumbtack was opened from here (ms); none — not yet */
  openedAt?: number;
  /** when the person last came back after that; none — still there */
  backAt?: number;
}
export const startCheck = (id: string, signals: readonly IntakeSignal[]): Check => ({ id, baseline: latestSignal(signals, [id])?.at });
/** the app is in front again: the minute starts anew, and only once Thumbtack was opened */
export const cameBack = (c: Check, at: number): Check => (c.openedAt ? { ...c, backAt: at } : c);

/** `askedAt` — when the server was last asked and did answer: with no connection «no signal» is not known, so not said */
export const checkStep = (c: Check, askedAt: number): "ready" | "wait" | "none" =>
  !c.openedAt ? "ready" : c.backAt && askedAt - c.backAt >= CHECK_WAIT_MS ? "none" : "wait";

/** the signal this check waited for: by the checked link itself (not by the one before it), newer than the baseline, and understood */
export function checkCame(c: Check, signals: readonly IntakeSignal[]): IntakeSignal | undefined {
  const s = latestSignal(signals.filter((x) => x.kind !== "unknown" && !x.byOldLink), [c.id]);
  return cameSince(s, c.baseline) ? s : undefined;
}
