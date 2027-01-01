/**
 * Estimate editor (spec 2026-11-12-estimate-editor, in git Р3, Р4, Р8): a document as it may be counted and
 * shown — on every way in. A priced line marked hidden is visible again (the founder's #1100: a hidden line never changes
 * the client's total); sections within the limits; a line whose section is not there keeps it (only shown «без раздела»).
 * What leaves for the client (clientDoc), the rows the server keeps (versionRows), a copied option. Test prices.
 */
import { describe, expect, it } from "vitest";
import { SECTIONS_MAX, type CustomLine } from "@octo/estimating-engine";
import { clientDoc, cloneOption, newDoc, normalizeDoc } from "../src/features/estimateDoc";
import { cleanDraft } from "../src/features/estimateDraft";
import { versionRows } from "../src/cloud/estimateRows";
import type { EstimateDoc } from "../src/data/types";

const line = (x: Partial<CustomLine> & { id: string }): CustomLine => ({ name: x.id, group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000, ...x });
const docOf = (lines: CustomLine[], sections?: NonNullable<EstimateDoc["options"][number]["sections"]>): EstimateDoc => {
  const d = newDoc();
  d.options[0] = { ...d.options[0]!, lines, ...(sections ? { sections } : {}) };
  return d;
};

describe("normalizeDoc", () => {
  it("#5571: a priced line marked hidden stays hidden — its way (`bundled`); sent, it is visible as he read it; a hidden $0 stays hidden", () => {
    const d = docOf([line({ id: "a", clientVisible: false }), line({ id: "b", unitPriceCents: 0, clientVisible: false })]);
    const r = normalizeDoc(d), sent = normalizeDoc(d, true);
    expect(r.unhidden).toEqual([]);
    expect(r.doc.options[0]!.lines.map((l) => [l.clientVisible, l.bundled])).toEqual([[undefined, true], [false, undefined]]);
    expect(sent.unhidden).toEqual(["a"]);
    expect(sent.doc.options[0]!.lines.map((l) => [l.clientVisible, l.bundled])).toEqual([[undefined, undefined], [false, undefined]]);
    expect(d.options[0]!.lines[0]!.clientVisible).toBe(false); // the given one is not changed
  });
  it("nothing to change: the same document, the same object", () => {
    const d = docOf([line({ id: "a", sectionId: "s1" })], [{ id: "s1", title: "Roof" }]);
    expect(normalizeDoc(d).doc).toBe(d);
  });
  it("sections: the first 40, then a repeated id once (the engine's order); a title cleaned and cut to 60", () => {
    const many = Array.from({ length: SECTIONS_MAX + 2 }, (_, i) => ({ id: i === 1 ? "s0" : `s${i}`, title: `T${i}` }));
    const r = normalizeDoc(docOf([], many)).doc.options[0]!.sections!;
    expect(r).toHaveLength(SECTIONS_MAX - 1); // 40 kept, the repeated s0 once
    expect(r[0]).toEqual({ id: "s0", title: "T0" });
    const t = normalizeDoc(docOf([], [{ id: "x", title: "Roof\u0007\n" + "y".repeat(80) }, { id: "z", title: "   " }])).doc.options[0]!.sections!;
    expect(t[0]!.title).toBe("Roof  " + "y".repeat(54)); // a control character is a space (as the template's cut)
    expect(t[1]).toEqual({ id: "z" }); // a blank title is no title: the screen says «Раздел N»
  });
  it("a title is cut by characters: never half an emoji (the server would refuse the JSON)", () => {
    const t = normalizeDoc(docOf([], [{ id: "x", title: "a".repeat(59) + "😀😀" }])).doc.options[0]!.sections![0]!.title!;
    expect(Array.from(t)).toHaveLength(60);
    expect(t.endsWith("😀")).toBe(true);
    expect(JSON.stringify(t)).not.toMatch(/\\ud83d"/);
  });
  it("broken sections never stop the load: not a list — none; null entries go, in the engine's order (40 first)", () => {
    const notList = docOf([line({ id: "a" })]);
    (notList.options[0] as unknown as { sections: unknown }).sections = {};
    expect(normalizeDoc(notList).doc.options[0]!.sections).toBeUndefined();
    const withNull = [null, ...Array.from({ length: SECTIONS_MAX }, (_, i) => ({ id: `s${i}` }))] as never;
    const r = normalizeDoc(docOf([], withNull)).doc.options[0]!.sections!;
    expect(r).toHaveLength(SECTIONS_MAX - 1); // the 40 first places, the null among them goes: s39 is past 40
    expect(r.at(-1)!.id).toBe(`s${SECTIONS_MAX - 2}`);
  });
  it("a draft with broken sections is read, not dropped (#859)", () => {
    const d = docOf([line({ id: "a" })]);
    (d.options[0] as unknown as { sections: unknown }).sections = "x";
    expect(cleanDraft({ ctx: "c", at: "2026-11-12", estimateId: "e", doc: d })?.doc.options[0]!.lines).toHaveLength(1);
  });
  it("a line whose section is not there keeps its sectionId (the data is not rewritten)", () => {
    const d = docOf([line({ id: "a", sectionId: "gone" })], [{ id: "s1" }]);
    expect(normalizeDoc(d).doc.options[0]!.lines[0]!.sectionId).toBe("gone");
  });
});

describe("the ways in and out", () => {
  it("a draft is read normalized", () => {
    const d = docOf([line({ id: "a", clientVisible: false })]);
    const r = cleanDraft({ ctx: "c", at: "2026-11-12", estimateId: "e", doc: d });
    expect(r?.doc.options[0]!.lines[0]).toEqual(line({ id: "a", bundled: true }));
  });
  it("clientDoc: a hidden $0 line goes whole; a section without its module key; a priced «hidden» line stays (it is visible)", () => {
    const d = docOf([line({ id: "a", unitPriceCents: 0, clientVisible: false }), line({ id: "b", clientVisible: false }), line({ id: "c", sectionId: "m" })], [{ id: "m", kind: "module", module: "gutters", title: "Gutters" }]);
    const o = clientDoc(d).options[0]!;
    expect(o.lines.map((l) => l.id)).toEqual(["b", "c"]);
    expect(o.sections).toEqual([{ id: "m", kind: "module", title: "Gutters" }]);
  });
  it("versionRows: client_visible false only for a $0 line (the server's check)", () => {
    const d = docOf([line({ id: "a", unitPriceCents: 0, clientVisible: false }), line({ id: "b", clientVisible: false })]);
    expect(versionRows(d).lines.map((l) => l.clientVisible)).toEqual([false, undefined]);
  });
  it("«Добавить вариант» of an option with no sections: none on the copy", () => {
    expect("sections" in cloneOption(docOf([line({ id: "a" })]).options[0]!, "Better")).toBe(false);
  });
  it("clientDoc: sections past 40, a subsection without its parent, a repeated id — as the engine counts them", () => {
    const secs = [{ id: "a" }, { id: "a", parentId: "b" }, { id: "sub", parentId: "nope" }, ...Array.from({ length: SECTIONS_MAX }, (_, i) => ({ id: `s${i}` }))];
    const o = clientDoc(docOf([], secs)).options[0]!;
    expect(o.sections!.map((x) => x.id)).toEqual(["a", ...Array.from({ length: SECTIONS_MAX - 3 }, (_, i) => `s${i}`)]);
  });
  it("«Вариант — копия» keeps the sections under new ids (the lines follow their section, DS §8.10)", () => {
    const o = docOf([line({ id: "a", sectionId: "s1" })], [{ id: "s1", title: "Roof" }]).options[0]!;
    const c = cloneOption(o, "Better");
    expect(c.sections).toHaveLength(1);
    expect(c.sections![0]!.title).toBe("Roof");
    expect(c.sections![0]!.id).not.toBe("s1");
    expect(c.lines[0]!.sectionId).toBe(c.sections![0]!.id);
  });
});
