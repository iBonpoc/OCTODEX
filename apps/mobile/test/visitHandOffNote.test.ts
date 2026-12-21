/** unit:visitHandOffNote — #5008 Ж1: the salesman's note to the office on a signed visit («оплату примет офис») carries no sum in its
 *  text: other salesmen read the job's notes, and the sum of another person's deal is not theirs (#4986). The office sees it in the invoice. */
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";
import { handOffNote } from "../src/features/visitHandOff";

describe("unit:visitHandOffNote — #5008 Ж1", () => {
  for (const lang of ["ru", "en", "es"] as const) {
    it(`${lang}: the note's text has no place for a sum`, () => {
      const t = tFor(lang);
      const n = handOffNote({ jobId: "j1" }, t)!;
      expect(n).toMatchObject({ subjectType: "job", subjectId: "j1", visibility: "team" });
      expect(n.body).not.toMatch(/\{amount\}|\$|\d/);
      expect(t("proto.visit.handOffNote", { amount: "$1,234.00" })).not.toContain("1,234");
    });
  }
  it("a lead's visit — on the lead; nothing to hang it on — no note", () => {
    const t = tFor("ru");
    expect(handOffNote({ leadId: "l1" }, t)).toMatchObject({ subjectType: "lead", subjectId: "l1" });
    expect(handOffNote({}, t)).toBeNull();
  });
});
