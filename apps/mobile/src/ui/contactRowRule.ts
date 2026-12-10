import { contactActions, type Contact, type ContactAction, type OS } from "./listCardLayout";

/**
 * ContactRow's rule (DS §12.13 часть 3, #4015; CRM review): the contact line of the head — the person, and on the right the ways to
 * reach them, in the one order call · SMS · route (`contactActions`; e-mail is not in the head — it is in «⋯»).
 * - `document` (invoice, estimate, receipt…): call and SMS; route only when the screen asks (`route`) — a job's address;
 *   no phone — no call/SMS circles (nothing to press), the row still opens the person.
 * - `person` (client, lead, visit): call, SMS and route when there is an address; no phone — one quiet circle «Добавить телефон».
 */
export type ContactRowKind = "document" | "person";

export function contactRowActions(c: Contact, os: OS, o: { kind: ContactRowKind; route?: boolean }): { actions: ContactAction[]; addPhone: boolean } {
  const all = contactActions(c, os).filter((a) => a.kind !== "email");
  const withRoute = o.kind === "person" || !!o.route;
  const actions = all.filter((a) => a.kind !== "map" || withRoute);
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
