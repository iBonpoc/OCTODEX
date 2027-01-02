/**
 * DS §11 п.17 (founder 14.12.2026, #4358 — «формы в блоках, чтоб не было сверху пустоты»): a form's fields stand in blocks
 * (`FieldGroup block`), a block stands exactly `rhythm.blockGap` below what is above it, and a screen moved to blocks stays moved.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rhythm } from "@octo/design-tokens";
import { BLOCK_TOP, EDITOR_COLUMN_GAP, FORM_COLUMN_GAP, blockTop } from "../src/ui/inBlock";

const SRC = join(__dirname, "..", "src");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

describe("DS §11 п.17: no emptiness on top — a block is `rhythm.blockGap` below the title or the block above it", () => {
  it("the form column's gap + the block's own top = rhythm.blockGap", () => {
    expect(FORM_COLUMN_GAP + BLOCK_TOP).toBe(rhythm.blockGap);
    expect(BLOCK_TOP).toBeGreaterThanOrEqual(0);
    // PR А2: the editor's column (EditorScreen, «Новый лид», the client) has its own gap — the block makes up the rest
    expect(EDITOR_COLUMN_GAP + blockTop(EDITOR_COLUMN_GAP)).toBe(rhythm.blockGap);
  });
  it("the form column and the block take these numbers, not their own", () => {
    const s = read("ui/surfaces.tsx");
    expect(s).toMatch(/gap: FORM_COLUMN_GAP \}\}/);
    expect(s).toMatch(/marginTop: block \? blockTop\(columnGap\) \+ FIELD_ROOM :/);
    const ed = read("ui/templates/EditorScreen.tsx");
    expect(ed).toMatch(/<ColumnGapCtx\.Provider value=\{EDITOR_COLUMN_GAP\}>/);
    expect(ed).toMatch(/gap: EDITOR_COLUMN_GAP \}\}/);
  });
});

describe("DS §11 п.17: a screen moved to blocks keeps every form group a block (the list only grows)", () => {
  /** file → the exact number of `<FieldGroup block` in it; a plain `<FieldGroup` left among them fails where the file is all blocks */
  const MOVED: Record<string, { block: number; plain: number }> = {
    "app/catalog/[id].tsx": { block: 4, plain: 0 },
    // «Сметы и оплата» (documents) — 5 blocks; the other sections of the file (profile, address, insurance, brand, people) — next PRs
    "app/company/[section].tsx": { block: 3, plain: 10 }, // #4740: «Язык документов» taken off (founder #4691), the markup in the row of «Новые сметы»
    // PR А2: the client (Кто · Связь · Адрес · Ещё; on an existing one — tax and billing too); #5091: «Новый лид» is ONE block without a title
    "app/lead/new.tsx": { block: 1, plain: 0 },
    // the billing address's fields stand under its switch inside the block (`FieldGroup under`, DS §11 п.19) — not a group of their own
    "app/client/edit.tsx": { block: 6, plain: 1 },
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
