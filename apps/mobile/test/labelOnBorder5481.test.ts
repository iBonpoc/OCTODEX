/**
 * #5481 (founder 26.12: «подсказка… уходит в угол и находит на линию… должно быть так везде»; DS §11 п.5): a field's label is the
 * field's own — inside at rest, on the frame's top line with a value. No label over a field, no second look.
 *
 * `TextField` floats its label by itself, so what the guard asks is a `label`. Passes by role (DS §11 п.5): a search, the one big
 * value of a sheet (`big`), a field that a row names (`ROW`), a field whose `Labeled` / `CaptionField` («Field») gives it the label.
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
    out.push({ text: source.slice(m.index, i + 1), before: source.slice(0, m.index).replace(/\{\/\*[\s\S]*?\*\/\}/g, "").trimEnd().split("\n").pop() ?? "" });
  }
  return out;
}

/** a tag stands without a label of its own and nothing around gives it one */
const bare = (t: { text: string; before: string }) => !/\slabel=/.test(t.text) && !/type="search"/.test(t.text) && !/\sbig(\s|=|\/|>)/.test(t.text) && !/<(Labeled|CaptionField|Field)\b/.test(t.before);

/** fields that a row names (DS §11 п.5), by file: nothing else may stand without a label */
const ROW: Record<string, number> = {
  "features/estimate/EstimateBuilder.tsx": 4, // «Скидка» / «Депозит» — `ModeRow`
  "app/purchase-order/[id].tsx": 2, // the quantity at the end of a line of an order
  "app/catalog/[id].tsx": 1, // the quantity of a part at the end of its line in a kit
  "features/JobMaterialSheet.tsx": 2, // «Было раньше», «Своё» — the word at the left names the quantity
  "features/fields.tsx": 1, // `QtyField` itself
};

const withoutLabel = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const f of files(SRC)) {
    const rel = path.relative(SRC, f).split(path.sep).join("/");
    if (rel.startsWith("ui/") || rel.startsWith("features/showcase/")) continue;
    const s = fs.readFileSync(f, "utf8");
    // inside features/fields the fields take their `label` from the caller
    const n = ["TextField", "MoneyField", "PctField", "QtyField"].flatMap((name) => tags(s, name)).filter(bare).length;
    if (n) out[rel] = n;
  }
  return out;
};

describe("#5481: the label of a field stands on its frame", () => {
  it("the rule reads a tag", () => {
    expect(tags('<TextField value={a > b ? "x" : ""} label="N" />', "TextField").map(bare)).toEqual([false]);
    expect(tags("<View>\n<TextField value={v} />", "TextField").map(bare)).toEqual([true]);
    expect(tags("<Labeled label={l}>\n  <TextField value={v} />", "TextField").map(bare)).toEqual([false]);
  });

  it("every field has its label, or stands in a row by role", () => {
    expect(withoutLabel(), "a field needs `label` (DS §11 п.5)").toEqual(ROW);
  });

  it("the label floats by itself; `float={…}` is not for a screen: `fields.tsx` alone passes it through (`QtyField`, the line quantity)", () => {
    expect(fs.readFileSync(path.join(SRC, "ui/controls.tsx"), "utf8")).toMatch(/\n  float = true,\n/);
    const off = files(SRC).filter((f) => /\sfloat=\{/.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(SRC, f).split(path.sep).join("/"));
    expect(off).toEqual(["features/fields.tsx"]); // `QtyField`: the quantity at the end of a line
  });

  it("no label drawn over a field by hand: `labelAbove` and the «plate» field are gone", () => {
    for (const f of files(SRC)) {
      const s = fs.readFileSync(f, "utf8");
      expect(/\blabelAbove\b/.test(s), f).toBe(false);
      expect(tags(s, "TextField").some((t) => /\splate(\s|=|\/|>)/.test(t.text)), f).toBe(false);
    }
  });
});
