/**
 * DS §1.1 П2 (#5205): one filled button on a screen. On the client's page each unpaid invoice has its pay button — the filled one is
 * the invoice due earliest (the most overdue one); without a date — last; a tie keeps the list's order.
 */
export function payFirstId<T extends { id: string; dueDate?: string }>(invoices: T[], asks: (inv: T) => boolean): string | undefined {
  const key = (x: T) => x.dueDate || "9999";
  return invoices.filter(asks).reduce<T | undefined>((best, x) => (!best || key(x) < key(best) ? x : best), undefined)?.id;
}
