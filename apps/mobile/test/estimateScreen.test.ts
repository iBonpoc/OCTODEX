/**
 * #5571 (spec 93 §4.1, С5): which screen `/estimate/<id>` is — the whole table: every status × the director, the office, the salesman, the technician with an
 * estimate of his own and with the office's × another person's deal, prices that did not come, an old estimate without a document.
 */
import { describe, expect, it } from "vitest";
import type { Estimate, EstimateStatus, Role } from "../src/data/types";
import { canEditEstimate, estimateEditHref, estimateScreen } from "../src/features/estimate/estimateScreen";

const ALL: EstimateStatus[] = ["draft", "sent", "awaiting_countersign", "approved", "declined"];
const est = (status: EstimateStatus, x: Partial<Estimate> = {}) => ({ id: "e", status, createdBy: "office", doc: { options: [{ id: "o", name: "", lines: [] }] }, ...x }) as unknown as Estimate;
const screens = (role: Role, x?: Partial<Estimate>) => ALL.map((s) => estimateScreen(est(s, x), { role, me: "me" }));
const edits = (role: Role, x?: Partial<Estimate>) => ALL.filter((s) => canEditEstimate(est(s, x), { role, me: "me" }));
const READ = ALL.map(() => "view");

describe("which screen an estimate opens (#5571)", () => {
  it("who may change it: a draft is the editor, everything else is read", () => {
    for (const role of ["director", "dispatcher", "admin", "sales"] as Role[]) expect(screens(role), role).toEqual(["editor", ...READ.slice(1)]);
    expect(screens("tech", { createdBy: "me" })).toEqual(["editor", ...READ.slice(1)]);
  });
  it("the technician and the office's estimate, prices that did not come, another person's deal, an old one without a document: read in every status", () => {
    expect(screens("tech")).toEqual(READ);
    expect(screens("tech", { createdBy: undefined })).toEqual(READ);
    for (const role of ["director", "sales", "tech"] as Role[])
      for (const x of [{ pricesHidden: true }, { moneyHidden: true }, { doc: undefined }, { doc: { options: [] } as never }] as Partial<Estimate>[]) {
        expect(screens(role, { createdBy: "me", ...x }), `${role} ${Object.keys(x)}`).toEqual(READ);
        expect(edits(role, { createdBy: "me", ...x })).toEqual([]);
      }
  });
  it("the pencil stays where it was: a sent one may be changed, one the client signed may not", () => {
    const can = edits("director");
    expect(can).toContain("draft");
    expect(can).toContain("sent");
    for (const s of ["awaiting_countersign", "approved"] as const) expect(can, s).not.toContain(s);
  });
  it("where it is changed: a draft on its own address, any other in the editor over its card", () => {
    expect(estimateEditHref({ id: "e/1", status: "draft" })).toBe("/estimate/e%2F1");
    expect(estimateEditHref({ id: "e1", status: "draft" }, "line=a")).toBe("/estimate/e1?line=a");
    expect(estimateEditHref({ id: "e1", status: "sent" }, "line=a")).toBe("/estimate/new?id=e1&line=a");
  });
});
