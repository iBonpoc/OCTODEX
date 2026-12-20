/** unit:attentionDeposit — #4989 п.3 (слово основателя 20.12): смета с просьбой депозита отправлена, депозит не оплачен к концу дня →
 *  со следующего дня компании красным в «Требует действия»: «{клиент}: депозит не оплачен — свяжитесь» (этап 0 — руководитель, «да»). */
import { describe, expect, it } from "vitest";
import { buildAttention } from "../src/features/attention";
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate } from "../src/data/types";

const at = (iso: string) => Date.parse(iso);
function dbWith(e: Partial<Estimate>): DB {
  const db = makeSeed();
  db.company = { ...db.company!, timezone: "America/Los_Angeles" };
  const base = db.estimates[0]!;
  db.estimates = [{ ...base, id: "e-dep", status: "sent", depositCents: 50000, depositPaidAt: undefined, validUntil: "2027-01-31", linkRevokedAt: undefined, ...e } as Estimate];
  return db;
}
const dep = (db: DB, role: Parameters<typeof buildAttention>[1] = "director", now: number) => buildAttention(db, role, now).filter((x) => x.refId === "e-dep");

describe("unit:attentionDeposit — #4989 п.3", () => {
  // sent at noon LA on the 20th
  const sent = { sentAt: "2026-12-20T20:00:00Z" };
  it("the day it was sent — nothing yet (the client has the day to pay)", () => {
    expect(dep(dbWith(sent), "director", at("2026-12-21T02:00:00Z")).filter((x) => x.kind === "deposit")).toEqual([]); // 18:00 LA, UTC is the 21st
  });
  it("the next day of the company — red, «депозит не оплачен», the deposit's sum, one line for the estimate", () => {
    const its = dep(dbWith(sent), "director", at("2026-12-21T08:01:00Z")); // 00:01 LA on the 21st
    expect(its.map((x) => x.kind)).toEqual(["deposit"]);
    expect(its[0]).toMatchObject({ status: "bad", chip: "att.depositChip", label: "att.depositSent", amountCents: 50000 });
  });
  it("by the company's midnight, not UTC: sent 23:59 LA → red from 00:01 LA", () => {
    const db = dbWith({ sentAt: "2026-12-21T07:59:00Z" }); // 23:59 LA on the 20th
    expect(dep(db, "director", at("2026-12-21T07:59:30Z")).some((x) => x.kind === "deposit")).toBe(false);
    expect(dep(db, "director", at("2026-12-21T08:01:00Z")).some((x) => x.kind === "deposit")).toBe(true);
  });
  it("paid, no deposit asked, a tech — nothing", () => {
    const later = at("2026-12-22T20:00:00Z");
    expect(dep(dbWith({ ...sent, depositPaidAt: "2026-12-21T01:00:00Z" }), "director", later).some((x) => x.kind === "deposit")).toBe(false);
    expect(dep(dbWith({ ...sent, depositCents: 0 }), "director", later).some((x) => x.kind === "deposit")).toBe(false);
    expect(dep(dbWith(sent), "tech", later)).toEqual([]);
  });
  it("signed on the spot without sending — from the day it was signed", () => {
    const db = dbWith({ status: "approved", sentAt: undefined, approvedAt: "2026-12-20T20:00:00Z" });
    expect(dep(db, "director", at("2026-12-21T02:00:00Z")).some((x) => x.kind === "deposit")).toBe(false);
    expect(dep(db, "dispatcher", at("2026-12-21T09:00:00Z")).map((x) => x.kind)).toEqual(["deposit"]);
  });
  it("the company signs first; an expired estimate is «Истекла» — no deposit line there", () => {
    const later = at("2026-12-22T20:00:00Z");
    expect(dep(dbWith({ ...sent, status: "awaiting_countersign" }), "director", later).map((x) => x.kind)).not.toContain("deposit");
    expect(dep(dbWith({ ...sent, validUntil: "2026-12-21" }), "director", later).map((x) => x.kind)).toEqual(["estimateExpired"]);
  });
  it("no «Без ответа N дн» next to it: one line per estimate", () => {
    const its = dep(dbWith({ sentAt: "2026-12-01T20:00:00Z" }), "director", at("2026-12-21T20:00:00Z"));
    expect(its.map((x) => x.kind)).toEqual(["deposit"]);
  });
  // code- and crm-review 20.12
  it("unsigned (sent) and signed (approved) say different words: the client has not agreed yet / signed, the deposit not paid", () => {
    const later = at("2026-12-22T20:00:00Z");
    expect(dep(dbWith(sent), "director", later)[0]?.label).toBe("att.depositSent");
    expect(dep(dbWith({ status: "approved", sentAt: "2026-12-20T20:00:00Z", approvedAt: "2026-12-20T21:00:00Z" }), "director", later)[0]?.label).toBe("att.deposit");
  });
  it("signed online days after the send — the client has that day to pay (counted from the signing)", () => {
    const db = dbWith({ status: "approved", sentAt: "2026-12-10T20:00:00Z", approvedAt: "2026-12-21T18:00:00Z" });
    expect(dep(db, "director", at("2026-12-21T22:00:00Z")).some((x) => x.kind === "deposit")).toBe(false);
    expect(dep(db, "director", at("2026-12-22T09:00:00Z")).some((x) => x.kind === "deposit")).toBe(true);
  });
  it("a job made from the estimate — the money lives there now (its invoices, the deposit's too): no deposit line, no dead end, no second red line", () => {
    const later = at("2026-12-22T20:00:00Z");
    const a = dbWith({ status: "approved", approvedAt: "2026-12-20T20:00:00Z" });
    a.jobs = [{ ...a.jobs[0]!, id: "j-dep", estimateId: "e-dep" }, ...a.jobs];
    expect(dep(a, "director", later).some((x) => x.kind === "deposit")).toBe(false);
  });
});

