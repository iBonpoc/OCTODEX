/**
 * #5481 (founder 26.12: «подсказка… уходит в угол и находит на линию… должно быть так везде»; DS §11 п.5): a field's label is the
 * field's own — inside at rest, on the frame's top line with a value. No label over a field, no second look.
 *
 * Passes: `float` on the `TextField`, a search, the one big value of a sheet (`big`), a field whose `Labeled` / `CaptionField` puts
 * the label inside. The screens not moved yet are a debt counted per file — it only shrinks (the next PR of #5481).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "../src");
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));

/** the JSX tags of one component: from `<Name` to the `>` that closes it (braces counted, so `a > b` inside a prop does not) */
function tags(source: string, name: string): { text: string; before: string }[] {
  const out: { text: string; before: string }[] = [];
  for (const m of source.matchAll(new RegExp(`<${name}(?=[\\s/>])`, "g"))) {
    let depth = 0;
    let i = m.index;
    for (; i < source.length; i++) {
      const ch = source[i];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) break;
    }
    out.push({ text: source.slice(m.index, i + 1), before: source.slice(0, m.index).trimEnd().split("\n").pop() ?? "" });
  }
  return out;
}

const bare = (t: { text: string; before: string }) => !/\sfloat(\s|=|\/|>)/.test(t.text) && !/type="search"/.test(t.text) && !/\sbig(\s|=|\/|>)/.test(t.text) && !/<(Labeled|CaptionField)\b/.test(t.before);

export const debtOf = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const f of files(SRC)) {
    const rel = path.relative(SRC, f).split(path.sep).join("/");
    if (rel.startsWith("ui/")) continue;
    const n = tags(fs.readFileSync(f, "utf8"), "TextField").filter(bare).length;
    if (n) out[rel] = n;
  }
  return out;
};

describe("#5481: the label of a field stands on its frame", () => {
  const debt = JSON.parse(fs.readFileSync(path.join(__dirname, "labelOnBorderDebt.json"), "utf8")) as Record<string, number>;

  it("the rule reads a tag", () => {
    expect(tags('<TextField value={a > b ? "x" : ""} float />', "TextField").map(bare)).toEqual([false]);
    expect(tags("<View>\n<TextField value={v} />", "TextField").map(bare)).toEqual([true]);
    expect(tags("<Labeled label={l}>\n  <TextField value={v} />", "TextField").map(bare)).toEqual([false]);
  });

  it("no new field without its label, and a paid debt leaves the list", () => {
    expect(debtOf(), "a new TextField needs `label` + `float` (DS §11 п.5); a moved one — lower test/labelOnBorderDebt.json").toEqual(debt);
  });

  /** money, percents and quantities (`MoneyField`, `PctField`, `QtyField`): without `float` they stand with no label of their own.
   *  By role only: a row that names its value (DS §11 п.5), and the showcase's samples of those rows */
  const ROW: Record<string, number> = {
    "app/estimate/new.tsx": 4, // «Скидка» / «Депозит» — `ModeRow`
    "app/purchase-order/[id].tsx": 2, // the quantity at the end of a line of an order
    "app/catalog/[id].tsx": 1, // the quantity of a part at the end of its line in a kit
    "features/JobMaterialSheet.tsx": 2, // «Было раньше», «Своё» — the word at the left names the quantity
  };
  const bareNumbers = () => {
    const out: Record<string, number> = {};
    for (const f of files(SRC)) {
      const rel = path.relative(SRC, f).split(path.sep).join("/");
      const s = fs.readFileSync(f, "utf8");
      const n = ["MoneyField", "PctField", "QtyField"].flatMap((name) => tags(s, name)).filter(bare).length;
      if (n && !rel.startsWith("features/showcase/")) out[rel] = n;
    }
    return out;
  };
  it("a money, percent or quantity field has its label, or stands in a row by role", () => {
    expect(bareNumbers()).toEqual(ROW);
  });

  it("`float` comes with a `label`, and is not switched off", () => {
    for (const f of files(SRC)) {
      const s = fs.readFileSync(f, "utf8");
      for (const name of ["TextField", "MoneyField", "PctField"]) {
        for (const t of tags(s, name)) {
          expect(/\sfloat(\s|\/|>)/.test(t.text) && !/\slabel=/.test(t.text) && !/<(Labeled|CaptionField)\b/.test(t.before), `${f}: ${t.text.slice(0, 90)}`).toBe(false);
          expect(/\sfloat=\{false\}/.test(t.text), `${f}: float={false}`).toBe(false);
        }
      }
    }
  });

  it("the estimate editor owes nothing", () => {
    for (const f of ["features/estimate/LineRow.tsx", "features/estimate/SectionHeader.tsx", "features/estimate/OptionsCard.tsx", "features/estimate/NotesTermsView.tsx"]) expect(debt[f]).toBeUndefined();
  });

  it("no label drawn over a field by hand: `labelAbove` and the «plate» field are gone", () => {
    for (const f of files(SRC)) {
      const s = fs.readFileSync(f, "utf8");
      expect(/\blabelAbove\b/.test(s), f).toBe(false);
      expect(tags(s, "TextField").some((t) => /\splate(\s|=|\/|>)/.test(t.text)), f).toBe(false);
    }
  });
});
