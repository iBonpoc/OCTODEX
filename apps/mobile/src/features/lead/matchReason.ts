/**
 * #4841 (founder 23.12: «почему это окно появляется?»): the question says first why it is asked — the sign that made the match, with the
 * lead's name. One sign for all the clients shown — it is named (and the lead's number or mail); different ones — a common sentence,
 * each row keeps its sign. Pure.
 */
import { leadPeopleOf, peopleOf, phonesOfPeople } from "@/data/people";
import type { Lead } from "@/data/types";
import { emailKey, phoneKey, type FoundClient, type MatchSign } from "@/features/leads";
import type { DictKey } from "@/i18n";
import { formatPhoneUS } from "@/ui/inputFormat";

export interface MatchReason {
  kind: "phone" | "email" | "address" | "addressLike" | "mixed";
  many: boolean;
  /** the number or the mail, when it is one for all */
  value?: string;
  /** the one client's signs the sentence has named: his row does not repeat them */
  said: MatchSign[];
}

const kindOf = ({ signs }: FoundClient): MatchReason["kind"] => {
  if (signs.includes("phone")) return "phone";
  if (signs.includes("email")) return "email";
  if (!signs.includes("address")) return "mixed";
  return signs.includes("name") ? "address" : signs.includes("nameLike") ? "addressLike" : "mixed";
};

export function matchReason(lead: Lead, found: readonly FoundClient[]): MatchReason {
  const mine = leadPeopleOf(lead);
  return matchReasonOf({ phones: phonesOfPeople(mine), emails: mine.flatMap((p) => p.emails.map((e) => e.address)) }, found);
}

/** the same for a person typed by hand (#5119) */
export function matchReasonOf(who: { phones: readonly string[]; emails: readonly string[] }, found: readonly FoundClient[]): MatchReason {
  const many = found.length > 1;
  const kinds = new Set(found.map(kindOf));
  const kind = kinds.size === 1 ? [...kinds][0] : "mixed";
  const said: MatchSign[] = many || kind === "mixed" ? [] : kind === "address" ? ["address", "name"] : kind === "addressLike" ? ["address", "nameLike"] : [kind];
  let value: string | undefined;
  if (kind === "phone") {
    const number = who.phones.map(phoneKey).find((n) => n.length === 10 && found.every((f) => phonesOfPeople(peopleOf(f.customer)).some((x) => phoneKey(x) === n)));
    // a number is one word: neither its space nor its hyphen breaks the line
    if (number) value = formatPhoneUS(number).replace(/ /g, "\u00a0").replace(/-/g, "\u2011");
  }
  if (kind === "email")
    value = who.emails.find((a) => found.every((f) => peopleOf(f.customer).some((p) => p.emails.some((e) => emailKey(e.address) === emailKey(a)))));
  return { kind, many, value, said };
}

/** why, without the question. `name` — the lead's; none — a person typed by hand, whose name stands in the form right under it */
export function whyText(r: MatchReason, name: string | undefined, t: (k: DictKey, vars?: Record<string, string>) => string): string {
  const set = name === undefined ? "newMatch" : "leadMatch";
  const vars = name === undefined ? undefined : { name };
  return r.kind === "mixed" ? t(`${set}.why.mixed` as DictKey, vars) : t(`${set}.why.${r.kind}${r.many ? "Many" : ""}` as DictKey, { ...vars, value: r.value ? `: ${r.value}` : "" });
}
export const reasonText: typeof whyText = (r, name, t) => `${whyText(r, name, t)} ${t(r.many ? "leadMatch.askMany" : "leadMatch.askOne")}`;
