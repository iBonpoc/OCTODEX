/** #3631: the «Сметa · Оплачено · Остаток» trio in whole dollars adds up — «Остаток» is the difference of the shown sums, never $1 off. */
import { describe, expect, it } from "vitest";
import { wholeFigures } from "../src/features/client/nextStep";
import { moneyWholeText } from "../src/i18n/translate";

const shown = (f: { contract: number; paid: number; remaining: number }) => {
  const w = wholeFigures(f);
  return [moneyWholeText(w.contract), moneyWholeText(w.paid), moneyWholeText(w.remaining)];
};

describe("wholeFigures (#3631): the trio adds up after rounding", () => {
  it("$201.00 · $100.50 paid → «$201 · $101 · $100», not «$101» left", () => {
    expect(shown({ contract: 20_100, paid: 10_050, remaining: 10_050 })).toEqual(["$201", "$101", "$100"]);
  });
  it("both rounded down: $3,420.40 · $342.40 → «$3,420 · $342 · $3,078»", () => {
    expect(shown({ contract: 342_040, paid: 34_240, remaining: 307_800 })).toEqual(["$3,420", "$342", "$3,078"]);
  });
  it("whole sums stay as they are", () => {
    expect(wholeFigures({ contract: 342_000, paid: 34_200, remaining: 307_800 })).toEqual({ contract: 342_000, paid: 34_200, credit: 0, remaining: 307_800, exact: false });
  });
  it("less than a dollar left keeps its cents — never «$0» while something is owed", () => {
    expect(shown({ contract: 20_049, paid: 20_000, remaining: 49 })).toEqual(["$200", "$200", "$0.49"]);
  });
  it("paid in full or over — nothing left", () => {
    expect(shown({ contract: 20_100, paid: 20_100, remaining: 0 })).toEqual(["$201", "$201", "$0.00"]);
    expect(shown({ contract: 20_100, paid: 25_000, remaining: 0 })).toEqual(["$201", "$250", "$0.00"]);
  });
  it("for every split of a sum the shown paid + left = the shown contract", () => {
    for (const contract of [20_100, 20_150, 99_999, 12_345]) {
      for (let paid = 100; paid < contract - 100; paid += 37) {
        const w = wholeFigures({ contract, paid, remaining: contract - paid });
        expect(w.paid + w.remaining).toBe(w.contract);
      }
    }
  });
});
