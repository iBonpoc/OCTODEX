import { describe, expect, it } from "vitest";
import { menuOpensAtChosen } from "../src/ui/menuLayout";
import { lookItems } from "../src/features/client/clientLook";

// #4102 п.2: «⋯» of a job opened scrolled to «Вид: …» at its end — the first item «Номер: JOB-0001» was cut in half
describe("menuOpensAtChosen (#4102)", () => {
  const t = (k: string) => k;
  it("an action menu with the look's choices at the end opens at its top", () => {
    const items: { selected?: boolean }[] = [{}, {}, {}, {}, {}, {}, ...lookItems("line", t, "job").map((x) => ({ selected: x.selected }))];
    expect(menuOpensAtChosen(items)).toBe(false);
  });
  it("a value menu opens at its chosen item", () => {
    expect(menuOpensAtChosen([{ selected: false }, { selected: false }, { selected: true }])).toBe(true);
  });
  it("a label menu (choices, then its actions) opens at the chosen label", () => {
    expect(menuOpensAtChosen([{ selected: false }, { selected: true }, {}])).toBe(true);
  });
  it("nothing chosen, or no items — no scroll", () => {
    expect(menuOpensAtChosen([{ selected: false }, { selected: false }])).toBe(false);
    expect(menuOpensAtChosen([])).toBe(false);
  });
});
