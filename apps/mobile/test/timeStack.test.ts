import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { timeLabel } from "../src/features/zone";
import { meridiemParts } from "../src/ui/timeStackRule";

/** #3655 (founder 02.12, #3653: «В календаре, да, должны быть, в столбик, AM, PM»): the time of a visit — digits + AM/PM in a column */
describe("TimeStack: «8:30 AM» → the digits and two letters (DS §12 «Время и интервал»)", () => {
  it("splits the 12-hour en-US time into the digits and the letters; said whole", () => {
    expect(meridiemParts("8:30 AM")).toEqual({ digits: "8:30", letters: ["A", "M"], said: "8:30 AM" });
    expect(meridiemParts("12:30 PM")).toEqual({ digits: "12:30", letters: ["P", "M"], said: "12:30 PM" });
    expect(meridiemParts("10:00 am")).toEqual({ digits: "10:00", letters: ["A", "M"], said: "10:00 AM" });
    expect(meridiemParts("5 p.m.")).toEqual({ digits: "5", letters: ["P", "M"], said: "5 PM" });
  });
  it("no AM / PM — the text as it is (24-hour, a word ending in «am» is not a time)", () => {
    expect(meridiemParts("14:00")).toEqual({ digits: "14:00", letters: null, said: "14:00" });
    expect(meridiemParts("Весь день")).toEqual({ digits: "Весь день", letters: null, said: "Весь день" });
    expect(meridiemParts("Program")).toEqual({ digits: "Program", letters: null, said: "Program" });
  });
  it("the app's formatter (en-US 12-hour on every language) always gives a column", () => {
    for (const iso of ["2026-12-02T16:30:00Z", "2026-12-02T20:30:00Z", "2026-12-03T07:05:00Z"]) {
      const p = meridiemParts(timeLabel(iso, "America/Los_Angeles"));
      expect(p.letters, timeLabel(iso, "America/Los_Angeles")).not.toBeNull();
      expect(p.digits).toMatch(/^\d{1,2}:\d{2}$/);
    }
    expect(meridiemParts(timeLabel("2026-12-02T16:30:00Z", "America/Los_Angeles")).said).toBe("8:30 AM");
  });
});

describe("TimeStack — only the calendar (#3655; design-reviewer: on «Главная» the 6–8 pt letters are not read)", () => {
  const src = (f: string) => readFileSync(join(__dirname, "../src", f), "utf8");
  it("a row's time lead draws TimeStack only when `stack`; the calendar row (План «День» / «Неделя») asks for it", () => {
    const list = src("ui/groupedList.tsx");
    expect(list).toMatch(/lead\.stack \? \(\s*(\/\/[^\n]*\n\s*)?<TimeStack size="lg" text=\{lead\.time\}/);
    expect(src("features/PlanParts.tsx")).toMatch(/\{ time: time\(x\.start\), stack: true \}/);
    expect(src("ui/figures.tsx")).toMatch(/<TimeStack text=\{from\}/);
  });
  it("«Главная» and «Мой день» keep the time as text: «8:30» over «AM», the next visit's hours «1:30–3:30 PM» in one line", () => {
    for (const f of ["app/(tabs)/today.tsx", "app/(tabs)/visits.tsx"]) {
      expect(src(f), f).toMatch(/sub: [a-zA-Z.()]+\.bottom/);
      expect(src(f), f).not.toMatch(/stack: true/);
    }
    expect(src("ui/nowCard.tsx")).not.toMatch(/TimeStack/);
  });
  it("the hour column is a MINIMUM width (a larger system text grows it, never runs into the name — DS §4.3)", () => {
    const list = src("ui/groupedList.tsx");
    expect(list).toMatch(/minWidth: lead\.stack \? component\.listRow\.timeStackW : component\.listRow\.timeW/);
    expect(list).not.toMatch(/width: component\.listRow\.timeW/);
  });
});
