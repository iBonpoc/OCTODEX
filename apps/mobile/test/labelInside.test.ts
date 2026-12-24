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
    expect(src("src/features/fields.tsx")).toMatch(/labelInside\(label, children, required\)/);
    for (const p of ["src/features/EventForm.tsx", "src/features/VisitForm.tsx", "src/features/comms/CallSheet.tsx", "src/features/comms/MessageSheet.tsx", "src/features/tasks/TaskSheet.tsx"]) {
      expect(src(p), p).toMatch(/CaptionField as Field/);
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
