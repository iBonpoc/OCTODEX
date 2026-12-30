/** #5538: the gutter's kind and the downspout's are one word («вид») — two open choices never read as one. */
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";
import { openList, openShort, openWords } from "../src/modules/gutters/openText";

const both = { run: ["profile" as const], ds: ["kind" as const] };
const WANT = { ru: "вид gutter, вид downspout", en: "gutter style, downspout style", es: "tipo de gutter, tipo de downspout" };

describe("unit:gutterOpenWords5538", () => {
  it.each(["ru", "en", "es"] as const)("%s: both kinds open are two, each says whose", (lang) => {
    const t = tFor(lang);
    expect(openShort(t, both)).toBe(t("mod.gutters.open.title", { what: "2" }));
    expect(openWords(t, ["profile", "kind"])).toBe(WANT[lang]);
  });
  it("one alone keeps the short word; the list by owner is unchanged; colour on both is said once", () => {
    const t = tFor("ru");
    expect(openShort(t, { run: ["profile"], ds: [] })).toBe("Не выбрано: вид");
    expect(openList(t, both)).toBe("gutter — вид · downspout — вид");
    expect(openShort(t, { run: ["color"], ds: ["color"] })).toBe("Не выбрано: цвет");
  });
});
