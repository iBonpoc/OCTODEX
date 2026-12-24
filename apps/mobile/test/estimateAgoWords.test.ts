import { describe, expect, it } from "vitest";
import { translate, pluralForm } from "../src/i18n/translate";

// #4763 (design review 19.12): «1 дн.» → «1 день»; the estimate's «sent N days ago» / «no answer N days» are counted phrases in all three languages
describe("unit:estimateAgoWords — the days of an estimate's head are words, never «дн.»", () => {
  const ru = (base: string, n: number) => translate("ru", `${base}.${pluralForm("ru", n)}` as never, { n });
  it("RU: 1 день, 2 дня, 5 дней, 11 дней, 21 день", () => {
    expect(ru("est.head.sentAgo", 1)).toBe("1 день назад · не\u00a0подписана");
    expect(ru("est.head.sentAgo", 2)).toBe("2 дня назад · не\u00a0подписана");
    expect(ru("est.head.sentAgo", 5)).toBe("5 дней назад · не\u00a0подписана");
    expect(ru("est.head.sentAgo", 11)).toBe("11 дней назад · не\u00a0подписана");
    expect(ru("oc.est.noAnswer", 21)).toBe("Без ответа · 21 день · не\u00a0подписана");
    expect(ru("oc.est.noAnswer", 3)).toBe("Без ответа · 3 дня · не\u00a0подписана");
  });
  it("EN / ES: day / days, día / días", () => {
    expect(translate("en", `est.head.sentAgo.${pluralForm("en", 1)}` as never, { n: 1 })).toBe("1 day ago · not\u00a0signed");
    expect(translate("en", `est.head.sentAgo.${pluralForm("en", 4)}` as never, { n: 4 })).toBe("4 days ago · not\u00a0signed");
    expect(translate("es", `oc.est.noAnswer.${pluralForm("es", 1)}` as never, { n: 1 })).toBe("Sin respuesta · 1 día · sin\u00a0firmar");
  });
  it("the margin line keeps its number with the word before it (no lonely «4» on a line)", () => {
    for (const lang of ["ru", "en", "es"] as const) expect(translate(lang, "est.marginNoCost", { n: 4 })).toMatch(/:\u00a04$/);
  });
});
