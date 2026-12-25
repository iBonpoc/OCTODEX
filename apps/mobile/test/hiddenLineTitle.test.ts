/** unit:hiddenLineTitle — a line hidden from the client never names the estimate the client reads (/p/, PDF, the job and invoice after it). */
import { describe, expect, it } from "vitest";
import { estimateTitle, titleToSave } from "../src/features/estimateDoc";
import type { EstimateDoc } from "../src/data/types";

const line = (name: string, o: object = {}) => ({ id: name, name, quantity: 1, unitPriceCents: 0, ...o });
const doc = (...lines: object[]) => ({ options: [{ id: "o", name: "", recommended: true, lines }] }) as unknown as EstimateDoc;
const hidden = { clientVisible: false };

describe("the name made of the lines", () => {
  it("skips a hidden line; only hidden ones — the fallback", () => {
    expect(estimateTitle(doc(line("Gutter"), line("Our margin note", hidden)), "Estimate")).toBe("Gutter");
    expect(estimateTitle(doc(line("Our margin note", hidden)), "Estimate")).toBe("Estimate");
  });
  it("a saved name made of the lines is made anew once a line is hidden", () => {
    const before = doc(line("Gutter"), line("Secret"));
    const now = doc(line("Gutter"), line("Secret", hidden));
    expect(titleToSave("Gutter, Secret", now, "Estimate", before)).toBe("Gutter");
    // saved that way before this fix: the line was hidden already
    expect(titleToSave("Gutter, Secret", now, "Estimate", now)).toBe("Gutter");
  });
  it("a name made before other lines were added, moved or renamed still loses the hidden one", () => {
    const stale = doc(line("A"), line("Secret"), line("C"));
    expect(titleToSave("A, Secret", doc(line("A"), line("Secret", hidden), line("C")), "Estimate", stale)).toBe("A, C");
    expect(titleToSave("A, Secret +2", doc(line("B"), line("Secret", hidden)), "Estimate")).toBe("B");
  });
  it("another option recommended: a line hidden in any option counts", () => {
    const two = { options: [{ id: "a", name: "", lines: [line("A"), line("Secret", hidden)] }, { id: "b", name: "", recommended: true, lines: [line("B")] }] } as unknown as EstimateDoc;
    expect(titleToSave("A, Secret", two, "Estimate", two)).toBe("B");
    // a visible line of the same name: the client sees it anyway
    expect(titleToSave("Gutter", doc(line("Gutter"), line("Gutter", { ...hidden, id: "g2" })), "Estimate")).toBe("Gutter");
  });
  it("a typed name stays; no hidden line — nothing changes", () => {
    const now = doc(line("Gutter"), line("Secret", hidden));
    expect(titleToSave("Back yard", now, "Estimate", now)).toBe("Back yard");
    expect(titleToSave("Gutter", doc(line("Gutter"), line("New one")), "Estimate", doc(line("Gutter")))).toBe("Gutter");
    expect(titleToSave("  ", now, "Estimate")).toBe("Gutter");
  });
});
