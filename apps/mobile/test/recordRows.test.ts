import { describe, expect, it } from "vitest";
import type { DB, Estimate, Invoice, Job, Visit } from "@/data/types";
import { estimateRow, invoiceRow, jobRow, rowAddress, visitRow, type RowWords } from "@/features/recordRows";

/** #5105: the detailed rows of a visit, a job, an estimate and an invoice — who, when, what, where, status; nothing cut */
const w: RowWords = {
  t: (k, p) => (p ? `${k}(${Object.values(p).join(",")})` : k),
  tn: ((k: string, n: number) => `${k}:${n}`) as never,
  day: (iso) => `D${iso.slice(8, 10)}`,
  dayMid: (iso) => `d${iso.slice(8, 10)}`,
  time: (iso) => `${iso.slice(11, 16)} PM`,
};
const property = { id: "p", address: "1420 Oak Grove Ave", city: "Pasadena, CA 91103" };
const job = { id: "j", propertyId: "p", number: "JOB-1", title: "Bathroom remodel", status: "scheduled", amountCents: 1 } as unknown as Job;
const db = { jobs: [job], properties: [property], members: [{ id: "m", name: "Alex Petrov" }], visits: [], company: {} } as unknown as DB;
const visit = { id: "v", jobId: "j", techId: "m", start: "2099-12-22T16:30:00Z", durationMin: 240, step: "scheduled", checklist: [{ done: false }, { done: true }] } as unknown as Visit;

describe("the detailed rows of a record's lists (#5105)", () => {
  it("the address: the street and the town, never the state and zip", () => expect(rowAddress(property as never)).toBe("1420 Oak Grove Ave, Pasadena"));
  it("a visit: the day; from–to and who; what and where whole; the status with the checklist", () => {
    const r = visitRow(db, visit, w);
    expect(r.title).toBe("line.kind.visit · D22");
    expect(r.subtitle).toContain("Alex Petrov");
    expect(r.subtitle).toMatch(/16:30.*20:30/);
    expect(r.lines).toEqual([{ text: "Bathroom remodel", wrap: true }, { text: "1420 Oak Grove Ave, Pasadena", wrap: true }]);
    expect(r.extra).toBe("c5105.checklist(1,2)");
    expect(r.extraStatus?.label).toBe("st.scheduled");
  });
  it("a job: number and sum, what, where, how many visits and the next one", () => {
    const r = jobRow(db, job, [visit], "$3,420", w);
    expect([r.title, r.value, r.subtitle]).toEqual(["cc.kind.job JOB-1", "$3,420", "Bathroom remodel"]);
    expect(r.lines!.map((x) => x.text)).toEqual(["1420 Oak Grove Ave, Pasadena", "px1.visitsN:1 · c5105.next(d22)"]);
  });
  it("an estimate: who signed and when — the client, then the company; unsigned — when sent", () => {
    const signed = { number: "EST-1", title: "Bath", approval: { signerName: "Sarah", at: "2026-12-14T10:00:00Z" }, countersign: { signerName: "Alex", at: "2026-12-15T10:00:00Z" } } as unknown as Estimate;
    expect(estimateRow(signed, "$1", { status: "ok", label: "ok" }, w).lines!.map((x) => x.text)).toEqual(["c5105.signed(Sarah,d14)", "c5105.signedCo(Alex,d15)"]);
    const sent = { number: "EST-2", sentAt: "2026-12-10T10:00:00Z" } as Estimate;
    expect(estimateRow(sent, "$1", { status: "info", label: "s" }, w).lines!.map((x) => x.text)).toEqual(["c5105.sent(d10)"]);
  });
  it("an invoice: the due date while owed, the day it was paid once paid", () => {
    const owed = { number: "INV-1", totalCents: 100, paidCents: 0, dueDate: "2026-12-13" } as Invoice;
    expect(invoiceRow(owed, "Bath", "$1", { status: "bad", label: "l" }, w).lines![0]!.text).toBe("c5105.dueOn(d13)");
    const paid = { ...owed, paidCents: 100, paidAt: "2026-12-12T10:00:00Z" };
    expect(invoiceRow(paid, "Bath", "$1", { status: "ok", label: "l" }, w).lines![0]!.text).toBe("c5105.paidOn(d12)");
  });
});
