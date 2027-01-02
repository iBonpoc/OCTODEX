/**
 * Chips of a choice never stand in two lines (#1095, DS А2): a <ChoiceChips> that names its field with `label` is a
 * segment (≤4 short options) or a field with a menu. The ones without `label` are the old wrapping chips: they move over
 * one by one, and this list only shrinks — a new <ChoiceChips> must come with `label`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.tsx$/.test(f) && files.push(join(d, f))));
walk(ROOT);

/** the opening tag of every <ChoiceChips …> (generics and braces skipped) */
export function chipTags(src: string): { tag: string; line: number }[] {
  const out: { tag: string; line: number }[] = [];
  for (const m of src.matchAll(/<ChoiceChips\b/g)) {
    let i = m.index! + m[0].length;
    if (src[i] === "<") {
      let g = 0;
      do {
        if (src[i] === "<") g++;
        if (src[i] === ">") g--;
        i++;
      } while (g > 0 && i < src.length);
    }
    let d = 0;
    while (i < src.length) {
      const ch = src[i]!;
      if (ch === "{") d++;
      else if (ch === "}") d--;
      else if (ch === ">" && d === 0 && src[i - 1] !== "=") break;
      i++;
    }
    out.push({ tag: src.slice(m.index!, i), line: src.slice(0, m.index!).split("\n").length });
  }
  return out;
}

/** how many <ChoiceChips> are still the old chips (no `label`). Lower it as screens move over; never raise it. */
const LEGACY_MAX = 23; // 41 → 23 (02.01, #5151): the places already named their field, the number was not lowered; 44 → 41 (02.12, #3603 + #3576): the close-lead reasons — ChoiceList; the lead's interest — SelectField, «Показывать выполненные» — ToggleRow; 49 → 44 (27.11, #2998 founder «нет полотна чипов»): «Когда нужно» лида — SelectField (#2991) and the waves of other chats; only down // 50 → 49 (21.11): `layout="strip"` is counted as one line, as `nowrap`; 72 → 59: spec 56 wave 4 (client) took 8 old chips away; 59 → 56: wave 4б (/f/, «Местоположение»); 56 → 55: the catalog item type (§3а.4); 55 → 52: wave 5а (task sheet); 52 → 50: wave 5б (the visit day and start — DateField, SelectField)

/** the files where chips in a sideways row (`nowrap`) still choose one value — DS §8.0 exception list, only shrinks */
const NOWRAP_CHOICE: string[] = [
];

describe("ChoiceChips name their field (#1095)", () => {
  const legacy: string[] = [];
  const nowrapChoice: string[] = [];
  let all = 0;
  for (const f of files) {
    for (const { tag, line } of chipTags(readFileSync(f, "utf8"))) {
      all++;
      const t = tag.replace(/\blabel:/g, "");
      // `label={undefined}` and `label=""` are not a name: the chips stay the old ones (ChoiceChips takes them as no label too)
      const named = /\blabel=/.test(t) && !/\blabel=\{\s*(undefined|null|"")\s*\}/.test(t) && !/\blabel=""/.test(t);
      // `layout="strip"` (DS §12.11) is the one sideways line too — ChoiceChips draws it as `nowrap` in its own ScrollView
      if (!named && !/\bnowrap\b|\blayout="strip"/.test(t)) legacy.push(`${relative(ROOT, f)}:${line}`);
      if (/\bnowrap\b/.test(t) && !nowrapChoice.includes(relative(ROOT, f))) nowrapChoice.push(relative(ROOT, f));
    }
  }
  it("a choice of one value by a sideways row of chips (`nowrap`) — only the named exception (DS А1в, §8.0; #3663)", () => {
    expect(nowrapChoice.sort(), "a choice of one value is Segmented or a menu at the field (А1в); a sideways row is keys, not a choice").toEqual([...NOWRAP_CHOICE].sort());
  });
  it("the old chips (no label, not in a horizontal scroll) do not grow", () => {
    expect(legacy.length, `new <ChoiceChips> needs label=; the old ones:\n${legacy.join("\n")}`).toBeLessThanOrEqual(LEGACY_MAX);
  });
  it("`label={undefined}` and an empty label do not get around it", () => {
    const sample = (tag: string) => chipTags(tag)[0]!.tag;
    expect(/\blabel=\{\s*(undefined|null|"")\s*\}/.test(sample('<ChoiceChips label={undefined} items={x} />'))).toBe(true);
    expect(/\blabel=""/.test(sample('<ChoiceChips label="" items={x} />'))).toBe(true);
  });
  it("the parser sees the chips (guards the guard)", () => {
    // 80 → 75: the accuracy choice left the canvas and the card (#768, #1764); 75 → 70: spec 56 wave 4 (client) took 8 away; 70 → 67: wave 4б took 3; 67 → 61: wave 5а took 5 (job/new 2, task sheet 3); 61 → 58: wave 5б (the visit day and start); 58 → 54: Gutters windows G1 (#2412) took 4 (the attribute panel picks through SelectField); 54 → 50: #3603 (close reasons — ChoiceList) and #3576 (interest — SelectField, «выполненные» — ToggleRow), 02.12; 50 → 47: the showcase «Селекторы» took 3 (#3571: a view — Segmented, a value — SelectField); 47 → 45: the event form took 2 (#3940: «Кто» — PeopleField, «Весь день» — ToggleRow);
    // 45 → 28: the Gutters settings v2 took 17 (#4463: one value — SelectField, several — OptionRows multiple); 28 → 27: the supplier's terms became a SelectField beside the tax (#4797)
    // the parser still sees every chip
    expect(all).toBeGreaterThan(27);
    expect(all - legacy.length).toBeGreaterThanOrEqual(5);
  });
});
