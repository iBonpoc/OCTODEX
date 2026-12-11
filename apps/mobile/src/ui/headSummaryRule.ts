/**
 * HeadSummary's rule (DS §12.13 часть 4, #4015; founder #4020 «кнопки парой»): the key figure ONCE, its quiet line, and the step
 * buttons — the second on the left, the main (filled) on the right, one button the whole width (`ButtonPair` keeps that order).
 * One yellow on the screen (#4018 talk, DS §1): when the screen already has its own filled button lower down (the signature's
 * «Подтвердить подпись»), the head's main is quiet — `secondary`.
 * Nothing to show (no figure, no step) — no card at all. Only the step (no figure: the technician on a job, #4015 PR 6 design and crm
 * review) — no card either: a card round one button read as an unfinished one; the step stands as it is (`plate` false).
 */
export type SummaryStep = { label: string; onPress: () => void; testID: string; icon?: string; disabled?: boolean; outline?: boolean };

/**
 * #4015 PR 7б (the visit): a step not yet possible stands greyed (`disabled`, «Подписать» before the work); an outline main
 * (`main.outline`: the visit's «Работа» while photos are due) is quiet — `secondary` — and with a second the pair is two equals
 * (`equal`: the reading order stays, DS §7.4). The note square (`HeadSummary square`) stands at the row's end; it makes no card.
 */

export function headSummaryParts(p: { figure?: string; main?: SummaryStep | null; second?: SummaryStep | null; filledBelow?: boolean; square?: boolean }): {
  shown: boolean;
  figure: boolean;
  /** the card under it — only with the figure */
  plate: boolean;
  steps: "none" | "one" | "pair";
  mainVariant: "primary" | "secondary";
  /** two equal ones (an outline main beside a second) — `ButtonPair equal` */
  equal: boolean;
} {
  const steps = p.main ? (p.second ? "pair" : "one") : "none";
  // #4093 п.б: the square alone (the document's «PDF» when no step is left — a signed, scheduled estimate; a paid invoice) still stands
  return { shown: !!p.figure || steps !== "none" || !!p.square, figure: !!p.figure, plate: !!p.figure, steps, mainVariant: p.filledBelow || p.main?.outline ? "secondary" : "primary", equal: !!p.main?.outline && steps === "pair" };
}

/** the figure is a sum without its cents on a button: the button says only the step («Принять оплату», not «· $1,840.00») */
export const stepWords = (label: string) => label.replace(/\s*·\s*[$€£][\d,.\s]+$/, "").trim();

/**
 * #4114 п.2 (DS §12.13.0 ч.4, design-review 10.12): from 820 (`wide`) a step without the sum's card is not wider than a form
 * (`formMax`), on the left edge; inside the card the card bounds the row; on the phone — the whole width (`undefined`).
 */
export function summaryPairMax(o: { wide: boolean; plate: boolean; formMax: number }): number | undefined {
  return o.wide && !o.plate ? o.formMax : undefined;
}
