/**
 * #5381 review: the drawing's section of two kinds is SHOWN kind by kind, so «Выше / Ниже» and a drop move a line inside its
 * visible group only — the client's order never changes without a change on the screen.
 */
import { describe, expect, it } from "vitest";
import type { CustomLine, CustomOption, EstimateSection } from "@octo/estimating-engine";
import { moveLine, shiftLine, viewRows } from "../src/features/sectionLayout";
import { resolveDrop, rowKey, withoutBlock } from "../src/features/sortable";

const line = (id: string, group: CustomLine["group"]): CustomLine => ({
  id, group, name: id, quantity: "1", unit: "ea", unitPriceCents: 100, sectionId: "m",
  source: { module: "gutters", key: id, qty: "1", priceCents: 100, name: id, unit: "ea" },
});
const module: EstimateSection = { id: "m", kind: "module", module: "gutters", title: "Drawing" };
// shown: «Материалы» a c e · «Работа» b d
const o: CustomOption = { id: "o", name: "Good", sections: [module], lines: [line("a", "material"), line("b", "labor"), line("c", "material"), line("d", "labor"), line("e", "material")] };
const ids = (x: { lines: CustomLine[] }) => x.lines.map((l) => l.id).join("");
const rows = viewRows(o, new Set(), true, true);
const shown = (x: CustomOption) => viewRows(x, new Set(), false, true).flatMap((r) => (r.type === "line" ? [r.line.id] : [])).join("");

/** drop `id` right after the row `after` (a row key among the other rows) and say what the list shows then */
const drop = (id: string, after: string) => {
  const rest = withoutBlock(rows, `l:${id}`).rest;
  const i = rest.findIndex((r) => rowKey(r) === after);
  expect(i).toBeGreaterThanOrEqual(0);
  const d = resolveDrop(rows, `l:${id}`, i + 1);
  if (!d || d.kind !== "line") return { d: null, seen: shown(o), stored: ids(o) };
  const r = moveLine(o, d.id, d.to);
  if (!r.ok) throw new Error(r.reason);
  return { d, seen: shown(r.option), stored: ids(r.option) };
};

describe("«Выше / Ниже» inside a visible group", () => {
  it("takes the neighbour of the same kind, the other kind stays where it is", () => {
    expect(ids(shiftLine(o, "c", -1))).toBe("cbade");
    expect(ids(shiftLine(o, "c", 1))).toBe("abedc");
    expect(ids(shiftLine(o, "d", -1))).toBe("adcbe");
  });
  it("at the edge of its group nothing changes", () => {
    expect(shiftLine(o, "a", -1)).toBe(o);
    expect(shiftLine(o, "e", 1)).toBe(o);
    expect(shiftLine(o, "b", -1)).toBe(o);
    expect(shiftLine(o, "d", 1)).toBe(o);
  });
});

describe("a drop inside a section shown by kinds", () => {
  it("above the «Материалы» heading — the top of the materials, not their end", () => {
    expect(drop("e", "s:m").seen).toBe("eacbd");
    expect(drop("c", "s:m").seen).toBe("caebd");
  });
  it("among the other kind's rows — the edge of its own group", () => {
    expect(drop("a", "l:d").seen).toBe("ceabd");
    expect(drop("d", "l:a").seen).toBe("acedb");
    expect(drop("d", "s:m").seen).toBe("acedb");
  });
  it("where it already stands, or past its group's edge it is already at — nothing moves", () => {
    for (const [id, after] of [["a", "s:m"], ["e", "l:b"], ["e", "l:d"], ["b", "l:a"], ["c", "l:a"]] as const) expect(drop(id, after).d).toBeNull();
  });
  it("a drop at the end of the group puts it right after the group's last line — not past the other kind's", () => {
    expect(drop("a", "l:e").stored).toBe("bcdea");
  });
});
