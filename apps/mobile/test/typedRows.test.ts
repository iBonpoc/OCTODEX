/**
 * unit:typedRows — #5051: a wrong number of the estimate stops «Отправить» / «Готово» — also when the press itself took the focus out
 * of the field (the leaving comes first, the field shows the kept value again), and what is typed gives back the value it replaced.
 * Test data. e2e: 5051-stop-send.cjs.
 */
import { describe, expect, it } from "vitest";
import { finished, parseBps, parseBpsUpTo, parseCents, parseQuantity, parseQuantityAboveZero, parseRate, parseWholeIn, typedEvent, typedValue, valueBefore, type Parsed } from "../src/ui/numberInput";
import { nextTyped, SEEN_MS, stoppingRows, toldRows, wordsOf, type TypedRows } from "../src/features/estimate/typedRows";

const pct100 = (s: string) => parseBpsUpTo(s, 10000);

/** a field as features/fields.tsx drives it: each text in turn, the value the screen has after it */
function type<V>(start: V, texts: string[], parse: (s: string) => Parsed<V>, shown: string, emptyValue?: V) {
  const from = valueBefore(start);
  let value = start;
  let text = shown;
  from.enter(value);
  for (const s of texts) {
    from.typing(text, s, value);
    text = s;
    const v = typedValue(finished(s, parse), emptyValue);
    const to = v !== undefined ? { v } : from.giveBack(value);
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
  it("a complete value replaced by letters is that value; a right text after a wrong one counts", () => {
    expect(type(0, ["8", "8.", "8.8", "8.87", "8.875", "a"], parseRate, "0")).toBe(88750);
    expect(type(1000, ["1", "15", "150", "15"], pct100, "10")).toBe(1500);
  });
  it("digits put before the number: «5» → «15» → «125» is 5", () => {
    expect(type(500, ["15", "125"], pct100, "5")).toBe(500);
  });
  it("no value before (a cost not written): it comes back as none; a value that was never given back is not «returned»", () => {
    const from = valueBefore<number | undefined>(undefined);
    expect(from.returned(undefined)).toBe(false);
    expect(from.giveBack(1234)).toEqual({ v: undefined });
    expect(from.returned(undefined)).toBe(true);
  });
  it("only its own return is «returned», once", () => {
    const from = valueBefore(10);
    expect(from.giveBack(10)).toBeNull();
    expect(from.giveBack(15)).toEqual({ v: 10 });
    expect(from.returned(10)).toBe(true);
    expect(from.returned(10)).toBe(false);
  });
});

describe("#5065 the settings and the quantities: a wrong text does not change the number", () => {
  const deposit = (s: string): Parsed<number | null> => pct100(s);
  const days = (s: string) => parseWholeIn(s, 1, 180);
  it("the company's deposit: «150» key by key over 10 % is 10 %, not 15; empty — no deposit; a wrong text after it — still none", () => {
    expect(type<number | null>(1000, ["1", "15", "150"], deposit, "10", null)).toBe(1000);
    expect(type<number | null>(1000, [""], deposit, "10", null)).toBeNull();
    expect(type<number | null>(null, ["1", "15", "150"], deposit, "", null)).toBeNull();
  });
  it("«Действует, дней»: 1…180 whole — «200» is not 180, «45x» is not 45, empty and 0 are errors", () => {
    expect(type(15, ["2", "20", "200"], days, "15")).toBe(15);
    expect(type(15, ["4", "45", "45x"], days, "15")).toBe(15);
    expect(type(15, [""], days, "15")).toBe(15);
    expect(type(15, ["3", "30"], days, "15")).toBe(30);
    for (const s of ["0", "181", "1.5", "-3"]) expect(days(s).state, s).toBe("bad");
  });
  it("the quantity of a line: «12x» gives back what was; zero and empty are no quantity; a decimal comma is read", () => {
    expect(type("5", ["1", "12", "12x"], parseQuantityAboveZero, "5")).toBe("5");
    expect(type("5", [""], parseQuantityAboveZero, "5")).toBe("5");
    expect(type("5", ["0", "0,", "0,5"], parseQuantityAboveZero, "5")).toBe("0.5");
    expect(parseQuantityAboveZero("0").state).toBe("bad");
    expect(type("5", [""], parseQuantity, "5", "")).toBe(""); // «nothing has come»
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
    expect(typedEvent("150", pct100)).toBe("over");
    expect(typedEvent("1e5", pct100)).toBe("wrong");
  });
});

describe("#5051 one reading of the comma: the rate as the discount beside it", () => {
  it("the comma is the decimal in both; the decimals are the field's", () => {
    expect(parseRate("0,500")).toEqual({ state: "ok", value: 5000 });
    expect(parseBps("0,500")).toEqual({ state: "ok", value: 50 });
    expect(parseRate("8,25")).toEqual({ state: "ok", value: 82500 });
    expect(parseBps("8,25")).toEqual({ state: "ok", value: 825 });
    expect(parseRate("8,875")).toEqual({ state: "ok", value: 88750 });
    expect(parseBps("8,875")).toEqual({ state: "bad" });
  });
  it("four decimals, up to 100 %; past the ceiling is said as such", () => {
    expect(parseRate("8.875")).toEqual({ state: "ok", value: 88750 });
    expect(parseRate("10.2575")).toEqual({ state: "ok", value: 102575 });
    expect(parseRate("100")).toEqual({ state: "ok", value: 1_000_000 });
    expect(parseRate("")).toEqual({ state: "empty" });
    for (const s of ["100.01", "150"]) expect(parseRate(s), s).toEqual({ state: "bad", over: true });
    for (const s of ["1e5", "abc", "-5", "1.23456"]) expect(parseRate(s), s).toEqual({ state: "bad" });
  });
});

describe("#5051 what stops the press", () => {
  type Step = [Parameters<typeof nextTyped>[1], Parameters<typeof nextTyped>[2], number?];
  /** each step at its moment (ms) */
  const run = (...e: Step[]) => e.reduce<TypedRows>((r, [row, ev, at = 0]) => nextTyped(r, row, ev, at), {});
  const stopped: Step[] = [["discount", "enter"], ["discount", "wrong"], ["discount", "left", 1000]];
  it("wrong, then LEFT (the press took the focus): still stops, the words stay", () => {
    const rows = run(["discount", "enter"], ["discount", "right"], ["discount", "wrong"], ["discount", "left"]);
    expect(stoppingRows(rows, 5000)).toEqual(["discount"]);
    expect(wordsOf(rows.discount)).toBe("bad");
  });
  it("a double press: the stop itself put the cursor in the field — a press begun sooner than SEEN_MS after that is not an answer", () => {
    for (const after of [0, 120, 300, 500, SEEN_MS - 1]) {
      // the web: the press takes the focus out first
      const left = run(...stopped, ["discount", "enter", 1200], ["discount", "left", 1200 + after]);
      expect(stoppingRows(left, 1200 + after + 80), `${after}`).toEqual(["discount"]);
      // released long after: it is the beginning that counts
      expect(stoppingRows(left, 9000), `${after} held`).toEqual(["discount"]);
      // a phone: the press leaves the focus in the field
      expect(stoppingRows(run(...stopped, ["discount", "enter", 1200]), 1200 + after), `${after} phone`).toEqual(["discount"]);
    }
  });
  it("every such press starts the time again", () => {
    const rows = run(...stopped, ["discount", "enter", 1200], ["discount", "left", 1700], ["discount", "enter", 1900], ["discount", "left", 2400]);
    expect(stoppingRows(rows, 2500)).toEqual(["discount"]);
  });
  it("a deliberate press later goes; the words are not red any more", () => {
    const rows = run(...stopped, ["discount", "enter", 1200], ["discount", "left", 1200 + SEEN_MS]);
    expect(stoppingRows(rows, 2000)).toEqual([]);
    expect(wordsOf(rows.discount)).toBe("quiet");
    const inside = run(...stopped, ["discount", "enter", 1200]);
    expect(wordsOf(inside.discount)).toBe("bad");
    expect(stoppingRows(inside, 1200 + SEEN_MS)).toEqual([]);
  });
  it("wrong again after that stops again; entering a field that is still wrong is not an answer", () => {
    expect(stoppingRows(run(...stopped, ["discount", "enter", 1200], ["discount", "left", 3000], ["discount", "enter", 4000], ["discount", "wrong", 4100], ["discount", "left", 9000]), 9999)).toEqual(["discount"]);
    expect(stoppingRows(run(["tax", "wrong"], ["tax", "enter"]), 9999)).toEqual(["tax"]);
  });
  it("a right text, a turned switch: nothing stops, no words; leaving a right field says nothing", () => {
    expect(run(["deposit", "wrong"], ["deposit", "right"])).toEqual({});
    expect(run(["deposit", "enter"], ["deposit", "left"])).toEqual({});
  });
  it("past the ceiling is remembered with the row (its words say the ceiling)", () => {
    expect(run(["discount", "over"], ["discount", "left"]).discount).toEqual({ s: "left", over: true });
    expect(run(["discount", "over"], ["discount", "wrong"]).discount).toEqual({ s: "wrong" });
  });
  it("«.» stops without words until the press says them; the order is the screen's", () => {
    const rows = run(["deposit", "open"], ["discount", "wrong"]);
    expect(wordsOf(rows.deposit)).toBeNull();
    expect(stoppingRows(rows, 0)).toEqual(["discount", "deposit"]);
    expect(wordsOf(toldRows(rows).deposit)).toBe("bad");
    // left by the press: no line comes under the row (the button would move from under the finger), the stop says the words
    const left = nextTyped(rows, "deposit", "left", 0);
    expect(wordsOf(left.deposit)).toBeNull();
    expect(stoppingRows(left, 0)).toEqual(["discount", "deposit"]);
    const told = toldRows(left);
    expect(wordsOf(told.deposit)).toBe("bad");
    expect(stoppingRows(nextTyped(told, "deposit", "enter", 100), 100 + SEEN_MS)).toEqual(["discount"]);
  });
});
