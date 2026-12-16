/**
 * #1200 review, #4463 (settings v2): a field of the module's settings says a refused save («не сохранено, модуль перечитывается», #374)
 * under itself — every <SelectField testID="gset-…"> of the settings' pages stands in <Warned at="<its testID>">, which draws
 * <FieldWarn at>. A bare field would roll the pick back in silence. No chips of the settings' own (rule 29, DS А2 / А4).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "src", "modules", "gutters", "settings");
const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));
const read = (f: string) => readFileSync(join(dir, f), "utf8");

describe("settings fields say a refused save under themselves", () => {
  it("every SelectField of the pages stands in Warned at its own testID", () => {
    const bare: string[] = [];
    for (const f of files) {
      const s = read(f);
      for (const m of s.matchAll(/<SelectField\b[^\n]*?testID=\{?[`"](gset-[^`"]+)[`"]/g)) {
        const before = s.slice(Math.max(0, m.index! - 300), m.index!);
        const id = m[1]!;
        const at = id.includes("${") ? `at={\`${id}\`}` : `at="${id}"`;
        if (!new RegExp(`<Warned\\b[^>]*${at.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(before)) bare.push(`${f}: ${id}`);
      }
    }
    expect(bare, "wrap the field: <Warned at=…>").toEqual([]);
  });
  it("the nine fields of the defaults are there, each warned", () => {
    const all = files.map(read).join("\n");
    for (const id of ["gset-run-profile", "gset-run-size", "gset-run-material", "gset-run-gauge", "gset-ds-shape", "gset-ds-size", "gset-ds-style", "gset-ds-material", "gset-ds-gauge"]) {
      expect(all, id).toMatch(new RegExp(`<Warned at="${id}">\\s*<SelectField\\b[^\\n]*testID="${id}"`));
    }
  });
  it("Warned draws FieldWarn at its own id; the switch and the number rows too", () => {
    const s = read("useGutterSettings.tsx");
    expect(s).toMatch(/function Warned[\s\S]{0,300}<FieldWarn at=\{at\} \/>/);
    expect(s).toMatch(/function Switch[\s\S]{0,500}<FieldWarn at=\{id\} \/>/);
    expect(s).toMatch(/function Step\b[\s\S]{0,500}<FieldWarn at=\{id\} \/>/);
  });
  it("no chips of their own: no ChoiceChips / MultiChips on the settings' pages", () => {
    for (const f of files) expect(read(f), f).not.toMatch(/ChoiceChips|MultiChips/);
  });
});
