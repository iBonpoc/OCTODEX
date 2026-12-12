/**
 * The one «⌄» panel of every object screen (#4259; founder via #4093, page Ls55CPXRbt1pbkasoNdfjG; DS §12.13.0 «Что в «⌄»»): the same
 * four groups on all six screens, in one order — Контакты (all the people's phones and mail) · Адреса (the object's places, each with
 * its route) · Связано (client → lead → estimate → job → invoice) · Сведения (by kind: the estimate's «действует до», the job's type…).
 * Never in it: the name and the status (the head says them), the step and the sums. An empty group is not drawn; nothing at all — no
 * «⌄». Pure — test `test/objectFold.test.ts`.
 */
import type { Person } from "@/data/types";

export type FoldPhone = { key: string; number: string; label: string; sms: boolean; who: string; personId?: string };
export type FoldPerson = { key: string; name: string; role: string; phones: FoldPhone[]; email?: string };

/**
 * The people as the panel's rows: the main person first — each phone its own row (call; SMS only to a mobile), then the mail; the
 * other people one row each (the name, the role and the first phone). Empty numbers and mails left out.
 */
export function foldPeople(people: Person[], fallbackName: string): { phones: FoldPhone[]; email?: string; others: FoldPerson[] } {
  const [me, ...rest] = people;
  const phones = (me?.phones ?? []).filter((p) => p.number.trim()).map((p, i) => ({ key: `ph${i}`, number: p.number, label: p.label, sms: p.label === "mobile", who: me?.name || fallbackName, personId: me?.id }));
  const email = me?.emails.find((e) => e.address.trim())?.address;
  const others = rest.map((p) => {
    const ph = p.phones.filter((x) => x.number.trim()).map((x, i) => ({ key: `${p.id}-${i}`, number: x.number, label: x.label, sms: x.label === "mobile", who: p.name || fallbackName, personId: p.id }));
    return { key: p.id, name: p.name || fallbackName, role: p.role, phones: ph.slice(0, 1), email: p.emails[0]?.address };
  });
  return { phones, email, others };
}

export type FoldGroup = "people" | "places" | "links" | "facts";
/** the groups that have rows, in the one order; none — the screen draws no «⌄» */
export function foldGroups(has: Record<FoldGroup, boolean>): FoldGroup[] {
  return (["people", "places", "links", "facts"] as const).filter((g) => has[g]);
}
