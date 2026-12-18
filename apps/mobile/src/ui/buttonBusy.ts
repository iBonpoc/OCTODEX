/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS §7.4 «Загрузка», Н-49): a `Button` whose press is still going. No React here
 * (test/buttonBusy.test.ts); the component — ./controls.tsx `Button`.
 *
 * The press returns a Promise (or the screen says `loading`): for `motion.spinnerDelayMs` nothing changes (a quick save does not
 * flash) but a second press is not taken; then a spinner in the words' place, the button keeps its width; after
 * `motion.actionTimeoutMs` with no answer — or when the Promise fails — the words read «Нет ответа · Повторить» and a press
 * repeats the same action. The phases are the main step's own (`loadPhase`, ./mainStepRules.ts): one clock for both.
 */
import { loadPhase, type LoadPhase } from "./mainStepRules";

export type ButtonPhase = LoadPhase;

/** where the button stands: `busy` — the press is going (since `elapsedMs`), `failed` — the last press failed and nothing goes now */
export function buttonPhase(p: { busy: boolean; elapsedMs: number; failed: boolean }): ButtonPhase {
  if (p.busy) return loadPhase(true, p.elapsedMs);
  return p.failed ? "failed" : "idle";
}

/** a press is taken: before the press and after it failed (the press repeats); never while it goes */
export const buttonPressable = (phase: ButtonPhase): boolean => phase === "idle" || phase === "failed";

/** the spinner stands in the words' place (the words stay laid out, unseen — the width never jumps) */
export const buttonSpinner = (phase: ButtonPhase): boolean => phase === "spinner";

/** what the button reads: its own words, or «Нет ответа · Повторить» once the press failed or took too long */
export function buttonWords(phase: ButtonPhase, label: string, failed: string): string {
  return phase === "failed" ? failed : label;
}

/** a press's result is a Promise: the button follows it (a plain `void` press is over at once) */
export const isPending = (r: unknown): r is Promise<unknown> => !!r && typeof (r as { then?: unknown }).then === "function";
