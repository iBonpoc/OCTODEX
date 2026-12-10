/**
 * The name in the drawing's header (#4095, founder #4092: «там должен быть… или адрес, или имя клиента. Если нет ни адреса, ни имени,
 * то… кнопка привязать к лиду или к клиенту»; spec 33 П45). One rule, no React — a unit test reads it:
 * - linked to a lead (first, as before): its name (a lead is known by the person — specs 215, 147), else its address (the street,
 *   else the city), else the address it is linked to — it opens the lead;
 * - linked to a client's address: the street, else the city (`propertyTitle`, #4083), else the client's name — it opens the address;
 * - nothing to show (not linked, or the link is empty or gone) — the button that links it (LinkSheet).
 * Never an empty pin.
 * `say` (#4112, design-reviewer of #4111): what a screen reader says before the words — a lead and a client without an address are both
 * a name, so the words tell them apart («Лид: …» / «Клиент: …»; an address — «Адрес: …»). No icon before the name (#4112, design-reviewer:
 * a person icon said nothing — a lead and a client had the same — and took the 20 px the name was cut by at 390).
 */
import { propertyTitle } from "@/features/properties";
import type { Customer, Lead, Property } from "@/data/types";

export type HeadTitle =
  | { kind: "place"; label: string; href: string; say: "client" | "address" }
  | { kind: "lead"; label: string; href: string; say: "lead" }
  | { kind: "link" };

const clean = (s: string | undefined | null) => (s ?? "").trim();

export function headTitle(d: { lead?: Pick<Lead, "id" | "name" | "address" | "city"> | null; place?: Property | null; client?: Pick<Customer, "id" | "name"> | null }): HeadTitle {
  const placeAt = d.place ? clean(propertyTitle(d.place)) : "";
  // a lead first (as before #4095): its name, else its address, else the address it is linked to — the lead opens
  if (d.lead) {
    const who = clean(d.lead.name);
    if (who) return { kind: "lead", label: who, href: `/lead/${d.lead.id}`, say: "lead" };
    const where = clean(d.lead.address) || clean(d.lead.city) || placeAt;
    if (where) return { kind: "lead", label: where, href: `/lead/${d.lead.id}`, say: "lead" };
  }
  if (d.place) {
    if (placeAt) return { kind: "place", label: placeAt, href: `/property/${d.place.id}`, say: "address" };
    const who = clean(d.client?.name);
    if (who) return { kind: "place", label: who, href: `/property/${d.place.id}`, say: "client" };
  }
  return { kind: "link" };
}
