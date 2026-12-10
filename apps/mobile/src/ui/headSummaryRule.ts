/**
 * HeadSummary's rule (DS §12.13 часть 4, #4015; founder #4020 «кнопки парой»): the key figure ONCE, its quiet line, and the step
 * buttons — the second on the left, the main (filled) on the right, one button the whole width (`ButtonPair` keeps that order).
 * One yellow on the screen (#4018 talk, DS §1): when the screen already has its own filled button lower down (the signature's
 * «Подтвердить подпись»), the head's main is quiet — `secondary`.
 * Nothing to show (no figure, no step) — no card at all. Only the step (no figure: the technician on a job, #4015 PR 6 design and crm
 * review) — no card either: a card round one button read as an unfinished one; the step stands as it is (`plate` false).
 */
export type SummaryStep = { label: string; onPress: () => void; testID: string; icon?: string };

export function headSummaryParts(p: { figure?: string; main?: SummaryStep | null; second?: SummaryStep | null; filledBelow?: boolean }): {
  shown: boolean;
  figure: boolean;
  /** the card under it — only with the figure */
  plate: boolean;
  steps: "none" | "one" | "pair";
  mainVariant: "primary" | "secondary";
} {
  const steps = p.main ? (p.second ? "pair" : "one") : "none";
  return { shown: !!p.figure || steps !== "none", figure: !!p.figure, plate: !!p.figure, steps, mainVariant: p.filledBelow ? "secondary" : "primary" };
}

/** the figure is a sum without its cents on a button: the button says only the step («Принять оплату», not «· $1,840.00») */
export const stepWords = (label: string) => label.replace(/\s*·\s*[$€£][\d,.\s]+$/, "").trim();
