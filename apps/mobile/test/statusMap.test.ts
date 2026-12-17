/**
 * unit:statusMap — #789 / #2707: every database status the app reads keeps its meaning (docs/15-story-map.md §5).
 * The server writes none of the doubtful ones today (a lead's archive is archived_at; an estimate's expiry is the
 * «Истекла» sign on «sent» by validUntil, spec 65); the map must still not lie when a newer server or an import sends them.
 */
import { describe, expect, it } from "vitest";
import { estimateStatus, jobDbCancelled, jobStatus, leadStatus, leadStatusFromDb } from "../src/cloud/statusMap";

describe("lead", () => {
  it("the plain statuses", () => {
    expect(leadStatus).toMatchObject({ new: "new", contacted: "replied", qualified: "replied", inspection_scheduled: "booked", estimate_sent: "estimate_sent", won: "won", lost: "lost", declined: "declined" });
  });
  it("archived: a won lead stays won, our refusal stays declined, else lost (#2707: never «потерян» for a won one)", () => {
    expect(leadStatusFromDb("archived", { won_via: "signature" })).toBe("won");
    expect(leadStatusFromDb("archived", { won_via: "manual" })).toBe("won");
    expect(leadStatusFromDb("archived", { lost_reason: "out_of_service_area" })).toBe("declined");
    expect(leadStatusFromDb("archived", { lost_reason: "junk_spam" })).toBe("declined");
    expect(leadStatusFromDb("archived", { lost_reason: "price_too_high" })).toBe("lost");
    expect(leadStatusFromDb("archived", { lost_reason: "other" })).toBe("lost");
    expect(leadStatusFromDb("archived", {})).toBe("lost");
  });
  it("any other status as the map; an unknown one is new (as before)", () => {
    expect(leadStatusFromDb("contacted", { won_via: "manual" })).toBe("replied");
    expect(leadStatusFromDb("something_newer", {})).toBe("new");
  });
});

describe("estimate", () => {
  it("expired stays «sent» (the «Истекла» sign comes from validUntil, spec 65); cancelled_by_customer is the client's no", () => {
    expect(estimateStatus).toMatchObject({ draft: "draft", sent: "sent", viewed: "sent", expired: "sent", awaiting_countersign: "awaiting_countersign", approved: "approved", declined: "declined", cancelled_by_customer: "declined" });
  });
});

describe("job", () => {
  it("on hold is a started job paused — «в работе», not «назначена» (no date is promised)", () => {
    expect(jobStatus.on_hold).toBe("in_progress");
  });
  it("the rest; cancelled leaves the list (never «готово»)", () => {
    expect(jobStatus).toMatchObject({ draft: "unscheduled", scheduled: "scheduled", in_progress: "in_progress", completed: "done", closed: "done" });
    expect(jobStatus.cancelled).toBeUndefined();
    expect(jobDbCancelled).toContain("cancelled");
  });
});
