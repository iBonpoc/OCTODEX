import { describe, expect, it } from "vitest";
import { cardHint, estimateMain } from "../src/features/card/mainAction";

const base = { role: "director" as const, canSend: true, canCountersign: false };

describe("estimateMain — the one main step of an estimate card (#4810 ч.4, DS §8.9б)", () => {
  it("draft: send for who may send, nothing for who may not", () => {
    expect(estimateMain({ ...base, status: "draft" })).toEqual({ key: "send" });
    expect(estimateMain({ ...base, status: "draft", canSend: false, role: "tech" })).toBeNull();
  });
  it("sent: remind (the office and whoever may send — sales see it), nothing for a tech; an unreachable client takes no reminder", () => {
    expect(estimateMain({ ...base, status: "sent", firstName: "Kevin" })).toEqual({ key: "remind", name: "Kevin" });
    expect(estimateMain({ ...base, status: "sent", role: "sales", firstName: "K" })).toEqual({ key: "remind", name: "K" });
    expect(estimateMain({ ...base, status: "sent", role: "sales", canSend: false })).toBeNull();
    expect(estimateMain({ ...base, status: "sent", role: "tech", canSend: false })).toBeNull();
    expect(estimateMain({ ...base, status: "sent", reachable: false })).toBeNull();
  });
  it("awaiting_countersign: sign for who may sign for the company, nothing else", () => {
    expect(estimateMain({ ...base, status: "awaiting_countersign", canCountersign: true })).toEqual({ key: "sign" });
    expect(estimateMain({ ...base, status: "awaiting_countersign" })).toBeNull();
  });
  it("approved: the unpaid deposit is collected first; then schedule the job (office) or open it", () => {
    expect(estimateMain({ ...base, status: "approved", depositCents: 5000, depositPaid: false })).toEqual({ key: "collect", cents: 5000 });
    expect(estimateMain({ ...base, status: "approved" })).toEqual({ key: "schedule_job" });
    expect(estimateMain({ ...base, status: "approved", jobScheduled: true })).toEqual({ key: "open_job" });
    expect(estimateMain({ ...base, status: "approved", role: "tech" })).toBeNull();
  });
  it("declined: revise for who may send; other statuses none", () => {
    expect(estimateMain({ ...base, status: "declined" })).toEqual({ key: "revise" });
    expect(estimateMain({ ...base, status: "declined", canSend: false })).toBeNull();
    expect(estimateMain({ ...base, status: "expired" as never })).toBeNull();
  });
});

describe("cardHint for an estimate", () => {
  it("no answer: days (never below 0) and the valid-until date, warn", () => {
    expect(cardHint({ kind: "estimate", noReplyDays: 4, validUntil: "2026-12-30" })).toEqual({ key: "estimate_no_reply", days: 4, validUntil: "2026-12-30", tone: "warn" });
    expect(cardHint({ kind: "estimate", noReplyDays: -1 })).toMatchObject({ days: 0 });
  });
  it("waiting for the company's signature and this person may not sign: info; it wins over no answer", () => {
    expect(cardHint({ kind: "estimate", waitOfficeSign: true, noReplyDays: 3 })).toEqual({ key: "estimate_wait_office", tone: "info" });
  });
  it("nothing worth saying — null", () => {
    expect(cardHint({ kind: "estimate" })).toBeNull();
  });
});
