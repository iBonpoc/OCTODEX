/**
 * «Блин, зависло» (founder 01.01): a formatter of Intl is slow to make (the engine loads the zone), and these run for every lead
 * and visit on every render — the lead's card checked the company's zone by making a new one each time (300 leads: 0.7 s of the
 * start on a slowed phone, 0.4 s of every half-minute tick). One per (zone, options); a second call makes none.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clientDate, companyTime, companyTz } from "../src/features/scheduleSettings";
import { validZone } from "../src/features/zone";

const Real = Intl.DateTimeFormat;
let made = 0;
beforeAll(() => {
  Intl.DateTimeFormat = class extends Real {
    constructor(...a: ConstructorParameters<typeof Real>) {
      super(...a);
      made += 1;
    }
  } as typeof Real;
});
afterAll(() => {
  Intl.DateTimeFormat = Real;
});

describe("the company's zone and clock do not make a formatter per call", () => {
  const iso = "2026-11-06T20:05:00.000Z";
  it("companyTz: a zone is checked once, a bad one too", () => {
    companyTz({ timezone: "America/Denver" });
    validZone("Mars/Olympus");
    made = 0;
    for (let i = 0; i < 300; i++) {
      expect(companyTz({ timezone: "America/Denver" })).toBe("America/Denver");
      expect(companyTz({ timezone: "Mars/Olympus" })).toBe("America/Los_Angeles");
    }
    expect(made).toBe(0);
  });
  it("companyTime and clientDate: the same words, no new formatter", () => {
    expect(companyTime(iso, "America/Denver")).toBe("1:05 PM");
    expect(clientDate(iso, "America/Denver")).toBe("Fri, Nov 6");
    // an unknown zone — Los Angeles, as before
    expect(companyTime(iso, "Mars/Olympus")).toBe("12:05 PM");
    expect(clientDate(iso, "Mars/Olympus")).toBe("Fri, Nov 6");
    made = 0;
    for (let i = 0; i < 50; i++) {
      companyTime(iso, "America/Denver");
      clientDate(iso, "America/Denver");
      companyTime(iso, "Mars/Olympus");
      clientDate(iso, "Mars/Olympus");
    }
    expect(made).toBe(0);
  });
});
