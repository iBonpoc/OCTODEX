import { describe, expect, it } from "vitest";
import { catalogPrice, DEFAULT_COMPANY_MATERIAL_MARKUP_BPS, effectiveMarkupBps } from "../src/index.js";

// #2437 А: the company's markup on bought materials (the founder, 13.12.2026: 15 %, only materials). The server's side —
// supabase/tests/core_rls.sql T650–T665 (the same prices: $10.00 at 15 % = $11.50, at 20 % = $12.00).
describe("effectiveMarkupBps — the company's markup", () => {
  it("the default is 15 %", () => {
    expect(DEFAULT_COMPANY_MATERIAL_MARKUP_BPS).toBe(1500);
    expect(effectiveMarkupBps({ kind: "material", markupFromCompany: true })).toBe(1500);
  });
  it("an item of unknown kind is not a material: no company markup", () => {
    expect(effectiveMarkupBps({ kind: "", markupFromCompany: true, markupBps: 300 }, 1500)).toBe(300);
  });
  it("a material «as the company» takes the company's number, whatever it holds", () => {
    expect(effectiveMarkupBps({ kind: "material", markupFromCompany: true, markupBps: 9000 }, 2000)).toBe(2000);
    expect(catalogPrice(1000, 0, effectiveMarkupBps({ kind: "material", markupFromCompany: true }, 1500))).toBe(1150);
    expect(catalogPrice(1000, 0, effectiveMarkupBps({ kind: "material", markupFromCompany: true }, 2000))).toBe(1200);
  });
  it("an own markup stays its own; none is 0 (null is «no markup», not «as the company»)", () => {
    expect(effectiveMarkupBps({ kind: "material", markupBps: 1000 }, 2000)).toBe(1000);
    expect(effectiveMarkupBps({ kind: "material", markupBps: null }, 2000)).toBe(0);
    expect(effectiveMarkupBps({ kind: "material" }, 2000)).toBe(0);
  });
  it("labor and services never take the company's markup", () => {
    expect(effectiveMarkupBps({ kind: "labor", markupFromCompany: true }, 1500)).toBe(0);
    expect(effectiveMarkupBps({ kind: "service", markupFromCompany: true, markupBps: 500 }, 1500)).toBe(500);
  });
  it("with tax: $10.00 at 10.25 % tax and the company's 15 % = $12.68", () => {
    expect(catalogPrice(1000, 1025, effectiveMarkupBps({ kind: "material", markupFromCompany: true }))).toBe(1268);
  });
});
