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
        expect(j.amountCents, j.id).toBe(t.total);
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
});
