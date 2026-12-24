/** unit:orderChangeWords5161 — #5161 (spec 82 §0а): one name in both directions, for the office and for the client — «Изменение заказа» /
 *  «Change order» / «Orden de cambio». The old names (extra work only ever sounded like «dearer») are in no text of the dictionaries */
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const OLD = {
  ru: /доп\.? ?раб|дополнительн\S* работ|изменени\S* (к )?договор|смета \+ доп/i,
  en: /extra work|additional work|est\. \+ extra/i,
  es: /trabajos? (adicional|extra)|\+ adic/i,
};
const texts = (d: object): [string, string][] => Object.entries(d).filter((e): e is [string, string] => typeof e[1] === "string");

describe("unit:orderChangeWords5161", () => {
  it.each([["ru", ru], ["en", en], ["es", es]] as const)("%s: no old name of a change order", (lang, dict) => {
    expect(texts(dict).filter(([, v]) => OLD[lang].test(v)).map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });
  it("the guard sees the words it forbids", () => {
    expect(["Доп. работы №1", "доп работ", "Изменение к договору"].every((x) => OLD.ru.test(x))).toBe(true);
    expect(OLD.en.test("Extra work #1") && OLD.es.test("Trabajo adicional n.º 1")).toBe(true);
    expect(OLD.ru.test("Изменение заказа №1")).toBe(false);
  });
  it("С1 the office's list and the client's page and paper say the same name", () => {
    expect([ru["chg.row"], ru["inv.parts.co"], ru["rec.kind.co"], ru["chg.p.title"]]).toEqual(["Изменение заказа №{n}", "Изменение заказа №{n}", "Изменение заказа", "Изменение заказа"]);
    expect([en["chg.row"], en["inv.parts.co"], en["rec.kind.co"], en["chg.p.title"]]).toEqual(["Change order #{n}", "Change order #{n}", "Change order", "Change order"]);
    expect([es["chg.row"], es["inv.parts.co"], es["rec.kind.co"], es["chg.p.title"]]).toEqual(["Orden de cambio n.º {n}", "Orden de cambio n.º {n}", "Orden de cambio", "Orden de cambio"]);
  });
});
