/** #2876: слова, запрещённые словарём (docs/audit/2026-11-11-glossary-draft.md, спека 68 §7), в исправленных местах не возвращаются.
 *  Полный сторож словаря — #2803. */
import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const hits = (dict: Record<string, string>, re: RegExp) => Object.entries(dict).filter(([, v]) => re.test(v)).map(([k]) => k);

describe("#2876: забытые слова словаря", () => {
  it("«осмотр» → «выезд на оценку» (1.8)", () => {
    expect(hits(ru, /(?<![а-яё])осмотр/i)).toEqual([]);
    expect(hits(en, /\binspection/i)).toEqual([]);
    expect(hits(es, /inspecci|evaluaci/i)).toEqual([]);
  });
  it("«директор» → «владелец» (5.1)", () => {
    expect(hits(ru, /директор/i)).toEqual([]);
    expect(hits(en, /\bdirector/i)).toEqual([]);
    expect(hits(es, /\bdirector/i)).toEqual([]);
  });
  it("«Сервер отказал / недоступен» → что с изменением", () => {
    expect(hits(ru, /сервер (отказал|недоступен)/i)).toEqual([]);
    expect(hits(en, /server (refused|unavailable)/i)).toEqual([]);
    expect(hits(es, /servidor (lo rechazó|no disponible)/i)).toEqual([]);
  });
  it("позиция сметы — не «строка» (1.13); строки списков и файлов остаются строками", () => {
    const estimate = /^(ue\.|est\.(draft|marginMissing|row\.actions|tpl\.|np\.|prob\.|loss\.)|chg\.|po\.noCost|co\.rej|mod\.gutters\.(del|pr\.laborHint|view\.(buyHelp|partsHelp)))/;
    expect(Object.keys(ru).filter((k) => estimate.test(k) && /(?<![а-яё])строк(а|и|у|е|ой|ам|ами|ах)?(?![а-яё])/i.test(ru[k as keyof typeof ru]))).toEqual([]);
  });
});
