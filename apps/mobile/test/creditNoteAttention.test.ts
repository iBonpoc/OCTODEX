/**
 * unit:creditNoteAttention — #3867 (spec 82 §15.7): «Требует внимания» of a credit note — the office's card «Кредит-нота CN-… $X —
 * вернуть или зачесть?»; 30 days without a move — up again («кредит лежит N дн.»); a refund by it that did not go through — its
 * own card, first; «в следующий счёт» or nothing left — none; the tech and sales — none. It opens the credit note.
 */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import { CREDIT_STALE_DAYS, attentionHref, buildAttention } from "../src/features/attention";
import type { CreditNote, DB } from "../src/data/types";

const NOW = Date.parse("2026-12-09T20:00:00Z");
const note = (over: Partial<CreditNote> = {}): CreditNote => ({
  id: "cn1", number: "CN-0001", customerId: "c1", jobId: "j1", changeOrderId: "co1", amountCents: 20000, taxCents: 0,
  refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: new Date(NOW - 2 * 86_400_000).toISOString(), ...over,
});
const db = (n: CreditNote, more: Partial<DB> = {}): DB => ({ ...makeSeed(), creditNotes: [n], ...more });
const cn = (d: DB, role: "director" | "dispatcher" | "tech" | "sales" = "director") => buildAttention(d, role, NOW).filter((x) => x.kind === "creditNote");

describe("unit:creditNoteAttention — #3867", () => {
  it("an open credit note: one card for the office, the sum left, it opens the credit note", () => {
    const items = cn(db(note({ appliedCents: 5000 })));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ label: "cn.att.open", status: "warn", amountCents: 15000 });
    expect(attentionHref(items[0]!)).toBe("/credit-note/cn1");
    expect(cn(db(note()), "dispatcher")).toHaveLength(1);
  });
  it(`${CREDIT_STALE_DAYS} days without a move: up again with its own words`, () => {
    const items = cn(db(note({ createdAt: new Date(NOW - (CREDIT_STALE_DAYS + 1) * 86_400_000).toISOString() })));
    expect(items[0]).toMatchObject({ label: "cn.att.stale" });
    expect(items[0]!.score).toBeGreaterThan(cn(db(note()))[0]!.score);
  });
  it("a refund by it that did not go through: its own card, bad, above the others", () => {
    const failed = { id: "x1", kind: "credit_note.refund_failed" as const, customer: "Ann", creditNoteId: "cn1", number: "CN-0001", at: new Date(NOW).toISOString() };
    const items = cn(db(note(), { notices: [failed] }));
    expect(items[0]).toMatchObject({ label: "cn.att.failed", status: "bad" });
  });
  it("closed, «в следующий счёт» — none; the tech and sales — none", () => {
    expect(cn(db(note({ status: "closed", refundedCents: 20000 })))).toEqual([]);
    expect(cn(db(note({ autoCredit: true })))).toEqual([]);
    // «в следующий счёт» with no invoice to take it for 30 days — up again (never a forever credit; code review Ж1)
    expect(cn(db(note({ autoCredit: true, createdAt: new Date(NOW - (CREDIT_STALE_DAYS + 1) * 86_400_000).toISOString() })))[0]).toMatchObject({ label: "cn.att.stale" });
    expect(cn(db(note()), "tech")).toEqual([]);
    expect(cn(db(note()), "sales")).toEqual([]);
  });
});
