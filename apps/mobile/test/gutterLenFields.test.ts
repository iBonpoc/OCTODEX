import { describe, expect, it } from "vitest";
import { blankVals, fmtMetric, fracText, ftInText, inchesDone, lenText, lenVals, marksOf, mmParts, normFrac, parseFrac, readVals, valsOfMarks } from "../src/modules/gutters/draw/lenFields";

// #3319 (founder 09.12 «да», mock-up v3; #3883 — a field in metric too, the lengths in m/cm/mm)
describe("the fraction typed by digits", () => {
  it("reads 3/16, 3\\16, 1/2, 0 and empty", () => {
    expect(parseFrac("3/16")).toBe(3);
    expect(parseFrac("3\\16")).toBe(3);
    expect(parseFrac(" 1 / 2 ")).toBe(8);
    expect(parseFrac("7/8")).toBe(14);
    expect(parseFrac("")).toBe(0);
    expect(parseFrac("0")).toBe(0);
  });
  it("refuses 3/17, 5/0, 16/16, 2/2, text", () => {
    for (const s of ["3/17", "5/0", "16/16", "2/2", "abc", "/", "3/", "1/3"]) expect(parseFrac(s), s).toBeNull();
  });
  it("normalises when the focus leaves: 3\\16 → 3/16, 8/16 → 1/2, a wrong one stays", () => {
    expect(normFrac("3\\16")).toBe("3/16");
    expect(normFrac("8/16")).toBe("1/2");
    expect(normFrac("4/8")).toBe("1/2");
    expect(normFrac("3/17")).toBe("3/17");
    expect(normFrac("0")).toBe("");
  });
  it("one way of writing: 1/2, 3/8, 3/16 — no glyphs", () => {
    expect(fracText(8)).toBe("1/2");
    expect(fracText(6)).toBe("3/8");
    expect(fracText(3)).toBe("3/16");
    expect(fracText(0)).toBe("");
  });
});

describe("the fields of each unit", () => {
  it("ft+in: 23′ 11 3/16″", () => {
    const n = 23 * 12 + 11 + 3 / 16;
    expect(lenVals(n, "ftin")).toEqual({ ft: "23", in: "11", frac: "3/16" });
    expect(readVals({ ft: "23", in: "11", frac: "3\\16" }, "ftin")).toEqual({ len: n, bad: null });
  });
  it("inches: 159 1/2 and the line under them «= 13′ 3 1/2″»", () => {
    expect(lenVals(159.5, "in")).toEqual({ in: "159", frac: "1/2" });
    expect(readVals({ in: "159", frac: "1/2" }, "in")).toEqual({ len: 159.5, bad: null });
    expect(ftInText(159.5)).toBe("13′ 3 1/2″");
    expect(ftInText(156)).toBe("13′");
    expect(ftInText(0.5)).toBe("1/2″");
  });
  it("cm: cm + mm; m: m + cm + mm; mm: one field (#3883)", () => {
    expect(mmParts(105, "cm")).toEqual({ cm: "10", mm: "5" });
    expect(mmParts(10085, "m")).toEqual({ m: "10", cm: "8", mm: "5" });
    expect(mmParts(7290, "mm")).toEqual({ mm: "7290" });
    expect(readVals({ m: "10", cm: "8", mm: "5" }, "m").len).toBe(Math.round((10085 / 25.4) * 16) / 16);
    expect(readVals({ mm: "7,290" }, "mm").len).toBe(Math.round((7290 / 25.4) * 16) / 16);
  });
  it("a unit switch shows the same length: 41′ 1″ in m, cm, mm", () => {
    const n = 493;
    expect(lenVals(n, "m")).toEqual({ m: "12", cm: "52", mm: "2" });
    expect(lenVals(n, "cm")).toEqual({ cm: "1252", mm: "2" });
    expect(lenVals(n, "mm")).toEqual({ mm: "12522" });
    expect(lenVals(n, "in")).toEqual({ in: "493", frac: "" });
  });
});

describe("what is wrong — named, «Применить» waits", () => {
  it("12″ or more in ft+in, a wrong fraction, cm ≥ 100 in m, mm ≥ 10 in m/cm, nothing", () => {
    expect(readVals({ ft: "3", in: "12", frac: "" }, "ftin").bad).toBe("in12");
    expect(readVals({ ft: "3", in: "5", frac: "3/17" }, "ftin").bad).toBe("frac");
    expect(readVals({ ft: "3", in: "5", frac: "5/0" }, "ftin").bad).toBe("frac");
    expect(readVals({ m: "1", cm: "100", mm: "0" }, "m").bad).toBe("cm100");
    expect(readVals({ cm: "10", mm: "10" }, "cm").bad).toBe("mm10");
    expect(readVals({ ft: "0", in: "0", frac: "" }, "ftin").bad).toBe("len");
    expect(readVals({ mm: "abc" }, "mm").bad).toBe("len");
  });
  it("inches alone may be 12 and more", () => {
    expect(readVals({ in: "260", frac: "" }, "in")).toEqual({ len: 260, bad: null });
  });
});

describe("the tape and the lengths say the unit picked — metric never in feet (#3883)", () => {
  it("lenText", () => {
    expect(lenText(10085 / 25.4, "m")).toBe("10 m 8 cm 5 mm");
    expect(lenText(105 / 25.4, "cm")).toBe("10 cm 5 mm");
    expect(lenText(7290 / 25.4, "mm")).toBe("7,290 mm");
    expect(lenText(159.5, "in")).toBe("159 1/2″");
    expect(lenText(159.5, "ftin")).toBe("13′ 3 1/2″");
    expect(fmtMetric(2000, "m")).toBe("2 m");
    expect(fmtMetric(0, "cm")).toBe("0 mm");
    // the app's words (design-review №1): «10 м 8 см 5 мм» beside the fields «м · см · мм»
    expect(lenText(10085 / 25.4, "m", { m: "м", cm: "см", mm: "мм" })).toBe("10 м 8 см 5 мм");
  });
  it("the tape steps by 1 mm in metric, by 1/16″ otherwise; its marks give the fields", () => {
    expect(marksOf(1, "mm")).toBe(25);
    expect(marksOf(1, "ftin")).toBe(16);
    expect(valsOfMarks(1002, "m")).toEqual({ m: "1", cm: "0", mm: "2" });
    expect(valsOfMarks(16 * 13 + 3, "ftin")).toEqual({ ft: "1", in: "1", frac: "3/16" });
  });
});

describe("the inches typed to the end go to the fraction", () => {
  it("2–9, 0, 10, 11 — done; 1 waits", () => {
    for (const s of ["0", "2", "9", "10", "11"]) expect(inchesDone(s), s).toBe(true);
    for (const s of ["1", "", "12"]) expect(inchesDone(s), s).toBe(false);
  });
});

// #3920: a wrong input frames its own field (DS §11 п.2); a length out of range frames the whole row
import { badFields } from "../src/modules/gutters/draw/lenFields";
describe("the wrong field's frame (#3920)", () => {
  it("names the field the error is in", () => {
    expect(badFields("in12", "ftin")).toEqual(["in"]);
    expect(badFields("frac", "in")).toEqual(["frac"]);
    expect(badFields("cm100", "m")).toEqual(["cm"]);
    expect(badFields("mm10", "cm")).toEqual(["mm"]);
  });
  it("a length out of range — every field of the unit; none — none", () => {
    expect(badFields("len", "ftin")).toEqual(["ft", "in", "frac"]);
    expect(badFields("len", "mm")).toEqual(["mm"]);
    expect(badFields(null, "ftin")).toEqual([]);
  });
});

// #4163 (the button «По рисунку» is gone — its way back): every field of the unit emptied is no wrong length but «the line's own one»
describe("the fields emptied — the line's own length again (#4163)", () => {
  it("blank only when every field of the unit is empty (spaces too)", () => {
    expect(blankVals({ ft: "", in: "", frac: "" }, "ftin")).toBe(true);
    expect(blankVals({ ft: " ", in: "", frac: "" }, "ftin")).toBe(true);
    expect(blankVals({ ft: "", in: "6", frac: "" }, "ftin")).toBe(false);
    expect(blankVals({ ft: "0", in: "", frac: "" }, "ftin")).toBe(false);
    expect(blankVals({ in: "", frac: "" }, "in")).toBe(true);
    expect(blankVals({ m: "", cm: "", mm: "" }, "m")).toBe(true);
    expect(blankVals({ mm: "12" }, "mm")).toBe(false);
    // a field of another unit does not count: only the unit's own fields
    expect(blankVals({ ft: "3", mm: "" }, "mm")).toBe(true);
  });
  it("what the fields read when empty is a wrong length — so the window must ask blankVals first", () => {
    expect(readVals({ ft: "", in: "", frac: "" }, "ftin").bad).not.toBeNull();
  });
});
