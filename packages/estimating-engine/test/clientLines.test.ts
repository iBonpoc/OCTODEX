/**
 * #5571: what the client reads of a line with a price and no name — the engine's clientLines on the same examples as the server's app.client_option
 * (test/fixtures/clientLines.json, supabase/tests/core_rls.sql T833), and every total of the option the same to a cent. Test prices.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clientLines, computeCustomOption, sectionSubtotals, type CustomLine, type CustomOption, type CustomSettings, type EstimateSection } from "../src/custom.js";

type Case = { name: string; sections?: EstimateSection[]; lines: CustomLine[]; client: CustomLine[]; clientSections?: EstimateSection[] };
const { cases } = JSON.parse(readFileSync(new URL("./fixtures/clientLines.json", import.meta.url), "utf8")) as { cases: Case[] };

const groups = (service: boolean, labor: boolean, material: boolean) => ({ service, labor, material });
const ALL: CustomSettings[] = [
  { discount: null, tax: { enabled: false, rateBps: 0, groups: groups(true, true, true) }, deposit: { kind: "none" } },
  { discount: { kind: "pct", value: 0.075 }, tax: { enabled: true, rateBps: 888, ratePpm: 88750, groups: groups(false, false, true) }, deposit: { kind: "pct", bps: 1000 } },
  { discount: { kind: "fixed", cents: 77 }, tax: { enabled: true, rateBps: 1025, groups: groups(false, true, false) }, deposit: { kind: "fixed", cents: 120 } },
  { discount: { kind: "pct", value: 0.3333 }, tax: { enabled: true, rateBps: 1025, groups: groups(true, true, true) }, deposit: { kind: "pct", bps: 3333 } },
];

describe("unit:clientLines — the engine = the server (T833)", () => {
  for (const c of cases) {
    const o: CustomOption = { id: "o", name: "A", lines: c.lines, ...(c.sections ? { sections: c.sections } : {}) };
    it(c.name, () => {
      const got = clientLines(o);
      // the mark itself (false, null, text) is not the client's: the app's clientDoc and the server leave it out
      expect(got.lines.map(({ bundled: _b, ...l }) => l)).toEqual(c.client);
      expect(got.sections).toEqual(c.clientSections);
      expect(JSON.stringify(got)).not.toContain("SECRET");
    });
    it(`…the same money: ${c.name}`, () => {
      for (const s of ALL) {
        const { lineTotals: _a, lineCosts: _b, ...was } = computeCustomOption(o, s);
        const { lineTotals: _c, lineCosts: _d, ...now } = computeCustomOption({ ...o, ...clientLines(o) }, s);
        expect(now).toEqual(was);
        // a top section whose words the client reads has the subtotal the company sees
        const mine = sectionSubtotals(o, s).bySection;
        const his = sectionSubtotals({ ...o, ...clientLines(o) }, s).bySection;
        for (const x of c.clientSections ?? []) if (!x.parentId && (x.title || x.kind)) expect([x.id, his[x.id]]).toEqual([x.id, mine[x.id]]);
      }
    });
  }
  it("without prices (a technician's phone): the words stay with a sum of 0; what is hidden at $0 is not there", () => {
    const l = (id: string, over: Partial<CustomLine>): CustomLine => ({ id, name: `SECRET ${id}`, group: "material", quantity: "1", unit: "", unitPriceCents: 0, ...over });
    const o = { lines: [l("a", { bundled: true }), l("b", { bundled: true, group: "labor" }), l("c", { clientVisible: false })] };
    expect(clientLines(o).lines).toEqual([]);
    expect(clientLines(o, true).lines.map((x) => [x.name, x.unitPriceCents, x.rest])).toEqual([["Other materials", 0, true], ["Other labor", 0, true]]);
  });
  it("the document is not touched", () => {
    const was = JSON.stringify(cases);
    for (const c of cases) clientLines({ lines: c.lines, sections: c.sections });
    expect(JSON.stringify(cases)).toBe(was);
  });
});
