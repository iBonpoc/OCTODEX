/**
 * unit:estimateLineCards — #4495 (founder 16.12: the estimate's lines «каша, не читается» → each line its own card that opens; #4496 «А»:
 * one list — what the «Materials» appendix added is the line's own description, in the CLIENT's language):
 * - the shut card's title and the open card's details (lineCard.ts);
 * - the totals said once (one section — no subtotal; no discount or tax — no «Сумма»);
 * - Gutters writes the description: the end caps' sides, the downspout's sticks when more than one (en / es / ru);
 * - «Обновить смету» keeps a description a person wrote, follows the module's own;
 * - the estimate's appendix is off by default, the invoice's on.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { tFor } from "../src/i18n/translate";
import { lineDetails, lineTitleInline, lineTitleParts, totalsShown } from "../src/features/estimate/lineCard";
import type { ClientRow } from "../src/features/clientLayout";
import { partName, sampleJob } from "../src/modules/gutters/prices";
import { linesFromParts, resyncLines, type ModuleLine } from "../src/modules/gutters/estimate";
import { lineDescribe } from "../src/modules/gutters/lineDescribe";
import { readUse } from "../src/modules/gutters/settings";

type Tr = Parameters<typeof lineDescribe>[0];
const tr = (lang: "en" | "es" | "ru") => tFor(lang) as unknown as Tr;
const parts = computeGutterParts(sampleJob({})).parts;
const linesIn = (lang: "en" | "es" | "ru", ps: readonly PartQty[] = parts) => {
  let n = 0;
  return linesFromParts(ps, [], (p) => partName(tr(lang), p), () => `l${++n}`, undefined, "m1", undefined, undefined, lineDescribe(tr(lang)));
};
const byName = (ls: ModuleLine[], re: RegExp) => ls.find((l) => re.test(l.name))!;

describe("unit:estimateLineCards — the card's title and details", () => {
  it("a name «title · properties» shows its title; the properties open with the description", () => {
    expect(lineTitleParts("5″ K-Style Gutter · Aluminum · 0.027″ · White")).toEqual({ title: "5″ K-Style Gutter", props: "Aluminum · 0.027″ · White" });
    expect(lineDetails("5″ K-Style End Cap · Aluminum · White", "1 left + 1 right")).toBe("Aluminum · White · 1 left + 1 right");
  });
  it("a name typed by hand stays whole; nothing to open — no details", () => {
    expect(lineTitleParts("Haul-away, 2 trips")).toEqual({ title: "Haul-away, 2 trips" });
    expect(lineTitleParts("Gutter Sealant")).toEqual({ title: "Gutter Sealant" });
    expect(lineDetails("Gutter Sealant")).toBeUndefined();
    expect(lineDetails("Fascia repair", "  ")).toBeUndefined();
  });
});

describe("unit:estimateLineCards — the totals said once", () => {
  const line = (i: number): ClientRow => ({ type: "line", i, depth: 0 });
  const sec = (id: string): ClientRow => ({ type: "section", id, title: id, depth: 0 });
  const sub = (id: string): ClientRow => ({ type: "subtotal", id, title: id, cents: 100 });
  it("one section: its subtotal is the sum — not said; two sections, or lines beside it — said", () => {
    expect(totalsShown([sec("A"), line(0), sub("A")], { discount: 0, tax: 0 }).subtotals).toBe(false);
    expect(totalsShown([sec("A"), line(0), sub("A"), sec("B"), line(1), sub("B")], { discount: 0, tax: 0 }).subtotals).toBe(true);
    expect(totalsShown([sec("A"), line(0), sub("A"), { type: "other", title: "Other items" }, line(1)], { discount: 0, tax: 0 }).subtotals).toBe(true);
  });
  it("«Сумма» only with a discount or a tax between it and the total", () => {
    expect(totalsShown([line(0)], { discount: 0, tax: 0 }).sum).toBe(false);
    expect(totalsShown([line(0)], { discount: 500, tax: 0 }).sum).toBe(true);
    expect(totalsShown([line(0)], { discount: 0, tax: 120 }).sum).toBe(true);
  });
});

describe("unit:estimateLineCards — Gutters writes what «Materials» added, in the client's language", () => {
  it("the end caps: «1 left + 1 right» (en), «1 izq. + 1 der.» (es), «1 лев. + 1 прав.» (ru)", () => {
    expect(byName(linesIn("en"), /End Cap/).description).toBe("1 left + 1 right");
    expect(byName(linesIn("es"), /End Cap|Tapa/).description).toBe("1 izq. + 1 der.");
    expect(byName(linesIn("ru"), /End Cap/).description).toBe("1 лев. + 1 прав.");
  });
  it("the module's description is its own (`source.description`): no part says more — no description", () => {
    const ls = linesIn("en");
    const cap = byName(ls, /End Cap/);
    expect(cap.source?.description).toBe(cap.description);
    expect(byName(ls, /^Gutter Sealant/).description).toBeUndefined();
  });
  it("a downspout bought in 3 sticks says «3 × 10′ lengths» (es «3 tramos de 10′»); one stick says nothing new", () => {
    const more = parts.map((p) => (p.attrs.stickIn ? { ...p, qty: "3" } : p.key.startsWith("ds.") ? { ...p, qty: "30" } : p));
    expect(byName(linesIn("en", more), /^Downspout\s·/).description).toBe("3 × 10′ lengths");
    expect(byName(linesIn("es", more), /^(Downspout|Bajante)\s·/).description).toBe("3 tramos de 10′");
    expect(byName(linesIn("en"), /^Downspout\s·/).description).toBeUndefined();
  });
  it("#5149: sticks that make another length than the line are not said — «40 ft · 6 × 10′ lengths» contradicted itself", () => {
    const said = (n: number, extIn: number, dsStickIn = 120, story = 1) => {
      const m = {
        runs: [{ id: "r", lengthIn: 480, profile: "k", size: "5", material: "aluminum", story, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }] }], corners: [],
        downspouts: Array.from({ length: n }, (_, i) => ({ id: `d${i}`, runId: "r", shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: extIn ? { kind: "extension", lengthIn: extIn } : { kind: "none" } })),
      } as never;
      const l = linesIn("en", computeGutterParts(m, { dsStickIn }).parts).find((x) => x.source?.key.includes("part=downspout"))!;
      return [Number(l.quantity), l.description];
    };
    expect(said(4, 0)).toEqual([40, "4 × 10′ lengths"]);
    expect(said(1, 48)).toEqual([10, undefined]); // 2 sticks: the pipe and the extension's piece
    expect(said(4, 48)).toEqual([40, undefined]); // 6 sticks
    expect(said(4, 0, 240)).toEqual([40, undefined]); // 4 × 20′ are 80 ft
    expect(said(4, 0, 240, 2)).toEqual([80, "4 × 20′ lengths"]);
  });
});

describe("unit:estimateLineCards — «Обновить смету» and the description", () => {
  it("the module's description follows the measurement; one a person wrote stays", () => {
    const old = linesIn("en");
    const more = parts.map((p) => (p.attrs.stickIn ? { ...p, qty: "3" } : p.key.startsWith("ds.") ? { ...p, qty: "30" } : p));
    const next = linesIn("en", more);
    const synced = resyncLines(old, next);
    expect(byName(synced, /^Downspout\s·/).description).toBe("3 × 10′ lengths");
    const typed = old.map((l) => (/End Cap/.test(l.name) ? { ...l, description: "Match the old ones" } : l));
    expect(byName(resyncLines(typed, next), /End Cap/).description).toBe("Match the old ones");
  });
  it("a line an older app updated (the description kept, the source without it) follows the module again", () => {
    const more = parts.map((p) => (p.attrs.stickIn ? { ...p, qty: "3" } : p.key.startsWith("ds.") ? { ...p, qty: "30" } : p));
    const old = linesIn("en", more).map((l) => {
      if (!/^Downspout\s·/.test(l.name)) return l;
      const { description: _s, ...src } = l.source!;
      return { ...l, source: src } as ModuleLine;
    });
    // the same now: the module's own — and the next count (one stick) takes it away
    expect(byName(resyncLines(old, linesIn("en", more)), /^Downspout\s·/).description).toBe("3 × 10′ lengths");
    const later = resyncLines(resyncLines(old, linesIn("en", more)), linesIn("en"));
    expect(byName(later, /^Downspout\s·/).description).toBeUndefined();
  });
  it("a line written before #4495 (no description, none in its source) is not «changed by hand»", () => {
    const old = linesIn("en").map(({ description: _d, source, ...l }) => {
      const { description: _s, ...src } = source!;
      return { ...l, source: src } as ModuleLine;
    });
    const synced = resyncLines(old, linesIn("en"));
    expect(byName(synced, /End Cap/).description).toBe("1 left + 1 right");
    expect(synced.some((l) => l.source?.gone)).toBe(false);
  });
});

describe("unit:estimateLineCards — the «Materials» appendix", () => {
  it("the estimate's is off by default (one list, #4496), the invoice's on; a company's choice is kept", () => {
    expect(readUse(undefined).appendixEstimate).toBe(false);
    expect(readUse(undefined).appendixInvoice).toBe(true);
    expect(readUse({ v: 1, use: { appendixEstimate: true } }).appendixEstimate).toBe(true);
  });
});

// #4370 п.2 (founder 13.12 «то, что в скобках»; leader 17.12 «А»): a line printed in one line — the PDFs — reads «title (props)»; the data
// and the cards of #4495 keep « · »
describe("#4370: a line printed in one line — the specification in brackets", () => {
  it("a module's name «title · props» → «title (A, B, C)»; every language the same form", () => {
    expect(lineTitleInline("5″ K-Style Gutter · Aluminum · 0.027″ · White")).toBe("5″ K-Style Gutter (Aluminum, 0.027″, White)");
    for (const l of ["en", "ru", "es"] as const) {
      const part = { key: "g", kind: "material", unit: "ft", qty: "10", section: "gutter", use: "estimate", attrs: { part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027", color: "white" } } as unknown as PartQty;
      const n = lineTitleInline(partName(tFor(l), part));
      // #5457: the title keeps its own dots («Gutter · 5″ · K-Style»), the brackets have commas
      expect(n).toMatch(/^[^()]+ \([^·()]+\)$/);
    }
  });
  it("a name typed by hand — as typed: no « · », brackets or not", () => {
    expect(lineTitleInline("Gutter guard (front)")).toBe("Gutter guard (front)");
    expect(lineTitleInline("Labor")).toBe("Labor");
    expect(lineTitleInline("Clean-up · ")).toBe("Clean-up · ");
  });
  it("the PDFs print it: the estimate's and the change order's line name go through it", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = (f: string) => readFileSync(join(__dirname, "..", "src", "features", f), "utf8");
    expect(src("estimatePdf.ts")).toContain("const ln = lineTitleInline(l.name);");
    expect(src("docPdf.ts")).toContain("lineTitleInline(coNameOf(l.name))");
  });
});

