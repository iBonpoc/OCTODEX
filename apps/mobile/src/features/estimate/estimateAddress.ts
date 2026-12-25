import type { BillingAddress, Property } from "@/data/types";
import { clientListAddress } from "@/features/clientListAddress";
import { shortAddress } from "@/features/shortAddress";

/**
 * #4684 («Мост №4», iPhone 18.12): the address of an estimate's contact row and its «Маршрут» — the estimate's own property
 * (a drawing's estimate: where the drawing was made; a client with two houses: the one the work is on), else the client's as
 * before (billing, then the first property). The client's billing sent the crew to the wrong house.
 */
export function estimateAddress(
  property: Pick<Property, "address" | "city"> | undefined,
  billing: BillingAddress | undefined,
  props: readonly Pick<Property, "address" | "city">[],
  more: (n: number) => string,
): string | undefined {
  if (property?.address || property?.city) return shortAddress(property.address, property.city);
  // #5331: its property is there but has no address yet — none, never the way to another house of the client
  if (property) return undefined;
  return clientListAddress(billing, props, more);
}
