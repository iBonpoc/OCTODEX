/**
 * #4495 (founder 16.12: the estimate's lines «каша, не читается» → each line its own card that opens): the pure rules of the client's
 * estimate view (EstimateView) — what the shut card says, what opens, and the totals said once. No react-native (vitest).
 */
import type { ClientRow } from "../clientLayout";

/**
 * A line's name as the shut card shows it and the rest for the open one: a name written «title · property · property» (a module's part,
 * a price-list item it made — «5″ K-Style Part · Aluminum · 0.027″ · White») shows its title; the properties open under it with the
 * line's description. The « · » (a middle dot between spaces) is not on a keyboard: a name typed by hand keeps it whole.
 */
export function lineTitleParts(name: string): { title: string; props?: string } {
  const at = name.indexOf(" · ");
  if (at <= 0) return { title: name };
  const props = name.slice(at + 3).trim();
  return props ? { title: name.slice(0, at).trim(), props } : { title: name.slice(0, at).trim() };
}

/**
 * #4370 п.2 (founder 13.12: «описание/спецификация материалов — то, что в скобках»; leader's call 17.12 «А»): a line printed in ONE line
 * (the estimate's PDF, the change order's PDF) — a module's name «title · property · property» reads «title (property, property)». The data
 * keep « · » (the cards of #4495 part the title by it, a price-list item made by the module is known by it); a name without « · » — a
 * name typed by hand, brackets or not — is as typed.
 */
export function lineTitleInline(name: string): string {
  const { title, props } = lineTitleParts(name);
  return props ? `${title} (${props.split(" · ").map((x) => x.trim()).filter(Boolean).join(", ")})` : name;
}

/** the open card's «Детали»: the name's properties, then the description — none, when neither */
export function lineDetails(name: string, description?: string): string | undefined {
  const parts = [lineTitleParts(name).props, description?.trim()].filter(Boolean);
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * The totals said once (crm/design review #4495: «$3,247.00» stood three times in a row): a section's subtotal only when there are
 * other sections or lines beside it (one section — its subtotal is the sum); the «Сумма» line only with a discount or a tax between it
 * and the total.
 */
export function totalsShown(rows: readonly ClientRow[], tot: { discount: number; tax: number }): { subtotals: boolean; sum: boolean } {
  const subs = rows.filter((r) => r.type === "subtotal").length;
  const loose = rows.some((r) => r.type === "other" || r.type === "group");
  return { subtotals: subs > 1 || (subs === 1 && loose), sum: !!tot.discount || !!tot.tax };
}
