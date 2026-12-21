/**
 * unit:estimateValid15 — #4989 п.1 (founder 20.12: «estimate действует 15 дней»): a company that never set «Смета
 * действует, дней» — 15 days (was 7) in the demo, in a company read from the server and in the «valid until» of a send;
 * the company's own setting still wins. The server's default is the same (T4989). Red before the fix: 7. Test data.
 */
import { describe, expect, it } from "vitest";
import { companyFromDb } from "../src/cloud/companyMap";
import { validUntilFor } from "../src/features/estimateSign";
import { makeSeed } from "../src/data/seed";

const now = new Date("2026-12-10T20:00:00Z"); // noon in LA

describe("unit:estimateValid15 — #4989", () => {
  it("a company from the server without valid_days: 15", () => {
    expect(companyFromDb({ id: "co-1", name: "Co", estimate_settings: {} }, undefined, [], []).estimate.validDays).toBe(15);
    expect(companyFromDb({ id: "co-1", name: "Co", estimate_settings: { valid_days: 30 } }, undefined, [], []).estimate.validDays).toBe(30);
  });
  it("the demo company: 15", () => {
    expect(makeSeed().company!.estimate.validDays).toBe(15);
  });
  it("«valid until» of a send without the setting: the company's day + 15; its own days still win", () => {
    expect(validUntilFor({ estimate: {} as never, timezone: "America/Los_Angeles" }, now)).toBe("2026-12-25");
    expect(validUntilFor({ estimate: { validDays: 7, depositBps: null }, timezone: "America/Los_Angeles" }, now)).toBe("2026-12-17");
  });
});
