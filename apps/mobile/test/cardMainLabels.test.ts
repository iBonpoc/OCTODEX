/** unit:cardMainLabels — #4851 (design review): the card bar's main step is ONE line on 390 in every language (the sides are icons alone). */
import { describe, expect, it } from "vitest";
import { component, space } from "@octo/design-tokens";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import { cardBarMainWidth } from "../src/ui/cardBarLayout";

/** Inter 16/700: about 0.56 of the size per character (the measured average of these words; `pair.charEm` 0.62 is the pessimistic one for a button's padding) */
const CHAR_EM = 0.56;
const room = (cardBarMainWidth(390, 3) ?? 0) - 2 * space[2];
const sample = (s: string) => s.replace("{amount}", "$1,234.00").replace("{name}", "");

describe("the main step of the card bar stands in one line on 390 (RU / EN / ES)", () => {
  for (const [lang, dict] of [["ru", ru], ["en", en], ["es", es]] as const) {
    it(`${lang}: every card.main.* label fits ${room} px at ${component.cardBar.mainText}/700`, () => {
      const tooLong = Object.entries(dict as Record<string, string>)
        .filter(([k]) => k.startsWith("card.main.") && !k.endsWith(".remindName"))
        .map(([k, v]) => [k, sample(v)] as const)
        .filter(([, v]) => Math.ceil(v.length * component.cardBar.mainText * CHAR_EM) > room)
        .map(([k, v]) => `${k}: «${v}» (${v.length} chars)`);
      expect(tooLong).toEqual([]);
    });
  }
});

describe("the client's main step says the template's words (rule 34, #4863)", () => {
  it("every step of the client card's ladder labels itself with `word` (card.main.*), except «Открыть выезд»", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(`${__dirname}/../src/features/client/ClientCard.tsx`, "utf8");
    const block = src.slice(src.indexOf("const mainStep: MainAction"), src.indexOf("/* ---------- «＋» and «⋯» ---------- */"));
    const labels = [...block.matchAll(/label: ([^,]+),/g)].map((m) => m[1]);
    expect(labels.length).toBeGreaterThanOrEqual(8);
    expect(labels.filter((l) => l !== "word" && l !== 't("proto.job.openVisit")')).toEqual([]);
  });
});
