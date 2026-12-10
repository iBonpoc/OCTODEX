/** unit:creditNoteDoors — #3867 (spec 82 §15.7, rule 6): the credit note's doors are the server's only — offline the person is
 *  told «нужна сеть» at once and nothing is sent or queued; the server's refusals and «no answer» are our words. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { fn: string; args: unknown }[] = [];
let answer: { data: unknown; error: { code?: string; message?: string } | null } = { data: null, error: null };
vi.mock("../src/cloud/client", () => ({
  supabase: {
    rpc: async (fn: string, args: unknown) => (calls.push({ fn, args }), answer),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
import { creditNoteApply, creditNoteAuto, creditNoteRefund, creditNoteRefundStripe } from "../src/cloud/creditNote";

const REF = { creditNoteId: "cn1", paymentId: "p1", amountCents: 100, reason: null, key: "k-cn-000001" };
beforeEach(() => {
  calls.length = 0;
  answer = { data: null, error: null };
});

describe("unit:creditNoteDoors", () => {
  it("offline: «нужна сеть» at once, nothing sent", async () => {
    expect(await creditNoteRefund({ ...REF, online: false })).toEqual({ ok: false, error: "offline" });
    expect(await creditNoteRefundStripe({ ...REF, online: false })).toEqual({ ok: false, error: "offline" });
    expect(await creditNoteApply({ creditNoteId: "cn1", invoiceId: "i1", amountCents: 100, online: false })).toEqual({ ok: false, error: "offline" });
    expect(await creditNoteAuto({ creditNoteId: "cn1", on: true, online: false })).toEqual({ ok: false, error: "offline" });
    expect(calls).toEqual([]);
  });
  it("online: the door with its arguments; the note's state back", async () => {
    answer = { data: { credit_note: { status: "open", remaining_cents: 900 } }, error: null };
    expect(await creditNoteApply({ creditNoteId: "cn1", invoiceId: "i1", amountCents: 100, online: true })).toEqual({ ok: true, remainingCents: 900, status: "open" });
    expect(calls).toEqual([{ fn: "credit_note_apply", args: { p_credit_note_id: "cn1", p_invoice_id: "i1", p_amount_cents: 100 } }]);
  });
  it("the server's words → ours; no SQLSTATE (no answer) → retry_later; 42501 → not_allowed / company_closed", async () => {
    answer = { data: null, error: { code: "23514", message: "credit_note_above_remaining" } };
    expect(await creditNoteRefund({ ...REF, online: true })).toEqual({ ok: false, error: "credit_note_above_remaining" });
    answer = { data: null, error: { message: "Failed to fetch" } };
    expect(await creditNoteAuto({ creditNoteId: "cn1", on: true, online: true })).toEqual({ ok: false, error: "retry_later" });
    answer = { data: null, error: { code: "42501", message: "only owner/admin can refund" } };
    expect(await creditNoteRefund({ ...REF, online: true })).toEqual({ ok: false, error: "not_allowed" });
    answer = { data: null, error: { code: "42501", message: "the company is closed" } };
    expect(await creditNoteApply({ creditNoteId: "cn1", invoiceId: "i1", amountCents: 1, online: true })).toEqual({ ok: false, error: "company_closed" });
  });
});
