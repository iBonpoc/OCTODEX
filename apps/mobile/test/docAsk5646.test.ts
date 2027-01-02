/** #5646 PR 2: «открыл окно» — не «отправил», for a reminder of an invoice or of an estimate already sent. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { Activity, DB, DocOpen, Estimate, Invoice } from "../src/data/types";
import { pendingDocOpen } from "../src/features/comms/docAsk";

const T = (h: number) => `2026-11-04T${String(h).padStart(2, "0")}:00:00.000Z`;
const seed = makeSeed();
const inv: Invoice = { ...seed.invoices[0]!, id: "I", sentAt: T(5), totalCents: 10000, paidCents: 0 };
const est: Estimate = { ...seed.estimates[0]!, id: "E", status: "sent", sentAt: T(5) };
const open = (o: Partial<DocOpen> = {}): DocOpen => ({ id: "o1", docType: "invoice", docId: "I", memberId: "me", channel: "sms", openedAt: T(10), ...o });
const act = (a: Partial<Activity>): Activity => ({ id: "a1", subjectType: "customer", subjectId: inv.customerId, kind: "sms", at: T(11), actorId: "me", direction: "out", meta: { invoiceId: "I" }, ...a });
type D = Pick<DB, "invoices" | "estimates" | "activities" | "attentionSnoozes" | "docOpens">;
const db = (p: Partial<D> = {}): D => ({ invoices: [inv], estimates: [est], activities: [], attentionSnoozes: [], docOpens: [open()], ...p });
const ask = (p: Partial<D> = {}) => pendingDocOpen(db(p), "invoice", "I", "me")?.id;

describe("pendingDocOpen", () => {
  it("said already on another phone (outcome) — no question", () => expect(ask({ docOpens: [open({ outcome: "sent" })] })).toBeUndefined());
  it("hangs after an opening", () => expect(ask()).toBe("o1"));
  it("the event with the opening's id answers it", () => expect(ask({ activities: [act({ id: "o1", at: T(10) })] })).toBeUndefined());
  it("a later reminder of this document by anyone answers it; of another document does not", () => {
    expect(ask({ activities: [act({ actorId: "other" })] })).toBeUndefined();
    expect(ask({ activities: [act({ meta: { invoiceId: "J" } })] })).toBe("o1");
    expect(ask({ activities: [act({ at: T(9), meta: { invoiceId: "I", confirmed_at: T(11) } })] })).toBeUndefined();
    expect(ask({ activities: [act({ at: T(9) })] })).toBe("o1");
  });
  it("nothing to remind about — no question: paid, voided", () => {
    expect(ask({ invoices: [{ ...inv, paidCents: 10000 }] })).toBeUndefined();
    expect(ask({ invoices: [{ ...inv, status: "void" }] })).toBeUndefined();
  });
  it("an estimate: only while the client can answer", () => {
    const of = (status: Estimate["status"]) => pendingDocOpen(db({ estimates: [{ ...est, status }], docOpens: [open({ docType: "estimate", docId: "E" })] }), "estimate", "E", "me")?.id;
    expect(of("sent")).toBe("o1");
    expect(of("approved")).toBeUndefined();
    expect(of("declined")).toBeUndefined();
  });
  it("«Позже» after the opening ends the question", () => {
    expect(ask({ attentionSnoozes: [{ itemId: "inv-I", until: T(13), at: T(10) }] })).toBe("o1");
    expect(ask({ attentionSnoozes: [{ itemId: "inv-I", until: T(13), at: T(11) }] })).toBeUndefined();
  });
  it("each person their own, the latest one", () => {
    const opens = [open(), open({ id: "o2", openedAt: T(11) }), open({ id: "o3", memberId: "other", openedAt: T(12) })];
    expect(ask({ docOpens: opens })).toBe("o2");
  });
});
