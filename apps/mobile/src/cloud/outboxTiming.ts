/**
 * An op waits on the phone while its toast still offers «Отменить» (rule 5), plus a margin: the toast closes after
 * `toastUndoMs`, the op leaves only after that, so «Отменить» never returns something the server already has
 * (e.g. a cancelled visit, docs/specs/03 §4.1). Undo inside the window simply drops the op from the outbox.
 * An op marked `now` has no window (#5509): nothing takes it back out of the queue — a change of the measuring canvas has no «Вернуть»
 * toast (its «Назад» draws the old line again, a change of its own). Marked where it is made; without the mark an op waits.
 * Pure — test/outbox.test.ts.
 */
import { motion } from "@octo/design-tokens";

export const SEND_AFTER_MS = motion.toastUndoMs + 1000;
export const readyToSend = (item: { at: string; now?: true }, now: number) => item.now === true || now - new Date(item.at).getTime() >= SEND_AFTER_MS;
