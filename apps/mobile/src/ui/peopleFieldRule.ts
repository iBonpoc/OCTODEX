/**
 * The rules of `PeopleField` — choosing people (DS §9 А3, А4, §9в; Б0 rows 4–5; #3440, #3349; founder «да» 02.12.2026 — #3429).
 * Pure: no react-native, so vitest reads them.
 * - HOW it opens, by the count: a menu at the field with avatars while all its rows («Не назначать» too) are seen whole —
 *   up to 6 (`menuMaxRows` 6,5, Б0 «Общие правила»); more — a sheet-list; from `select.searchFrom` 13 people — the list has
 *   the search on top (the founder: «если у меня много людей, кнопка поиска не будет?»). Several people — always the sheet
 *   (a menu cannot keep several), with the search from 13 too.
 * - The ORDER: «Не назначать» first (its own row, like «Ничего» in DS §9б.2), then «я», then the others as the caller gives them
 *   (the caller knows its order: the team's, by load). While searching «Не назначать» is not shown: it is not a name.
 * - The SEARCH: by any part of the name (the last name too), by the first letters of the words in any order («park em»), by the
 *   initials («ep» → Emily Park); no case, no accents («jose» → José).
 */
import { component } from "@octo/design-tokens";

export type PeopleMode = "menu" | "list" | "search";

/** a menu shows at most this many rows whole (Б0: one number for every menu — `menuMaxRows` 6,5 → 6) */
export const PEOPLE_MENU_MAX = Math.floor(component.menuMaxRows);
/** from this many people the list has the search on top (the same number as `PickerSheet`, DS §9б.5) */
export const PEOPLE_SEARCH_FROM = component.select.searchFrom;

/** how the field opens: `people` — the people only; `none` — the «Не назначать» row is there (a menu row too) */
export function peopleMode({ people, none, multiple }: { people: number; none?: boolean; multiple?: boolean }): PeopleMode {
  if (people >= PEOPLE_SEARCH_FROM) return "search";
  if (multiple) return "list";
  return people + (none ? 1 : 0) <= PEOPLE_MENU_MAX ? "menu" : "list";
}

/** a name as the search sees it: lower case, no accents, single spaces */
export function foldName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** the initials of a name: the first letters of its first two words («Emily Park» → «EP»; «Cher» → «C») */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** does the name answer the query: a part of it, the words' starts in any order, or the initials (2 letters and more) */
export function personMatches(name: string, query: string, initials?: string): boolean {
  const q = foldName(query);
  if (!q) return true;
  const full = foldName(name);
  if (full.includes(q)) return true;
  const words = full.split(" ");
  const letters = q.replace(/ /g, "");
  const ini = foldName(initials ?? words.map((w) => w[0] ?? "").join(""));
  if (letters.length >= 2 && !q.includes(" ") && ini.startsWith(letters)) return true;
  const parts = q.split(" ");
  return parts.length > 1 && parts.every((p) => words.some((w) => w.startsWith(p)));
}

export interface PersonShape<K extends string> {
  key: K;
  name: string;
  initials?: string;
}

/** «я» first among the people, the others in the caller's order */
export function peopleOrder<P extends PersonShape<string>>(people: readonly P[], me?: P["key"]): P[] {
  const mine = me ? people.filter((p) => p.key === me) : [];
  return [...mine, ...people.filter((p) => p.key !== me)];
}

export type PeopleRow<P> = { none: true } | { none?: false; person: P };

/** the rows as they stand: «Не назначать» first (not while searching), then «я», then the others — those that answer the query */
export function peopleRows<P extends PersonShape<string>>(people: readonly P[], o: { query?: string; me?: P["key"]; none?: boolean } = {}): PeopleRow<P>[] {
  const q = (o.query ?? "").trim();
  const found = peopleOrder(people, o.me).filter((p) => personMatches(p.name, q, p.initials));
  const rows: PeopleRow<P>[] = found.map((person) => ({ person }));
  return o.none && !q ? [{ none: true }, ...rows] : rows;
}

/** what the field shows for several people: the first `shown` names, the rest as «+N» («Ivan Sokolov, Emily Park +1») */
export function peopleSummary(names: readonly string[], shown = 2): { names: string; more: number } {
  return { names: names.slice(0, shown).join(", "), more: Math.max(0, names.length - shown) };
}
