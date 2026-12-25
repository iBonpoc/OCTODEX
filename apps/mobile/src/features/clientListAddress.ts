import type { BillingAddress, Property } from "@/data/types";
import { shortAddress } from "./shortAddress";

/**
 * Which address a client's row in the list shows (founder 27.11, #3033: «адрес… в приоритете, если это адрес для выставления счетов.
 * Если… нет и у нас одна недвижимость, то адрес одной недвижимости»):
 * (а) the billing address, when the client has one;
 * (б) else one property — its address (then the billing address is the same one);
 * (в) several properties and no billing address — the main one: the first by creation (founder #3038: «адрес показываем один»);
 * nothing — no line (never «—»). The street and the town, without the state and the ZIP (shortAddress).
 */
export function clientListAddress(
  billing: BillingAddress | undefined,
  props: readonly Pick<Property, "address" | "city">[],
  more: (n: number) => string,
): string | undefined {
  if (billing?.line1 || billing?.city) return shortAddress(billing.line1, billing.city);
  // #5331: a place without an address yet is passed over
  const first = props.find((p) => p.address || p.city);
  if (!first) return undefined;
  void more;
  return shortAddress(first.address, first.city);
}
