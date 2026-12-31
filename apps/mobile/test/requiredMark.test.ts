/**
 * #5229 (DS §11 п.4; founder 23.12: «обычно же делают просто обязательные поля… красной звездочкой, и все»): which fields get
 * the red «*», and the word «необязательно» never comes back.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REQUIRED_FORMS, requiredIds, SHEET_REQUIRED } from "../src/features/requiredFields";
import { oneOfHint, requiredOf } from "../src/ui/requiredLogic";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const src = (p: string) => readFileSync(join(__dirname, "..", "src", p), "utf8");

describe("which fields are required", () => {
  it("the screens' forms: empty is not taken — «*»", () => {
    const got = Object.fromEntries(REQUIRED_FORMS.filter((f) => f.status === "done").map((f) => [f.file, requiredIds(f.file)]));
    expect(got).toEqual({
      "lead/new.tsx": ["name"],
      "expense/new.tsx": ["amount"],
      "expense/[id].tsx": ["amount", "vendor"],
      // the email and the tax rate may stand empty: only a wrong text is refused
      "suppliers/[id].tsx": ["name"],
      // a name or a company, a phone or an email: a hint under the group, no two «*»; the address is not required (#5331)
      "client/edit.tsx": ["billing"],
      "f/[token].tsx": [],
    });
  });
  it("a «one of» group is marked as such, never required field by field", () => {
    const oneOf = REQUIRED_FORMS.flatMap((f) => f.fields.filter((x) => x.kind === "oneOf").map((x) => `${f.file}:${x.id}`));
    expect(oneOf).toEqual(["lead/new.tsx:phone", "client/edit.tsx:clientName", "client/edit.tsx:reach", "f/[token].tsx:phone"]);
  });
  it("the sheets", () => {
    expect(SHEET_REQUIRED.event).toEqual(["title"]);
    expect(SHEET_REQUIRED.timeOff).toEqual(["person"]);
    expect(SHEET_REQUIRED.task).toEqual(["subject", "title"]);
    expect(SHEET_REQUIRED.leadClose).toEqual(["closeReason", "closeReasonText"]);
    expect(SHEET_REQUIRED.pay).toEqual(["pay-amount"]);
  });
  it("a caption over a control sees a required field under it", () => {
    const el = (props: Record<string, unknown>) => ({ props });
    expect(requiredOf(el({ required: true }))).toBe(true);
    expect(requiredOf(el({ field: { required: true } }))).toBe(true);
    expect(requiredOf(el({ children: [null, el({ place: { required: true } })] }))).toBe(true);
    expect(requiredOf(el({ field: { required: false } }))).toBe(false);
    expect(requiredOf("text")).toBe(false);
  });
});

describe("a «one of» group's words", () => {
  it("are said only while ALL its fields are empty", () => {
    expect(oneOfHint("one of", "", "  ")).toBe("one of");
    expect(oneOfHint("one of", "(555) 555-0100", "")).toBeUndefined();
    expect(oneOfHint("one of", "", "a@example.com")).toBeUndefined();
  });
  it("every group's screen asks `oneOfHint`, never the bare words", () => {
    for (const p of ["app/lead/new.tsx", "app/client/edit.tsx", "app/job/new.tsx", "app/f/[token].tsx"]) expect(src(p), p).not.toMatch(/(?<!oneOfHint\()t\("form\.oneOf\./);
  });
});

describe("«необязательно» does not come back", () => {
  // the client's own choice of an add-on in an estimate is not a form field
  const ADDONS = new Set(["est.optional", "portal.addons", "b1.optionalIncluded", "px3.est.optional", "est.pdf.notIncluded", "ue.addonChip", "mod.gutters.photoPage.optional", "mod.gutters.photoPage.optionalRow"]);
  for (const [lang, dict] of [["ru", ru], ["en", en], ["es", es]] as const) {
    it(`${lang}: no string says a field is optional`, () => {
      const bad = Object.entries(dict).filter(([k, v]) => !ADDONS.has(k) && /необязательн|\boptional\b|\bopcional\b/i.test(v));
      expect(bad).toEqual([]);
    });
  }
  it("the old mechanism is gone", () => {
    for (const p of ["features/fields.tsx", "features/requiredFields.ts", "ui/floatLabelRule.ts"]) expect(src(p), p).not.toMatch(/withOptional|isOptionalField|w3760\.optional/);
  });
});

describe("«Новый клиент»: the groups", () => {
  it("the wrong frame of «phone or email» stays on both lists, the words of the group under it", () => {
    const s = src("app/client/edit.tsx");
    expect(s).toMatch(/<Anchored field=\{reach\} frame=\{false\}>/);
    expect(s).toMatch(/testID="client-emails"\s*invalid=\{!!reach\.error \|\| !!mail\.error\}/);
    expect(s).toMatch(/form\.oneOf\.reach/);
    expect(s).toMatch(/label=\{t\("w3772\.cityStateZip"\)\}/);
  });
});
