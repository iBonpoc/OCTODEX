/** #3760 wave 1: a form's caption goes inside ONE text field (the floating label), anything else keeps it above (DS §11 п.5). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { floatsInside } from "../src/ui/floatLabelRule";

const TextField = () => null;
const MoneyField = () => null;
const ChoiceChips = () => null;
const SelectField = () => null;
const View = "View";
const fields = new Set<unknown>([TextField, MoneyField]);
const el = (type: unknown, props: Record<string, unknown> = {}) => ({ type, props, key: null });

describe("floatsInside", () => {
  it("one text field (or a field built on it) — the label goes inside", () => {
    expect(floatsInside(el(TextField, { value: "" }), fields)).toBe(true);
    expect(floatsInside(el(MoneyField, { cents: 0 }), fields)).toBe(true);
  });
  it("chips, a select, a field wrapped in a View — the caption stays above", () => {
    expect(floatsInside(el(ChoiceChips), fields)).toBe(false);
    expect(floatsInside(el(SelectField), fields)).toBe(false);
    expect(floatsInside(el(View, { children: el(TextField) }), fields)).toBe(false);
  });
  it("several children, text, nothing — above", () => {
    expect(floatsInside([el(TextField), el(View)], fields)).toBe(false);
    expect(floatsInside("text", fields)).toBe(false);
    expect(floatsInside(null, fields)).toBe(false);
    expect(floatsInside(undefined, fields)).toBe(false);
  });
  it("the one big value of a sheet and the plate field keep their own look", () => {
    expect(floatsInside(el(TextField, { big: true }), fields)).toBe(false);
    expect(floatsInside(el(TextField, { plate: true }), fields)).toBe(false);
  });
});

describe("#3760 wiring (source)", () => {
  const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
  it("the forms' caption wrappers ask labelInside first", () => {
    for (const p of ["src/features/fields.tsx", "src/features/EventForm.tsx", "src/features/VisitForm.tsx", "src/features/comms/CallSheet.tsx", "src/features/comms/MessageSheet.tsx", "src/features/tasks/TaskSheet.tsx"]) {
      expect(src(p), p).toMatch(/labelInside\(label, children\)/);
    }
    expect(src("src/features/fields.tsx")).toMatch(/registerFloatField\(MoneyField, PctField\)/);
  });
  it("«Новый клиент»: phones and emails carry the label «Телефон» / «Email» inside", () => {
    const s = src("src/app/client/edit.tsx");
    expect(s).toMatch(/fieldLabel=\{t\("co\.phone"\)\}/);
    expect(s).toMatch(/fieldLabel=\{t\("co\.email"\)\}/);
  });
  it("the error frame is `status.bad.text` (≥ 3:1), not `bad.fill`", () => {
    for (const p of ["src/ui/controls.tsx", "src/ui/selectField.tsx", "src/ui/requiredForm.tsx"]) {
      expect(src(p), p).not.toMatch(/shownError \? c\.status\.bad\.fill|field\.error \? 1 : 0, borderColor: c\.status\.bad\.fill/);
    }
  });
});

describe("labelOverhang", () => {
  it("is half of the raised label's line (it sits centred on the frame's top line), never cut by a sheet's top", async () => {
    const { labelOverhang } = await import("../src/ui/floatLabelRule");
    const { component, font } = await import("@octo/design-tokens");
    const line = Math.round(font.size.input * font.lineHeight.body);
    expect(labelOverhang(line)).toBe(Math.ceil((line * component.floatField.labelScale) / 2));
    expect(labelOverhang(line)).toBeGreaterThan(0);
  });
});

describe("#3760 optional fields say so (DS §11 п.4)", () => {
  it("withOptional: « · необязательно» only on an optional field", async () => {
    const { withOptional } = await import("../src/ui/floatLabelRule");
    expect(withOptional("Фамилия", true, "необязательно")).toBe("Фамилия · необязательно");
    expect(withOptional("Имя", false, "необязательно")).toBe("Имя");
    expect(withOptional("Имя", undefined, "необязательно")).toBe("Имя");
  });
  it("isOptionalField: a field of a converted form not among its required ones is optional; unknown forms — not guessed", async () => {
    const { isOptionalField } = await import("../src/features/requiredFields");
    expect(isOptionalField("client/edit.tsx", "clientName")).toBe(false);
    expect(isOptionalField("client/edit.tsx", "address")).toBe(false);
    expect(isOptionalField("client/edit.tsx", "billing")).toBe(false);
    expect(isOptionalField("client/edit.tsx")).toBe(true);
    expect(isOptionalField("client/edit.tsx", "lastName")).toBe(true);
    expect(isOptionalField("job/new.tsx")).toBe(false); // todo: its required fields are not known yet
    expect(isOptionalField("nope.tsx")).toBe(false);
  });
  it("«Новый клиент» marks its optional fields, not the required ones; the descriptions and notes of the sheets too", () => {
    const s = readFileSync(join(__dirname, "../src/app/client/edit.tsx"), "utf8");
    for (const k of ["client.f.last", "client.f.taxExemptNote", "prop.unit", "co.state", "lead.missing.zip"]) expect(s, k).toMatch(new RegExp(`label=\\{t\\("${k.replace(/\./g, "\\.")}"\\)\\} optional=\\{opt\\(\\)\\}`));
    expect(s).not.toMatch(/client\.f\.first"\)\} optional/);
    // #3772 (variant A): a name OR a company — one of two is required, so neither says «необязательно»; each its own row (no cut half row)
    expect(s).not.toMatch(/client\.f\.company"\)\} optional/);
    expect(s).not.toMatch(/<FieldRow>\s*<Labeled label=\{t\("client\.f\.first"\)\}/);
    // #3772: «телефон или email» — the wrong frame on both lists; the city says its format (no example under a floating label)
    expect(s).toMatch(/testID="client-emails"\s*invalid=\{!!reach\.error\}/);
    expect(s).toMatch(/label=\{t\("w3772\.cityStateZip"\)\}/);
    const sheets = readFileSync(join(__dirname, "../src/features/client/ClientSheets.tsx"), "utf8");
    expect(sheets).toMatch(/fieldLabel=\{t\("co\.phone"\)\}/);
    expect(sheets).toMatch(/fieldLabel=\{t\("co\.email"\)\}/);
    expect(readFileSync(join(__dirname, "../src/features/LegalAgree.tsx"), "utf8")).not.toMatch(/error \? c\.status\.bad\.fill/);
    expect(readFileSync(join(__dirname, "../src/app/estimate/new.tsx"), "utf8")).not.toMatch(/missing \? \{ borderWidth: component\.hairline, borderColor: c\.status\.bad\.fill/);
    expect(s).not.toMatch(/co\.street"\)\} optional/);
    for (const [p, k] of [["src/features/EventForm.tsx", "plan5.ev.description"], ["src/features/tasks/TaskSheet.tsx", "plan5.ev.description"], ["src/features/comms/CallSheet.tsx", "w6.call.note"], ["src/features/VisitForm.tsx", "lead.book.note"]]) {
      expect(readFileSync(join(__dirname, "..", p), "utf8"), p).toContain(`<Field label={t("${k}")} optional>`);
    }
  });
  it("the phones' wrong frame is on the first phone's field, not around the row", () => {
    const s = readFileSync(join(__dirname, "../src/app/client/edit.tsx"), "utf8");
    expect(s).toMatch(/<Anchored field=\{reach\} frame=\{false\}>/);
    expect(s).toMatch(/invalid=\{!!reach\.error\}/);
  });
});
