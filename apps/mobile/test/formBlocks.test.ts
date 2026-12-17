/**
 * DS §11 п.17 (founder 14.12.2026, #4358 — «формы в блоках, чтоб не было сверху пустоты»): a form's fields stand in blocks
 * (`FieldGroup block`), a block stands exactly `rhythm.blockGap` below what is above it, and a screen moved to blocks stays moved.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rhythm } from "@octo/design-tokens";
import { BLOCK_TOP, FORM_COLUMN_GAP } from "../src/ui/inBlock";

const SRC = join(__dirname, "..", "src");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

describe("DS §11 п.17: no emptiness on top — a block is `rhythm.blockGap` below the title or the block above it", () => {
  it("the form column's gap + the block's own top = rhythm.blockGap (20)", () => {
    expect(FORM_COLUMN_GAP + BLOCK_TOP).toBe(rhythm.blockGap);
    expect(BLOCK_TOP).toBeGreaterThanOrEqual(0);
  });
  it("the form column and the block take these numbers, not their own", () => {
    const s = read("ui/surfaces.tsx");
    expect(s).toMatch(/gap: FORM_COLUMN_GAP \}\}/);
    expect(s).toMatch(/marginTop: block \? BLOCK_TOP :/);
  });
});

describe("DS §11 п.17: a screen moved to blocks keeps every form group a block (the list only grows)", () => {
  /** file → the exact number of `<FieldGroup block` in it; a plain `<FieldGroup` left among them fails where the file is all blocks */
  const MOVED: Record<string, { block: number; plain: number }> = {
    "app/catalog/[id].tsx": { block: 3, plain: 0 },
    // «Сметы и оплата» (documents) — 5 blocks; the other sections of the file (profile, address, insurance, brand, people) — next PRs
    "app/company/[section].tsx": { block: 5, plain: 10 },
  };
  for (const [f, want] of Object.entries(MOVED)) {
    it(f, () => {
      const s = read(f);
      const block = (s.match(/<FieldGroup\s+block\b/g) ?? []).length;
      const plain = (s.match(/<FieldGroup\b(?!\s+block\b)/g) ?? []).length;
      expect({ block, plain }).toEqual(want);
    });
  }
});
