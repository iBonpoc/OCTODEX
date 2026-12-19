/**
 * #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS §7.4 «Загрузка», Н-49): a `Button` whose work is still going. No React here
 * (test/buttonBusy.test.ts); the component — ./controls.tsx `Button`.
 *
 * The press returns a Promise of work (`waits`) or the screen says `loading`: for `motion.spinnerDelayMs` the words stay (a quick
 * answer does not flash) but a second press is not taken; then a spinner in the words' place, the button keeps its width. The
 * button is never pressable while the work goes — not after `actionTimeoutMs` either (then its words read «Ждём ответа сервера»
 * beside the spinner): a second press would do the work twice (a
 * second text to the client, a second record; design / crm review of PR-3). When the work ends — done or refused — the words are
 * back; a refusal is told next to the button by the screen (a toast 12.4 with «Повторить», DS §15.2), never on the button itself.
 */
import { motion } from "@octo/design-tokens";

export type ButtonPhase = "idle" | "wait" | "spinner" | "slow";

/**
 * where the button stands: the work goes since `elapsedMs`, or nothing goes. «slow» — no answer for `actionTimeoutMs` (10 s): the
 * spinner stays and the words say so («Ждём ответа сервера»), the button is still not pressable — the person is told, not locked
 * out in silence, and the work is never started twice (design review 2 of PR-3)
 */
export function buttonPhase(p: { busy: boolean; elapsedMs: number }): ButtonPhase {
  if (!p.busy) return "idle";
  if (p.elapsedMs < motion.spinnerDelayMs) return "wait";
  return p.elapsedMs < motion.actionTimeoutMs ? "spinner" : "slow";
}

/** the words are hidden under the spinner (it stands in their place); after 10 s the spinner stands beside «Ждём ответа сервера» */
export const buttonSlow = (phase: ButtonPhase): boolean => phase === "slow";

/** a press is taken only when nothing goes */
export const buttonPressable = (phase: ButtonPhase): boolean => phase === "idle";

/** the spinner stands in the words' place (the words stay laid out, unseen — the width never jumps) */
export const buttonSpinner = (phase: ButtonPhase): boolean => phase === "spinner" || phase === "slow";

/** a press's result is a Promise: the button follows it (a plain `void` press is over at once) */
export const isPending = (r: unknown): r is Promise<unknown> => !!r && typeof (r as { then?: unknown }).then === "function";
