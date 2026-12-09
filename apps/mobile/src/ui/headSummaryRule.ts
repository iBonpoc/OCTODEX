/**
 * HeadSummary's rule (DS §12.13 часть 4, #4015; founder #4020 «кнопки парой»): the key figure ONCE, its quiet line, and the step
 * buttons — the second on the left, the main (filled) on the right, one button the whole width (`ButtonPair` keeps that order).
 * One yellow on the screen (#4018 talk, DS §1): when the screen already has its own filled button lower down (the signature's
 * «Подтвердить подпись»), the head's main is quiet — `secondary`.
 * Nothing to show (no figure, no step) — no card at all.
 */
export type SummaryStep = { label: string; onPress: () => void; testID: string; icon?: string };

export function headSummaryParts(p: { figure?: string; main?: SummaryStep | null; second?: SummaryStep | null; filledBelow?: boolean }): {
  shown: boolean;
  figure: boolean;
  steps: "none" | "one" | "pair";
  mainVariant: "primary" | "secondary";
} {
  const steps = p.main ? (p.second ? "pair" : "one") : "none";
  return { shown: !!p.figure || steps !== "none", figure: !!p.figure, steps, mainVariant: p.filledBelow ? "secondary" : "primary" };
}

/** the figure is a sum without its cents on a button: the button says only the step («Принять оплату», not «· $1,840.00») */
export const stepWords = (label: string) => label.replace(/\s*·\s*[$€£][\d,.\s]+$/, "").trim();
