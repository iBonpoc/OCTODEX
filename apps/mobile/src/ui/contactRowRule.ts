import { contactActions, type Contact, type ContactAction, type OS } from "./listCardLayout";

/**
 * ContactRow's rule (DS §12.13 часть 3, #4015; CRM review): the contact line of the head — the person, and on the right the ways to
 * reach them, in the one order call · SMS · route (`contactActions`; e-mail is not in the head — it is in «⋯»).
 * - `document` (invoice, estimate, receipt…): call · SMS · route — the route whenever there is an address (#4259, founder via #4093:
 *   «на экране — только значки» ☎ · SMS · маршрут on all six object screens; was only when the screen asked, `route`); no phone — no
 *   call/SMS circles (the route stays), the row still opens the person.
 * - `person` (client, lead, visit): call, SMS and route when there is an address; no phone — one quiet circle «Добавить телефон».
 */
export type ContactRowKind = "document" | "person";

export function contactRowActions(c: Contact, os: OS, o: { kind: ContactRowKind; route?: boolean; mail?: boolean }): { actions: ContactAction[]; addPhone: boolean } {
  // #4259 PR6 (crm review): `mail` — a person with no phone keeps the mail circle (a lead from a form often has only the mail)
  const noPhone = !contactActions(c, os).some((a) => a.kind === "call");
  const all = contactActions(c, os).filter((a) => a.kind !== "email" || (o.mail && noPhone));
  // #4259: the route circle on every object screen when there is an address; `route: false` — a screen that has no place
  // the mail where the phone would be: before the route
  const actions = [...all.filter((a) => a.kind === "email"), ...all.filter((a) => a.kind !== "email" && (a.kind !== "map" || o.route !== false))];
  const hasPhone = actions.some((a) => a.kind === "call");
  return { actions, addPhone: o.kind === "person" && !hasPhone };
}

/**
 * A press on a circle of the row (#4015 PR 6): the screen that writes the contact down (a job: the call's outcome sheet, the SMS in
 * the client's language through the messages sheet) takes it (`onContact`); without it the row opens the phone's own app (`open`) —
 * the invoice and the estimate as before. As `ListCard onContact`.
 */
export function contactPress(a: ContactAction, open: (a: ContactAction) => void, onContact?: (a: ContactAction) => void): void {
  if (onContact) onContact(a);
  else open(a);
}

/** a unit of the address — kept in the street line: «Apt 4», «Unit B», «Ste 200», «# 12», «кв. 5», «apto 3», «piso 2», «depto B» */
// the end of the word by a space, a dot or the end (`\b` knows only Latin letters: «офис Б» would not match)
const UNIT = /^(apt|apartment|unit|ste|suite|fl|floor|bldg|building|room|rm|#|кв|квартира|офис|оф|apto|apartamento|depto|departamento|piso|oficina|local)(?=[\s.]|$)/i;
/** the state and the ZIP at the end: «CA», «CA 90405», «90405», «90405-1234» */
const STATE_ZIP = /^([A-Z]{2}(\s+\d{5}(-\d{4})?)?|\d{5}(-\d{4})?)$/;

/**
 * The street of a client's row (`ContactRow`, DS §8 «Адрес в строке», #4102 п.1; design- and crm-reviewer 10.12): only the street —
 * the place is known by its number and street, the town is not cut in place of it («2207 Ocean …, Santa Monica» lost the street).
 * Off the end come the ZIP / the state, then the last part when it is the town: no digit in it and not a unit. The first part (the
 * street) always stays; a unit stays in the line («2207 Ocean Park Blvd, Apt 4»). The full address with the town stays in the
 * document's body and the PDF.
 */
export function contactStreet(address?: string | null): string | undefined {
  const parts = (address ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  while (parts.length > 1 && STATE_ZIP.test(parts[parts.length - 1])) parts.pop();
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (!/\d/.test(last) && !UNIT.test(last)) parts.pop();
  }
  return parts.join(", ") || undefined;
}
