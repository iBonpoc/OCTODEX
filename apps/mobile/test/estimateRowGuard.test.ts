/**
 * DS §8.3: a folded estimate line shows its profit, markup and margin (#5146, founder 23.12 — was forbidden by #1307 «а») through ONE
 * part, `LineProfit`: only for who sees costs and never on «Экран для клиента»; the «расход» of a hidden line — `hiddenSpend`, by the
 * same rule. The cost itself is never on a folded line. The trash is a quiet (bare) icon, the zone 44, on every line (#2387).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { component, size } from "@octo/design-tokens";

const src = fs.readFileSync(path.join(__dirname, "..", "src", "features", "estimate", "LineRow.tsx"), "utf8");
// the folded row: its face (#2421 — the same face heads the open line, so the face is checked too) and the folded branch
const folded = src.slice(src.indexOf("  const full = p.view"), src.indexOf("  const unitItems"));

describe("design system: the estimate line (DS §8.3)", () => {
  it("the folded branch exists and is the part from the line's face to the open row", () => {
    expect(folded.length).toBeGreaterThan(500);
    expect(folded).toContain("const face = ");
    expect(folded).toContain("  if (!open) {");
  });
  it("a folded line writes no profit, margin or cost by itself — `LineProfit` and the hidden line's «расход» do", () => {
    for (const bad of ["est.row.profit", "marginPct", "unitCostCents", "figures.", "est.row.cost"]) expect(folded, bad).not.toContain(bad);
    expect(folded).toContain("hiddenSpend(l, { costsVisible: p.costsVisible, clientScreen: !!p.clientScreen })");
    expect(src).toContain("<LineProfit line={l} costsVisible={p.costsVisible && !p.minus} clientScreen={p.clientScreen} catalog={p.priceList} open={open} spent={");
    const part = fs.readFileSync(path.join(__dirname, "..", "src", "features", "estimate", "LineProfit.tsx"), "utf8");
    expect(part).toContain("const own = costsVisible && !clientScreen;");
    expect(part).toContain("bottomFacts(line, { costsVisible, clientScreen, catalog }, t)");
    const words = fs.readFileSync(path.join(__dirname, "..", "src", "features", "estimate", "lineProfitWords.ts"), "utf8");
    expect(words).toContain("o.costsVisible && !o.clientScreen && !hiddenAtZero(l) ? profitFacts(");
    expect(part).not.toContain("unitCostCents");
  });
  it("the trash (#5146, founder 23.12, variant «Б»): none on a folded line — a quiet IconButton in the open line's head, `space[6]` from the sum, the zone 44", () => {
    expect(size.hitMin).toBe(44);
    expect(src).not.toMatch(/est-row-trash/);
    expect(folded).not.toMatch(/icon="trash"/);
    // its column stays empty on a folded line: nothing moves when the line opens (#2421)
    expect(folded).toMatch(/<View style=\{\{ marginLeft: space\[6\], width: size\.hitMin \}\} \/>/);
    expect(src).toMatch(/testID=\{`est-trash-\$\{l\.id\}`\} style=\{\{ marginLeft: space\[6\], width: size\.hitMin, alignItems: "center" \}\}>\s*<IconButton bare icon="trash"/);
    void component;
  });
});
