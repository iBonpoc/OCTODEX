import { describe, expect, it } from "vitest";
import { buildAttention } from "../src/features/attention";
import { makeSeed } from "../src/data/seed";
import type { DB, Role, Visit } from "../src/data/types";

describe("needs-attention queue", () => {
  const items = buildAttention(makeSeed());
  it("puts unanswered leads first", () => {
    expect(items[0]!.kind).toBe("lead");
  });
  it("includes overdue invoice, unassigned visit and stale estimates (late: below, with its own clock)", () => {
    const kinds = new Set(items.map((i) => i.kind));
    for (const k of ["overdue", "unassigned", "estimate"]) expect(kinds.has(k as never)).toBe(true);
  });
  it("#2802: an estimate without reply — warn from the company's remindDays (3), bad from lostOrWaitDays (14)", () => {
    const est = items.filter((i) => i.kind === "estimate");
    for (const e of est) {
      expect(Number(e.params.d)).toBeGreaterThanOrEqual(3);
      expect(e.status).toBe(Number(e.params.d) >= 14 ? "bad" : "warn");
    }
  });
  it("lead waiting ≥ 15 min is critical", () => {
    const l = items.find((i) => i.kind === "lead" && Number(i.params.m) >= 15);
    expect(l?.status).toBe("bad");
  });
  it("paid and future invoices are not flagged", () => {
    expect(items.some((i) => i.refId === "i3" || i.refId === "i2")).toBe(false);
  });
});

/** П3c (docs/specs/03): visits in «Требует внимания» — one rule, today and tomorrow, only for the people who plan */
describe("needs attention: visits (П3c)", () => {
  // local noon, so «today» and «tomorrow» do not depend on the time zone of the machine
  const noon = new Date(); noon.setHours(12, 0, 0, 0);
  const NOW = noon.getTime();
  const min = (m: number) => new Date(NOW + m * 60_000).toISOString();
  const day = (d: number) => new Date(NOW + d * 86_400_000).toISOString();
  const base = makeSeed();
  const pid = base.properties[0]!.id;
  const V = (id: string, p: Partial<Visit>): Visit => ({ id, propertyId: pid, techId: "m-ivan", assigneeIds: ["m-ivan"], start: min(60), durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0, ...p });
  const run = (visits: Visit[], role: Role = "director") => buildAttention({ ...base, visits } as DB, role, NOW).filter((i) => i.kind === "unassigned" || i.kind === "late");

  it("«Не назначено» today and tomorrow, not the day after; by everyone on it, not only techId", () => {
    const got = run([
      V("t", { techId: null, assigneeIds: [] }),
      V("tm", { techId: null, assigneeIds: [], start: day(1) }),
      V("af", { techId: null, assigneeIds: [], start: day(2) }),
      V("second", { techId: null, assigneeIds: ["m-sub"] }),
      V("done", { techId: null, assigneeIds: [], step: "done", kind: "inspection" }),
    ]);
    expect(got.map((i) => i.refId).sort()).toEqual(["t", "tm"]);
    const tm = got.find((i) => i.refId === "tm")!;
    expect(tm.label).toBe("late.unassignedTomorrow");
    expect(tm.chip).toBe("late.unassignedTomorrowChip");
    expect(got.find((i) => i.refId === "t")!.score).toBeGreaterThan(tm.score);
  });
  it("wave 5: «Не назначено» comes from one rule (schedule.ts unassignedSoon) — ids, scores, today first by time; a late assigned visit is «late», not «un»", () => {
    const got = run([
      V("tLate", { techId: null, assigneeIds: [], start: min(120) }),
      V("tm", { techId: null, assigneeIds: [], start: day(1) }),
      V("tEarly", { techId: null, assigneeIds: [], start: min(30) }),
      V("late", { start: min(-16) }),
    ]);
    // #5124: today first (no tech, then late — one tier, by score); tomorrow's «no tech» is the rest
    expect(got.map((i) => [i.id, i.score])).toEqual([["un-tEarly", 900], ["un-tLate", 900], ["late-late", 850], ["un-tm", 880]]);
  });
  it("«Опаздывает» by the rule: not left / on the way; gone on site; no flag", () => {
    const got = run([
      V("notLeft", { start: min(-16) }),
      V("onWay", { start: min(-40), step: "en_route", enRouteAt: min(-30) }),
      V("early", { start: min(-14) }),
      V("onSite", { start: min(-40), step: "on_site" }),
      V("ticked", { start: min(-40), checklist: [{ id: "c", label: "x", done: true }] }),
    ]);
    expect(got.map((i) => [i.refId, i.chip])).toEqual([["notLeft", "late.notLeft"], ["onWay", "late.enRoute"]]);
    for (const i of got) expect(i.status).toBe("warn");
  });
  it("a tech and sales see no visit items (bug: they saw the office's «Не назначено» and «Опаздывает»)", () => {
    const visits = [V("t", { techId: null, assigneeIds: [] }), V("notLeft", { start: min(-16) })];
    expect(run(visits, "director")).toHaveLength(2);
    expect(run(visits, "dispatcher")).toHaveLength(2);
    expect(run(visits, "tech")).toEqual([]);
    expect(run(visits, "sales")).toEqual([]);
  });
  it("names: the first of everyone when techId is empty", () => {
    const [i] = run([V("x", { start: min(-16), techId: null, assigneeIds: ["m-sub"] })]);
    const sub = base.members.find((m) => m.id === "m-sub")!;
    expect(String(i!.params.name).startsWith(`${sub.name} → `)).toBe(true);
    expect(i!.name).toBe(sub.name);
  });
});

// task 3 of «Лиды» №10: who sees an overdue invoice in «Требует внимания» — those with «Счета» (13 §4; RLS invoices_select
// gives owner / admin / office / sales every invoice); the technician never, not even for his own jobs
describe("unit:attention — overdue invoices by role", () => {
  const seed = makeSeed();
  it("the demo has an overdue invoice: office and sales see it", () => {
    for (const r of ["director", "dispatcher", "sales"] as const) expect(buildAttention(seed, r).some((a) => a.kind === "overdue")).toBe(true);
  });
  it("the technician does not (he has no «Счета»; the demo gives the phone every invoice)", () => {
    const att = buildAttention(seed, "tech");
    expect(att.some((a) => a.kind === "overdue")).toBe(false);
  });
});

/** #1995 (rule 8): the amount of the «просрочен» line is what the invoice still owes (the engine's invoiceOwes) */
describe("unit:attention — the amount of an overdue invoice (#1995)", () => {
  const overdueOf = (patch: Partial<{ totalCents: number; paidCents: number }>) => {
    const db = makeSeed();
    const d2 = { ...db, invoices: db.invoices.map((i) => (i.id === "i1" ? { ...i, ...patch } : i)) };
    return buildAttention(d2, "director").find((x) => x.kind === "overdue" && x.refId === "i1");
  };
  // #3230: the demo's i1 is $680 (was $1,840)
  it("С4. ДАНО просроченный счёт 680, оплачено 200. КОГДА строится «Требует внимания». ТОГДА сумма строки 480", () => {
    expect(overdueOf({ paidCents: 20000 })?.amountCents).toBe(48000);
  });
  it("С5. ДАНО просроченный счёт, оплачено больше итога. КОГДА строится «Требует внимания». ТОГДА строки нет", () => {
    expect(overdueOf({ paidCents: 190000 })).toBeUndefined();
  });
});

/** #2932 (К1, права): «нет ответа N дней» по смете — только у тех, кто ведёт продажу (director / dispatcher / sales,
 * как просроченные счета); монтажник смет клиенту не шлёт и не догоняет — пункта у него нет */
describe("unit:attention — «no reply N days» estimate by role (#2932)", () => {
  const NOW = Date.parse("2026-06-15T19:00:00Z");
  const sentDb = (): DB => {
    const db = makeSeed();
    const e0 = db.estimates[0];
    const sentAt = new Date(NOW - 20 * 86400000).toISOString();
    // no deposit asked: an unpaid deposit is its own line (#4989 п.3, attentionDeposit.test.ts), never «Без ответа» next to it
    return { ...db, estimates: [{ ...e0, status: "sent", sentAt, validUntil: undefined, linkRevokedAt: undefined, depositCents: 0 }, ...db.estimates.slice(1)] } as DB;
  };
  const estOf = (role: Role) => {
    const db = sentDb();
    return buildAttention(db, role, NOW).find((x) => x.kind === "estimate" && x.id === `est-${db.estimates[0].id}`);
  };
  it("ДАНО смета отправлена 20 дней назад. КОГДА директор, диспетчер, продажи. ТОГДА пункт est-… с суммой сметы", () => {
    const total = sentDb().estimates[0].totalCents;
    for (const r of ["director", "dispatcher", "sales"] as const) {
      const i = estOf(r);
      expect(i, r).toBeDefined();
      expect(i!.amountCents).toBe(total);
    }
  });
  it("ДАНО та же смета. КОГДА монтажник. ТОГДА пункта нет", () => {
    expect(estOf("tech")).toBeUndefined();
  });
});
