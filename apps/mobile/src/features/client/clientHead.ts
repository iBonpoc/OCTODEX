/**
 * The client's head on the one system (DS §12.13.0, #4015 PR 8): what parts 3 and 4 hold.
 * Part 3 — the contact row: the name is already big, so the row says the phone (else the mail, else the street) and the street under
 * it; the circles ☎ · SMS · route come from `contactRowRule`. Part 4 — the summary: the sum only when the client owes and the viewer
 * may see money («Должен $1,840», whole dollars — an overview, rule 31); no debt — the step stands alone, without a card.
 * Pure: the screen passes the facts in. Test: `test/clientHead.test.ts`.
 */
export function clientHeadFigure(owesCents: number, seeMoney: boolean): number | undefined {
  return seeMoney && owesCents > 0 ? owesCents : undefined;
}

export function clientContactLine(p: { phone?: string; email?: string; address?: string }): { title: string; subtitle?: string } | null {
  const title = p.phone || p.email || p.address;
  if (!title) return null;
  return { title, subtitle: title === p.address ? undefined : p.address || undefined };
}
