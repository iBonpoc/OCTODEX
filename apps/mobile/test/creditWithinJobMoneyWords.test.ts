/**
 * unit:creditWithinJobMoneyWords — #5161 (migration 20261226310000): the server's refusals «only the money received on the job» are said in
 * their own words, not in the older word they carry in brackets for the released phones. The messages are read from the migration.
 * Red before: «credit_note_money_on_way (credit_note_above_remaining)» was read as «more than is left to refund».
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REFUSALS } from "../../../supabase/functions/stripe-refund/handler";
import { PAID_BY_CREDIT, rejectedOf } from "../src/data/outboxRejected";
import { CREDIT_FINAL, creditNoteError } from "../src/features/payments/creditNote";
import { FINAL_REFUSALS, refundError } from "../src/features/payments/refund";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

const sql = readFileSync(resolve(__dirname, "../../../supabase/migrations/20261226310000_credit_within_job_money.sql"), "utf8");
const said = [...sql.matchAll(/raise exception '((\w+) \((\w+)\))'/g)].map((m) => ({ message: m[1]!, word: m[2]!, older: m[3]! }));
/** the app has no «void a payment» — this one is not met there */
const NOT_IN_APP = "payment_credited_elsewhere";
const dicts = { en, ru, es } as unknown as Record<string, Record<string, string>>;

describe("unit:creditWithinJobMoneyWords", () => {
  it("the migration says exactly these (a new one — add its words here)", () => {
    expect(said.map((x) => x.word).sort()).toEqual(["credit_note_above_job_money", "credit_note_money_on_way", NOT_IN_APP, "refund_credited_elsewhere"].sort());
  });
  it.each(said.filter((x) => x.word !== NOT_IN_APP))("$message: the credit note's own word, final, in three languages", ({ message, word, older }) => {
    expect(creditNoteError(message)).toBe(word);
    expect(CREDIT_FINAL).toContain(word);
    for (const [l, d] of Object.entries(dicts)) {
      expect(d[`cn.err.${word}`], l).toBeTruthy();
      expect(d[`cn.err.${word}`], l).not.toBe(d[`cn.err.${older}`]);
    }
  });
  it("an ordinary refund: its own word, final — the next try is a new refund; by card the server function passes the same word", () => {
    const m = said.find((x) => x.word === "refund_credited_elsewhere")!;
    expect(refundError(m.message)).toBe(m.word);
    expect(FINAL_REFUSALS).toContain(m.word);
    for (const [l, d] of Object.entries(dicts)) expect(d[`mny.refund.err.${m.word}`], l).toBeTruthy();
    // whole: a released phone knows only the word in the brackets
    const passed = REFUSALS.find((w) => m.message.includes(w));
    expect(passed).toBe(m.message);
    expect([refundError(passed), creditNoteError(passed)]).toEqual([m.word, m.word]);
  });
  it("the older words alone are read as before", () => {
    expect(creditNoteError("credit_note_above_remaining")).toBe("credit_note_above_remaining");
    expect(refundError("refund_above_available")).toBe("refund_above_available");
    expect(REFUSALS.find((w) => "refund_above_available".includes(w))).toBe("refund_above_available");
  });
  it("a void refused for a credit: «void that invoice first», not «refund the payment»; the same hint with other words — as before", () => {
    const raised = /raise exception '(invoice % was paid by (?:[^']|\'\')*)'/.exec(sql)![1]!.replaceAll("''", "'").replace("%", "INV-0007");
    expect(raised).toContain(PAID_BY_CREDIT);
    const item = { id: "o1", op: { k: "invoice.void", id: "i9", jobId: "j3", reason: "wrong", totalCents: 100 } } as never;
    const card = (message: string) => rejectedOf(item, message, Date.parse("2026-12-25T12:00:00Z"), null, "invoice_has_payments");
    expect(card(raised)).toMatchObject({ what: "invoice", href: "/invoice/i9", labelKey: "inv.void.rej.title", reason: "invoice_paid_by_credit" });
    expect(card("invoice INV-0007 has payments")).toMatchObject({ reason: "invoice_has_payments" });
  });
});
