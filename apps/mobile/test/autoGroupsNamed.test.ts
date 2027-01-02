import { describe, expect, it } from "vitest";
import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import { addSection, autoGroups, renameSection, viewRows } from "../src/features/sectionLayout";

// #5571: the groups by kind are shown, not kept — a name or a subsection given to one makes the layout the option's own (red before: nothing happened)
const L = (id: string, group: CustomLine["group"]): CustomLine => ({ id, name: id, group, quantity: "1", unit: "ea", unitPriceCents: 100 });
const plain: CustomOption = { id: "o", name: "", lines: [L("a", "material"), L("b", "labor")] };

describe("a group by kind as a section of its own (#5571)", () => {
  const shown = autoGroups(plain)!;
  const first = shown.sections![0]!.id;
  it("renamed: the name stays, every line keeps its place", () => {
    const next = renameSection(autoGroups(plain) ?? plain, first, "Roof");
    expect(next.sections!.map((s) => s.title ?? s.kind)).toEqual(["Roof", "labor"]);
    expect(viewRows(next).filter((r) => r.type === "line").length).toBe(2);
  });
  it("a subsection is added under it", () => {
    expect(addSection(plain, { parentId: first })).toBeNull();
    expect(addSection(shown, { parentId: first })!.option.sections!.some((s) => s.parentId === first)).toBe(true);
  });
});
