import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { timeLabel } from "../src/features/zone";
import { meridiemParts, rangeEnds } from "../src/ui/timeStackRule";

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
  it("a range «8:30–12:30 PM» has two ends; a word or one time — one", () => {
    expect(rangeEnds("8:30–12:30 PM")).toEqual(["8:30", "12:30 PM"]);
    expect(rangeEnds("10:00 AM–1:00 PM")).toEqual(["10:00 AM", "1:00 PM"]);
    expect(rangeEnds("Весь день")).toEqual(["Весь день"]);
    expect(rangeEnds("8:30 AM")).toEqual(["8:30 AM"]);
  });
});

describe("TimeStack is the one way a visit's time stands alone (#3655)", () => {
  const src = (f: string) => readFileSync(join(__dirname, "../src", f), "utf8");
  it("a row's time lead, the Day's plate and the next visit's hours draw TimeStack", () => {
    expect(src("ui/groupedList.tsx")).toMatch(/<TimeStack size="lg" text=\{lead\.time\}/);
    expect(src("ui/figures.tsx")).toMatch(/<TimeStack text=\{from\}/);
    expect(src("ui/nowCard.tsx")).toMatch(/<TimeStack text=\{end\}/);
  });
  it("no screen splits «8:30» from «AM» for a row lead any more (the old «AM» line under the hour)", () => {
    for (const f of ["features/PlanParts.tsx", "app/(tabs)/today.tsx", "app/(tabs)/visits.tsx"]) expect(src(f), f).not.toMatch(/sub: [a-z]+\.bottom/);
  });
});
