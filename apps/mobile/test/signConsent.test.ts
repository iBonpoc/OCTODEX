/** #1104 п.5: the estimate is not «completed work» — only the visit's signature confirms that. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tFor } from "../src/i18n/translate";

const SRC = join(__dirname, "..", "src");
const files: string[] = [];
const walk = (d: string) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.tsx$/.test(f) && files.push(join(d, f))));
walk(SRC);

describe("the line under a signature pad", () => {
  it("the estimate's own line does not say «выполненную работу» / «completed work»", () => {
    expect(tFor("ru")("est.signConsent")).toBe("Подписывая, клиент принимает смету и сумму.");
    expect(tFor("ru")("est.signConsent")).not.toMatch(/выполненн/i);
    expect(tFor("en")("est.signConsent")).not.toMatch(/completed/i);
    expect(tFor("es")("est.signConsent")).not.toMatch(/realizad|complet/i);
  });
  it("only the visit's pad uses the default line (completed work); every other <SignaturePad> says what it confirms, or nothing", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/<SignaturePad\b[^>]*?(?:\n[^>]*?)*?>/g)) {
        if (!/\bconsent=/.test(m[0]) && !f.endsWith(join("app", "visit", "[id].tsx"))) bad.push(f.slice(SRC.length));
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("a closed visit promises nothing that does not exist (#1104 п.6)", () => {
  it("no «report goes to the client» on the closed visit: there is no report", () => {
    for (const lang of ["ru", "en", "es"] as const) expect(tFor(lang)("visit.completedHint"), lang).not.toMatch(/отч[её]т|report|informe/i);
  });
});

describe("the client's E-SIGN consent comes before the field (#5146, #5161; founder 23.12)", () => {
  // the company's own signature, the completed work of a visit, the look of the pad in the showcase
  const NOT_A_DOCUMENT_OF_THE_CLIENT = ["app/visit/[id].tsx", "app/estimate/signature.tsx", "features/showcase/Notices.tsx"];
  it("a file that draws <SignaturePad> for the client draws it inside <SignConsent>", () => {
    const bad: string[] = [];
    for (const f of files) {
      const rel = f.slice(SRC.length + 1).split("\\").join("/");
      if (NOT_A_DOCUMENT_OF_THE_CLIENT.includes(rel)) continue;
      const outside = readFileSync(f, "utf8").replace(/<SignConsent\b[\s\S]*?<\/SignConsent>/g, "");
      for (const m of outside.matchAll(/<SignaturePad\b[\s\S]*?\/>/g)) if (!m[0].includes('t("est.countersign.padLabel")')) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
  it("#5330: the consent promises the copy electronically, not a letter; the note names the document only and the paper copy, by the company's name", () => {
    for (const lang of ["ru", "en", "es"] as const) {
      const t = tFor(lang);
      expect(t("portal.consent"), lang).not.toMatch(/e-?mail|correo|почт/i);
      expect(t("portal.consentNote", { company: "Acme Gutters" }), lang).toContain("Acme Gutters");
      expect(t("portal.consentNoteUs"), lang).not.toMatch(/[{}]/);
    }
    expect(tFor("en")("portal.consent")).toBe("I agree to sign electronically and receive my copy electronically (E-SIGN)");
  });
  it("#5330: the words stand in one place — SignConsent; every client's signature tells it the company", () => {
    const uses = files.filter((f) => /t\("portal\.consent(Note|NoteUs)?"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(SRC.length + 1).split("\\").join("/"));
    expect(uses).toEqual(["features/SignBlock.tsx"]);
  });
  it("#5330: every client's signature hands over the consent that was on the screen", () => {
    const all = files.map((f) => ({ f, s: readFileSync(f, "utf8") }));
    // the three blocks: what they call when the stroke is confirmed
    const blocks = all.flatMap(({ s }) => [...s.matchAll(/<SignConsent\b[\s\S]*?<\/SignConsent>/g)].map((m) => m[0]));
    expect(blocks).toHaveLength(3);
    for (const b of blocks) expect(b).toMatch(/onConfirm=\{\(\w+\) => onSign\([^\n]*\bshown\)\}/);
    // the calls that take a signature
    const calls = all.flatMap(({ s }) => s.split("\n").filter((l) => /\b(store\.(signEstimate|approveEstimate)|acceptPortal|acceptChangeOrderPortal)\(|store\.approveChangeOrder\([^\n]*svg/.test(l) && !l.includes("export ")));
    expect(calls).toHaveLength(8);
    for (const c of calls) expect(c).toMatch(/\bshown\b/);
  });
  it("#5330: on the employee's phone the company is named as on /p/ (its dba first), not by the account's name", () => {
    const signs = files.map((f) => readFileSync(f, "utf8")).flatMap((s) => [...s.matchAll(/<(?:SignBlock|ChangeOrderSign|LegacySign)\b[\s\S]*?\bcompany=\{([^\n]*?)\}(?= |\n)/g)].map((m) => m[1]!));
    expect(signs.length).toBe(6);
    for (const s of signs) expect(s).toMatch(/^(data\.company\.name|companyForPortal\(store\.db, store\.companyName \?\? ""\)\.name)$/);
  });
});
