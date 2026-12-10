/** unit:notices — the office notice «running late» (docs/specs/03 П3c, решение 5): computed, two texts, gone on site. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { DB, Visit } from "../src/data/types";
import { LATE_NOTICES_MAX, lateNotices } from "../src/features/lateNotice";
import { translate } from "../src/i18n/translate";
import fs from "node:fs";
import path from "node:path";
import { NOTICE_ICON, noticeText } from "../src/features/noticeText";
import type { Notice, NoticeKind } from "../src/data/types";

// local noon: the visits below are today on any machine
const noon = new Date(); noon.setHours(12, 0, 0, 0);
const NOW = noon.getTime();
const min = (m: number) => new Date(NOW + m * 60_000).toISOString();
const base = makeSeed();
const prop = base.properties[0]!;
const client = base.customers.find((c) => c.id === prop.customerId)!;
const tech = base.members.find((m) => m.id === "m-ivan")!;
const V = (id: string, p: Partial<Visit>): Visit => ({ id, propertyId: prop.id, techId: "m-ivan", assigneeIds: ["m-ivan"], start: min(-20), durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0, ...p });
const db = (visits: Visit[]) => ({ ...base, visits }) as DB;

describe("unit:notices — visit.late", () => {
  it("not left: names the tech, the client and the start", () => {
    const [n] = lateNotices(db([V("a", {})]), "director", NOW);
    expect(n).toMatchObject({ kind: "visit.late", visitId: "a", tech: tech.name, customer: client.name, late: "not_left", lateAt: min(-20) });
  });
  it("on the way: since when the tech left", () => {
    const [n] = lateNotices(db([V("a", { step: "en_route", enRouteAt: min(-10) })]), "dispatcher", NOW);
    expect(n).toMatchObject({ late: "en_route", lateAt: min(-10) });
  });
  it("gone on site and for anyone who does not plan", () => {
    expect(lateNotices(db([V("a", { step: "on_site" })]), "director", NOW)).toEqual([]);
    expect(lateNotices(db([V("a", {})]), "tech", NOW)).toEqual([]);
    expect(lateNotices(db([V("a", {})]), "sales", NOW)).toEqual([]);
  });
  it("the texts, with the time in en-US", () => {
    const p = { tech: "Ivan", client: "Ann Lee", time: "11:40 AM" };
    expect(translate("ru", "late.notice.enRoute", p)).toBe("Ivan опаздывает на Ann Lee, в пути с 11:40 AM");
    expect(translate("ru", "late.notice.notLeft", p)).toBe("Ivan опаздывает на Ann Lee, не выехал · начало 11:40 AM");
    expect(translate("en", "late.notice.enRoute", p)).toBe("Ivan is running late to Ann Lee, on the way since 11:40 AM");
  });
  it("the same window as «Требует внимания»: yesterday's visit is not «running late» today", () => {
    expect(lateNotices(db([V("a", { start: min(-24 * 60) })]), "director", NOW)).toEqual([]);
  });
  // decided 06.11: the tech is late whatever the date (before, an 11:50 PM visit was gone at the company's midnight)
  it("after midnight an 11:50 PM visit running into today is still late; one that ended before midnight is gone (one window)", () => {
    // the company's midnight (Los Angeles, PST): 00:05 on Nov 6 = 08:05 UTC — whatever the phone's zone (П4a)
    const mid = new Date("2026-11-06T08:05:00.000Z");
    const late = new Date(mid.getTime() - 15 * 60_000).toISOString(); // 11:50 PM yesterday, 60 min → till 12:50 AM
    expect(lateNotices(db([V("a", { start: late, durationMin: 60 })]), "director", mid.getTime()).map((n) => n.visitId)).toEqual(["a"]);
    const ended = new Date(mid.getTime() - 125 * 60_000).toISOString(); // 10:00 PM yesterday, 60 min → till 11:00 PM
    expect(lateNotices(db([V("b", { start: ended, durationMin: 60 })]), "director", mid.getTime())).toEqual([]);
  });
  it("the tech's name from everyone on it when techId is empty; the lead's name for an inspection without a client", () => {
    const lead = base.leads.find((l) => !l.customerId) ?? base.leads[0]!;
    const [n] = lateNotices(db([V("a", { techId: null, assigneeIds: ["m-ivan"], propertyId: undefined, leadId: lead.id, kind: "inspection" })]), "director", NOW);
    expect(n).toMatchObject({ tech: tech.name });
    if (!lead.customerId) expect(n!.customer).toBe(lead.name);
  });
  it("at most a few cards", () => {
    const many = Array.from({ length: LATE_NOTICES_MAX + 3 }, (_, i) => V(`v${i}`, {}));
    expect(lateNotices(db(many), "director", NOW)).toHaveLength(LATE_NOTICES_MAX);
  });
});

describe("unit:notices — estimate.client_signed (the database writes it since E2a)", () => {
  const fmt = (lang: "ru" | "en" | "es") => ({
    t: (k: Parameters<typeof translate>[1], p?: Record<string, string | number>) => translate(lang, k, p),
    money: (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    time: () => "",
  });
  const n: Notice = { id: "n1", kind: "estimate.client_signed", estimateId: "e6", customer: "Ann Lee", totalCents: 120000, at: min(0), read: false };
  it("says the client signed and the company signs next — not «opened the estimate»", () => {
    expect(noticeText(n, fmt("ru"))).toBe("Ann Lee подписал(а) смету на $1,200.00 — подпишите со стороны компании");
    expect(noticeText(n, fmt("en"))).toBe("Ann Lee signed the estimate for $1,200.00 — sign for the company");
    expect(noticeText(n, fmt("ru"))).not.toBe(translate("ru", "notice.viewed", { name: "Ann Lee" }));
  });
  it("every kind of notice has its icon", () => {
    const kinds: NoticeKind[] = ["estimate.viewed", "estimate.approved", "estimate.client_signed", "deposit.paid", "invoice.paid", "visit.late"];
    for (const k of kinds) expect(NOTICE_ICON[k], k).toBeTruthy();
  });
  it("every kind the database writes is known to the app", () => {
    const dir = path.resolve(__dirname, "../../../supabase/migrations");
    const sql = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    const written = new Set([...sql.matchAll(/insert into public\.notifications[^;]*?values\s*\([^,]+,\s*'([a-z_.]+)'/g)].map((m) => m[1]!));
    expect(written.size).toBeGreaterThan(0);
    for (const k of written) expect(Object.keys(NOTICE_ICON), k).toContain(k);
  });
});

describe("#3867 credit note notices", () => {
  const f = { t: (k: string, p?: Record<string, string | number>) => translate("ru", k as never, p), money: (c: number) => `$${(c / 100).toFixed(2)}`, time: (s: string) => s };
  const base = { id: "n1", customer: "Ann Lee", number: "CN-0001", creditNoteId: "cn1", totalCents: 20000, at: "2026-12-09T10:00:00Z" };
  it("each kind: its words with the number and the sum, its own icon, and it opens the credit note", async () => {
    const { noticeHref } = await import("../src/nav/notices");
    const kinds: NoticeKind[] = ["credit_note.created", "credit_note.applied", "credit_note.refund_failed"];
    for (const kind of kinds) {
      const n: Notice = { ...base, kind, invoiceNumber: "INV-0042" };
      const text = noticeText(n, f as never);
      expect(text).toContain("CN-0001");
      expect(text).toContain("$200.00");
      expect(noticeHref(n)).toBe("/credit-note/cn1");
    }
    expect(new Set(kinds.map((k) => NOTICE_ICON[k])).size).toBe(3);
  });
});
