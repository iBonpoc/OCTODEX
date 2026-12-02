import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";
import { PEOPLE_MENU_MAX, PEOPLE_SEARCH_FROM, foldName, initialsOf, peopleMode, peopleOrder, peopleRows, peopleSummary, personMatches } from "../src/ui/peopleFieldRule";

/** DS §9 А3, А4, Б0 rows 4–5 (#3440, #3349; founder «да» 02.12.2026 — #3429) */
describe("PeopleField: how it opens, by the count", () => {
  it("the numbers are the tokens: a menu shows 6 rows whole (menuMaxRows 6,5), the search from select.searchFrom 13", () => {
    expect(PEOPLE_MENU_MAX).toBe(Math.floor(component.menuMaxRows));
    expect(PEOPLE_MENU_MAX).toBe(6);
    expect(PEOPLE_SEARCH_FROM).toBe(component.select.searchFrom);
    expect(PEOPLE_SEARCH_FROM).toBe(13);
  });
  it("a small team — the menu at the field; «Не назначать» is a menu row too", () => {
    expect(peopleMode({ people: 1 })).toBe("menu");
    expect(peopleMode({ people: 6 })).toBe("menu");
    expect(peopleMode({ people: 7 })).toBe("list");
    expect(peopleMode({ people: 5, none: true })).toBe("menu");
    expect(peopleMode({ people: 6, none: true })).toBe("list");
  });
  it("the search from 13: 12 people — a list without it, 13 — with it", () => {
    expect(peopleMode({ people: 12 })).toBe("list");
    expect(peopleMode({ people: 12, none: true })).toBe("list");
    expect(peopleMode({ people: 13 })).toBe("search");
    expect(peopleMode({ people: 20, none: true })).toBe("search");
  });
  it("several people — never a menu (it cannot keep several); the search from 13 too", () => {
    expect(peopleMode({ people: 2, multiple: true })).toBe("list");
    expect(peopleMode({ people: 12, multiple: true })).toBe("list");
    expect(peopleMode({ people: 13, multiple: true })).toBe("search");
  });
});

describe("PeopleField: the search", () => {
  it("a part of the name, the last name, any case", () => {
    expect(personMatches("Emily Park", "park")).toBe(true);
    expect(personMatches("Emily Park", "EMI")).toBe(true);
    expect(personMatches("Emily Park", "ark")).toBe(true);
    expect(personMatches("Emily Park", "parker")).toBe(false);
  });
  it("no accents: «jose», «alv» find José Álvarez", () => {
    expect(foldName("  José   Álvarez ")).toBe("jose alvarez");
    expect(personMatches("José Álvarez", "jose")).toBe(true);
    expect(personMatches("José Álvarez", "alv")).toBe(true);
  });
  it("the initials, from 2 letters: «ep» → Emily Park, one letter is not initials", () => {
    expect(initialsOf("Emily Park")).toBe("EP");
    expect(initialsOf("Cher")).toBe("C");
    expect(initialsOf("Mary Ann Lee")).toBe("MA");
    expect(personMatches("Emily Park", "ep")).toBe(true);
    expect(personMatches("Emily Park", "EP")).toBe(true);
    expect(personMatches("Emily Park", "pe")).toBe(false);
    expect(personMatches("Ivan Sokolov", "is")).toBe(true);
    expect(personMatches("Ivan Sokolov", "e")).toBe(false);
  });
  it("the given initials win over the name's", () => {
    expect(personMatches("Robert Smith", "bs", "BS")).toBe(true);
  });
  it("the words' starts in any order: «park em»", () => {
    expect(personMatches("Emily Park", "park em")).toBe(true);
    expect(personMatches("Emily Park", "park x")).toBe(false);
  });
  it("an empty query finds everybody", () => {
    expect(personMatches("Emily Park", "   ")).toBe(true);
  });
});

describe("PeopleField: the order of the rows", () => {
  const people = [
    { key: "a", name: "Ana Torres" },
    { key: "b", name: "Ben Carter" },
    { key: "me", name: "Ivan Sokolov" },
  ];
  it("«я» first among the people, the others as given", () => {
    expect(peopleOrder(people, "me").map((p) => p.key)).toEqual(["me", "a", "b"]);
    expect(peopleOrder(people).map((p) => p.key)).toEqual(["a", "b", "me"]);
  });
  it("«Не назначать» first, then «я»", () => {
    const rows = peopleRows(people, { me: "me", none: true });
    expect(rows[0]).toEqual({ none: true });
    expect(rows.slice(1).map((r) => (r.none ? "none" : r.person.key))).toEqual(["me", "a", "b"]);
  });
  it("while searching «Не назначать» is not shown — it is not a name", () => {
    const rows = peopleRows(people, { me: "me", none: true, query: "ben" });
    expect(rows.map((r) => (r.none ? "none" : r.person.key))).toEqual(["b"]);
    expect(peopleRows(people, { none: true, query: "zzz" })).toEqual([]);
  });
});

describe("PeopleField: several in the field", () => {
  it("two names, the rest as «+N»", () => {
    expect(peopleSummary(["Ivan Sokolov"])).toEqual({ names: "Ivan Sokolov", more: 0 });
    expect(peopleSummary(["A", "B", "C", "D"])).toEqual({ names: "A, B", more: 2 });
    expect(peopleSummary([])).toEqual({ names: "", more: 0 });
  });
});
