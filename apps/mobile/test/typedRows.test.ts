/**
 * unit:typedRows — #5051: a wrong number of the estimate stops «Отправить» / «Готово» — also when the press itself took the focus out
 * of the field (the leaving comes first, the field shows the kept value again), and what is typed gives back the value it replaced.
 * Test data. e2e: 5051-stop-send.cjs.
 */
import { describe, expect, it } from "vitest";
import { finished, parseBps, parseBpsUpTo, parseCents, parseQuantity, parseRate, typedEvent, typedValue, valueBefore, type Parsed } from "../src/ui/numberInput";
import { nextTyped, saysWrong, stoppingRows, toldRows, type TypedRows } from "../src/features/estimate/typedRows";

const pct100 = (s: string) => parseBpsUpTo(s, 10000);

/** a field as features/fields.tsx drives it: each text in turn, the value the screen has after it */
function type(start: number, texts: string[], parse: (s: string) => Parsed<number>, shown: string) {
  const from = valueBefore(start);
  let value = start;
  let text = shown;
  from.enter(value);
  for (const s of texts) {
    from.typing(text, s, value);
    text = s;
    const v = typedValue(finished(s, parse));
    const to = v !== null ? { v } : from.giveBack(value);
    if (to && to.v !== value) {
      value = to.v;
      from.returned(value);
    }
  }
  return value;
}

describe("#5051 the value from before a wrong typing comes back (valueBefore)", () => {
  it("«150» key by key over 10 %: not 1, not 15 — 10", () => {
    expect(type(1000, ["1", "15", "150"], pct100, "10")).toBe(1000);
  });
  it("the tax rate of an order to a supplier: «150» key by key over 10.25 % — still 10.25 %", () => {
    expect(type(102500, ["1", "15", "150"], parseRate, "10.25")).toBe(102500);
    expect(type(102500, ["9", "9.", "9.5"], parseRate, "10.25")).toBe(95000);
  });
  it("a complete value replaced by letters is that value; a right text after a wrong one counts", () => {
    expect(type(0, ["8", "8.", "8.8", "8.87", "8.875", "a"], parseRate, "0")).toBe(88750);
    expect(type(1000, ["1", "15", "150", "15"], pct100, "10")).toBe(1500);
  });
  it("digits put before the number: «5» → «15» → «125» is 5", () => {
    expect(type(500, ["15", "125"], pct100, "5")).toBe(500);
  });
  it("only its own return is «returned», once", () => {
    const from = valueBefore(10);
    expect(from.giveBack(10)).toBeNull();
    expect(from.giveBack(15)).toEqual({ v: 10 });
    expect(from.returned(10)).toBe(true);
    expect(from.returned(10)).toBe(false);
  });
});

describe("#5051 the text as it stands", () => {
  it("«12,» says 12, «.» says nothing, a wrong text is wrong", () => {
    expect(finished("12,", parseCents)).toEqual({ state: "ok", value: 1200 });
    expect(finished(".", parseCents)).toEqual({ state: "bad" });
    expect(finished(".", parseQuantity)).toEqual({ state: "bad" });
    expect(finished("", parseCents)).toEqual({ state: "empty" });
    expect(typedEvent("12,", parseCents)).toBe("right");
    expect(typedEvent("", parseCents)).toBe("right");
    expect(typedEvent(".", parseCents)).toBe("open");
    expect(typedEvent("150", pct100)).toBe("wrong");
  });
});

describe("#5051 one reading of the comma: the rate as the discount beside it", () => {
  it("«0,500» is an error in both, «8,25» is 8.25 % in both", () => {
    expect(parseRate("0,500")).toEqual({ state: "bad" });
    expect(parseBps("0,500")).toEqual({ state: "bad" });
    expect(parseRate("8,25")).toEqual({ state: "ok", value: 82500 });
    expect(parseBps("8,25")).toEqual({ state: "ok", value: 825 });
  });
  it("four decimals with a dot, up to 100 %; nothing past it", () => {
    expect(parseRate("8.875")).toEqual({ state: "ok", value: 88750 });
    expect(parseRate("10.2575")).toEqual({ state: "ok", value: 102575 });
    expect(parseRate("100")).toEqual({ state: "ok", value: 1_000_000 });
    expect(parseRate("")).toEqual({ state: "empty" });
    for (const s of ["100.01", "150", "1e5", "abc", "-5", "1.23456", "8,875"]) expect(parseRate(s), s).toEqual({ state: "bad" });
  });
});

describe("#5051 what stops the press", () => {
  const run = (...e: [Parameters<typeof nextTyped>[1], Parameters<typeof nextTyped>[2]][]) => e.reduce<TypedRows>((r, [row, ev]) => nextTyped(r, row, ev), {});
  it("wrong, then LEFT (the press took the focus): still stops, the words stay", () => {
    const rows = run(["discount", "enter"], ["discount", "right"], ["discount", "wrong"], ["discount", "left"]);
    expect(stoppingRows(rows)).toEqual(["discount"]);
    expect(saysWrong(rows.discount)).toBe(true);
  });
  it("the field entered again: the kept value has been seen — the next press goes, the words stay", () => {
    const rows = run(["discount", "wrong"], ["discount", "left"], ["discount", "enter"]);
    expect(stoppingRows(rows)).toEqual([]);
    expect(saysWrong(rows.discount)).toBe(true);
  });
  it("wrong again after that stops again; entering a field that is still wrong is not an answer", () => {
    expect(stoppingRows(run(["tax", "wrong"], ["tax", "left"], ["tax", "enter"], ["tax", "wrong"], ["tax", "left"]))).toEqual(["tax"]);
    expect(stoppingRows(run(["tax", "wrong"], ["tax", "enter"]))).toEqual(["tax"]);
  });
  it("a right text, a turned switch: nothing stops, no words", () => {
    expect(run(["deposit", "wrong"], ["deposit", "right"])).toEqual({});
  });
  it("«.» stops without words until the press says them; the order is the screen's", () => {
    const rows = run(["deposit", "open"], ["discount", "wrong"]);
    expect(saysWrong(rows.deposit)).toBe(false);
    expect(stoppingRows(rows)).toEqual(["discount", "deposit"]);
    expect(saysWrong(toldRows(rows).deposit)).toBe(true);
    // left by the press: no line comes under the row (the button would move from under the finger), the stop says the words
    const left = nextTyped(rows, "deposit", "left");
    expect(saysWrong(left.deposit)).toBe(false);
    expect(stoppingRows(left)).toEqual(["discount", "deposit"]);
    const told = toldRows(left);
    expect(saysWrong(told.deposit)).toBe(true);
    expect(stoppingRows(nextTyped(told, "deposit", "enter"))).toEqual(["discount"]);
  });
});
