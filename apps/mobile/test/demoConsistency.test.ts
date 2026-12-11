import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { makeSeed, SEED_CATALOG } from "../src/data/seed";
import { catalogUnitPrice, summarize } from "../src/features/estimateDoc";
import { totalOf } from "../src/features/jobLines";
import type { Lang } from "../src/i18n/translate";

/**
 * #3230 (founder 01.12: «эстимейты и инвойсы в демо-версии, в них нет никаких позиций… нужно, чтобы они были в эстимейтах»; two
 * external UX audits): the demo is what the founder and future clients see — its money must agree. Every estimate has a number and
 * lines from the catalog at the catalog's price, its total is the engine's; a job's amount is its estimate's total or its own lines'
 * sum (a job with an invoice); a job's invoices never pass the job; an invoice's paid part is its payments; a client's balance is what it owes.
 */
describe.each<Lang>(["en", "ru", "es"])("unit:demoConsistency — the demo's money agrees (%s)", (lang) => {
  const db = makeSeed(lang);
  const cat = new Map(SEED_CATALOG.map((x) => [x.id, x]));

  it("every estimate: a number, lines, every line from the catalog at its price, the total is the engine's", () => {
    const numbers = db.estimates.map((e) => e.number);
    expect(new Set(numbers).size).toBe(db.estimates.length);
    for (const e of db.estimates) {
      expect(e.number, e.id).toMatch(/^EST-\d{4}$/);
      expect(e.doc, e.id).toBeTruthy();
      const lines = e.doc!.options.flatMap((o) => o.lines);
      expect(lines.length, e.id).toBeGreaterThan(0);
      for (const l of lines.filter((x) => x.catalogItemId)) expect(l.unitPriceCents, `${e.id} ${l.name}`).toBe(catalogUnitPrice(cat.get(l.catalogItemId!)!));
      expect(lines.filter((l) => !l.optional).every((l) => l.catalogItemId && cat.has(l.catalogItemId)), e.id).toBe(true);
      expect(e.totalCents, e.id).toBe(summarize(e.doc!).totalCents);
      expect(e.lines?.length, e.id).toBeGreaterThan(0);
      // the margin is counted (every line has its cost), not «маржа не посчитана»
      if (e.id !== "e6") expect(e.marginPct ?? summarize(e.doc!).marginPct, e.id).not.toBeNull();
    }
  });

  it("every job with an invoice: its amount is its estimate's total, or the sum of its own catalog lines", () => {
    for (const j of db.jobs.filter((x) => db.invoices.some((i) => i.jobId === x.id) || x.estimateId)) {
      const e = db.estimates.find((x) => x.id === j.estimateId);
      const own = (db.jobLines ?? []).filter((l) => l.jobId === j.id);
      if (e) {
        expect(j.amountCents, j.id).toBe(e.totalCents);
        expect(own.length, `${j.id}: an estimate's job has no own lines`).toBe(0);
      } else {
        expect(own.length, `${j.id}: a job without an estimate has its lines`).toBeGreaterThan(0);
        for (const l of own) {
          expect(l.unitPriceCents, `${j.id} ${l.name}`).toBe(catalogUnitPrice(cat.get(l.catalogItemId!)!));
        }
        // the engine's totals (rule 8), as a phone counts a job's own lines
        const t = totalOf(own, j);
        expect(own.map((l) => l.totalCents), j.id).toEqual(t.lineTotals);
        // + its approved «Доп. работы» (#3131: the job's sum holds them, as jobLines counts it on a phone)
        const co = (db.changeOrders ?? []).filter((c) => c.jobId === j.id && c.status === "approved").reduce((a, c) => a + c.amountCents, 0);
        expect(j.amountCents, j.id).toBe(t.total + co);
      }
    }
  });

  it("invoices: a job's invoices never pass the job (David Kim: $680 on $680, not $1,840); paid = payments; a deposit = the estimate's", () => {
    for (const j of db.jobs) {
      const billed = db.invoices.filter((i) => i.jobId === j.id).reduce((a, i) => a + i.totalCents, 0);
      expect(billed, j.id).toBeLessThanOrEqual(j.amountCents);
    }
    for (const i of db.invoices) {
      expect(db.jobs.some((j) => j.id === i.jobId), i.id).toBe(true);
      expect(i.paidCents, i.id).toBe(db.payments.filter((p) => p.invoiceId === i.id).reduce((a, p) => a + p.amountCents, 0));
      if (i.kind === "deposit") expect(i.totalCents, i.id).toBe(db.estimates.find((e) => e.id === db.jobs.find((j) => j.id === i.jobId)?.estimateId)?.depositCents);
    }
    expect(db.invoices.find((i) => i.id === "i1")!.totalCents).toBe(db.jobs.find((j) => j.id === "j2")!.amountCents);
  });

  it("a client's balance is what its invoices still owe", () => {
    for (const c of db.customers) {
      const owes = db.invoices.filter((i) => i.customerId === c.id).reduce((a, i) => a + i.totalCents - i.paidCents, 0);
      expect(c.balanceCents, c.id).toBe(owes);
    }
  });

  // #3230 (founder 11.12: «у меня все сметы пустые… данные не заполнены у клиентов на демо-версии»)
  it("no demo estimate is empty or «no price»: every line has its price, every estimate a total", () => {
    for (const e of db.estimates) {
      const lines = e.doc?.options.flatMap((o) => o.lines) ?? [];
      expect(lines.length, e.id).toBeGreaterThan(0);
      for (const l of lines) expect(l.unitPriceCents, `${e.id} ${l.name}`).toBeGreaterThan(0);
      expect(e.totalCents, e.id).toBeGreaterThan(0);
    }
    for (const l of db.jobLines ?? []) expect(l.unitPriceCents, `${l.jobId} ${l.name}`).toBeGreaterThan(0);
  });

  it("every demo client is filled in: a phone, an email and an address", () => {
    for (const c of db.customers) {
      expect(c.phone, c.id).toMatch(/^\(\d{3}\) \d{3}-\d{4}$/);
      expect(c.email, c.id).toMatch(/^[^@\s]+@example\.com$/);
      const p = db.properties.find((x) => x.customerId === c.id);
      expect(p?.address, c.id).toBeTruthy();
      expect(p?.city, c.id).toBeTruthy();
    }
  });

  // #4199 (founder 11.12: «данные не заполнены у клиентов на демо-версии»): a demo lead is filled in as a client is
  it("every demo lead is filled in: a phone, an email, a street and a town", () => {
    for (const l of db.leads) {
      expect(l.phone, l.id).toMatch(/^\(\d{3}\) \d{3}-\d{4}$/);
      expect(l.email, l.id).toMatch(/^[^@\s]+@example\.com$/);
      expect(l.address, l.id).toBeTruthy();
      expect(l.city, l.id).toMatch(/, CA \d{5}$/);
    }
  });

  // #4199: a job made without an estimate has its own lines — their sum is the job's amount (j3 was an empty «$420»)
  it("every demo job without an estimate has its own lines, summing to its amount", () => {
    for (const j of db.jobs.filter((x) => !x.estimateId)) {
      const lines = (db.jobLines ?? []).filter((l) => l.jobId === j.id);
      expect(lines.length, j.id).toBeGreaterThan(0);
      const own = lines.reduce((s, l) => s + (l.totalCents ?? 0), 0);
      const co = (db.changeOrders ?? []).filter((c) => c.jobId === j.id && c.status === "approved").reduce((s, c) => s + c.amountCents, 0);
      expect(own + co, j.id).toBe(j.amountCents);
    }
  });

  // #3230 (founder 11.12: «нигде нет места, где я могу поставить подпись»): a signed demo estimate shows both signatures in its PDF
  it("every approved demo estimate is signed: the client's approval (its option, the doc's totals) and the company's signature", () => {
    const approved = db.estimates.filter((e) => e.status === "approved");
    expect(approved.length).toBeGreaterThan(0);
    for (const e of approved) {
      expect(e.approval?.signature, e.id).toMatch(/^M/);
      expect(e.doc!.options.some((o) => o.id === e.approval!.optionId), e.id).toBe(true);
      expect(e.approval!.totalCents, e.id).toBe(e.totalCents);
      expect(e.approval!.depositCents, e.id).toBe(e.depositCents ?? 0);
      expect(e.countersign?.signature, e.id).toMatch(/^M/);
    }
  });
});
