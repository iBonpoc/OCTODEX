import { shortAddress } from "./shortAddress";

/**
 * #4822 п.5 (founder 19.12: «раздутая шапка»): the estimate's big title says the work and the SHORT address — «Roof repair · 6121 Glade Ave»,
 * not «…, Woodland Hills, CA 91367, CA 91367»; the full address is in «Связано → Адрес». The stored title is never rewritten (data):
 * where it carries the property's street, the shown one ends right after the street. A title without the street stays as it is.
 */
export function estimateHeadTitle(title: string, place?: { address?: string | null; city?: string | null } | null): string {
  const street = (shortAddress(place?.address, null) ?? "").split(",")[0].trim();
  if (!title || street.length < 3) return title;
  const at = title.toLowerCase().indexOf(street.toLowerCase());
  if (at < 0) return title;
  return title.slice(0, at + street.length).trim();
}
