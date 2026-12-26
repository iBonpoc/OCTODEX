/**
 * «Напомнить всем · N» (#5374): the overdue invoices one by one — the phone's SMS / mail opens with the text («Отправили?») or its dialer
 * («Дозвонились?»), and only «Да» records the reminder. The list is fixed at the start, so a record made on the way never moves «k из N». Pure; the sheet is
 * RemindQueueSheet. Unit: test/remindQueue.test.ts.
 */
export type RemindChannel = "sms" | "email" | "call";

export type RemindRun = {
  readonly ids: readonly string[];
  /** where the run stands in `ids`; `ids.length` — the end */
  i: number;
  /** how many were confirmed: sent or reached by phone */
  sent: number;
  /** the SMS / mail window or the dialer of this invoice opened — the question */
  asked: RemindChannel | null;
};

export const startRun = (ids: readonly string[]): RemindRun => ({ ids: [...ids], i: 0, sent: 0, asked: null });

const next = (run: RemindRun, sent = run.sent): RemindRun => ({ ...run, i: run.i + 1, sent, asked: null });

/** passes over what has nothing to remind about by now (paid, voided, reminded today); a question already asked stays — that message has been
 *  opened — while the invoice is in the list (`there`); voided meanwhile, there is nothing to record it on */
export function settle(run: RemindRun, eligible: (id: string) => boolean, there: (id: string) => boolean = () => true): RemindRun {
  if (run.asked && there(run.ids[run.i]!)) return run;
  let i = run.i;
  while (i < run.ids.length && !eligible(run.ids[i]!)) i++;
  return i === run.i ? run : { ...run, i, asked: null };
}

/** the window of `id` opened; a late answer about another place of the run is ignored */
export const opened = (run: RemindRun, id: string, channel: RemindChannel): RemindRun =>
  run.ids[run.i] === id && !run.asked ? { ...run, asked: channel } : run;

/** «Да» — `mark` is what to record, then the next one; «Нет» — nothing, back to the same one */
export function answer(run: RemindRun, yes: boolean): { run: RemindRun; mark?: { id: string; channel: RemindChannel } } {
  const id = run.ids[run.i];
  if (!run.asked || id === undefined) return { run };
  if (!yes) return { run: { ...run, asked: null } };
  return { run: next(run, run.sent + 1), mark: { id, channel: run.asked } };
}

/** «Пропустить» */
export const skip = (run: RemindRun): RemindRun => (run.asked || run.i >= run.ids.length ? run : next(run));
