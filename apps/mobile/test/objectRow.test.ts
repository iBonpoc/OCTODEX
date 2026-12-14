/**
 * #4317 (DS §12.18 «Строка объекта», founder 13.12.2026: «Я хочу крупно тип и номер работы»): the row's title is the kind and the
 * number, one icon per kind; a missed visit (its day over, nobody started) is not «Впереди» — its own group with «Перенести».
 */
import { describe, expect, it } from "vitest";
import { OBJECT_ICON, OBJECT_WORD, objectTitle, splitOpenVisits } from "../src/features/objectRow";
import { translate } from "../src/i18n/translate";
import type { Visit } from "../src/data/types";

describe("objectTitle", () => {
  it("the kind and the number: «Работа JOB-0002», «Смета EST-0004», «Счёт INV-0101»; a visit — the kind and the day", () => {
    const t = (k: Parameters<typeof translate>[1]) => translate("ru", k);
    expect(objectTitle("job", t(OBJECT_WORD.job), "JOB-0002")).toBe("Работа JOB-0002");
    expect(objectTitle("estimate", t(OBJECT_WORD.estimate), "EST-0004")).toBe("Смета EST-0004");
    expect(objectTitle("invoice", t(OBJECT_WORD.invoice), "INV-0101")).toBe("Счёт INV-0101");
    expect(objectTitle("visit", t(OBJECT_WORD.visit), "пт, 20 нояб.")).toBe("Выезд · пт, 20 нояб.");
    // a draft without a number — the kind alone, never an empty title
    expect(objectTitle("estimate", t(OBJECT_WORD.estimate), undefined)).toBe("Смета");
    expect(objectTitle("estimate", t(OBJECT_WORD.estimate), "  ")).toBe("Смета");
  });
  it("every kind has its word in all three languages and its own icon (no two kinds share one)", () => {
    for (const lang of ["ru", "en", "es"] as const) for (const k of Object.values(OBJECT_WORD)) expect(translate(lang, k)).not.toBe(k);
    const icons = Object.values(OBJECT_ICON);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe("splitOpenVisits", () => {
  const v = (id: string, start: string): Visit => ({ id, start } as Visit);
  it("a missed visit goes to «Требует внимания», the rest «Впереди» — the nearest first; the missed, the oldest first", () => {
    const list = [v("future2", "2026-12-20T17:00:00Z"), v("missed2", "2026-12-05T17:00:00Z"), v("future1", "2026-12-14T17:00:00Z"), v("missed1", "2026-12-01T21:30:00Z")];
    const { ahead, needStep } = splitOpenVisits(list, (x) => x.id.startsWith("missed"));
    expect(ahead.map((x) => x.id)).toEqual(["future1", "future2"]);
    expect(needStep.map((x) => x.id)).toEqual(["missed1", "missed2"]);
  });
  it("nothing missed — nothing in «Требует внимания»", () => {
    expect(splitOpenVisits([v("a", "2026-12-14T17:00:00Z")], () => false).needStep).toEqual([]);
  });
});
