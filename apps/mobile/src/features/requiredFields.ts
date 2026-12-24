/**
 * Registry of the forms with required fields (DS §11 п.3–4, спека редактора сметы Р10): form → field → testID → error key.
 * One rule everywhere: the main button is always enabled; pressing it with a wrong required field shows the error under
 * EVERY wrong field and scrolls to the first (`useRequiredForm`, ui/requiredForm.tsx).
 *
 * `done` — the form is converted: the guard (test/requiredFields.test.ts) reads its source — every field is bound
 * (`form.field("<id>")`), its error text is the dictionary key `errorKey`, and the form's e2e spec looks for
 * `field-<id>-error`. `exempt` — not a form of required fields (with the reason). `todo` — still the old way (a disabled button); the guard searches ALL of src/app for the old
 * pattern, so a form that is not listed here fails the test, and a listed `todo` that has been converted fails it too
 * (move it to `done`).
 */
export type RequiredFormStatus = "done" | "todo" | "exempt";
export interface RequiredField {
  id: string;
  /** the dictionary key of the text under the field */
  errorKey: string;
}
export interface RequiredForm {
  /** the screen file under src/app, with the route it serves */
  file: string;
  route: string;
  status: RequiredFormStatus;
  /** `exempt` only: why this screen is not a form of required fields */
  why?: string;
  /** `done` only: the required fields */
  fields: RequiredField[];
  /** `done` only: the e2e spec (in e2e/specs) that presses the main button on an empty form */
  e2e?: string;
}

export const fieldTestID = (id: string) => `field-${id}`;

export const REQUIRED_FORMS: RequiredForm[] = [
  {
    file: "lead/new.tsx",
    route: "/lead/new",
    status: "done",
    fields: [
      { id: "phone", errorKey: "form.req.phone" },
      { id: "name", errorKey: "form.req.name" },
    ],
    e2e: "278-required-fields.cjs",
  },
  { file: "visit/[id].tsx", route: "/visit/[id]", status: "exempt", fields: [], why: "one value, «Способ» of the payment (#4573): bound in usePayWay (payments/PayMethodField.tsx), the same for the sheet and the deposit; e2e 230" },
  { file: "expense/new.tsx", route: "/expense/new", status: "done", fields: [{ id: "amount", errorKey: "form.req.amount" }], e2e: "278-required-fields.cjs" },
  { file: "expense/[id].tsx", route: "/expense/[id]", status: "done", fields: [{ id: "amount", errorKey: "form.req.amount" }, { id: "vendor", errorKey: "exp.vendorOwnNeed" }], e2e: "2009-expense-edit.cjs" },
  {
    file: "suppliers/[id].tsx",
    route: "/suppliers/[id]",
    status: "done",
    fields: [
      { id: "name", errorKey: "form.req.supName" },
      { id: "email", errorKey: "sup.emailBad" },
      { id: "tax", errorKey: "num.bad.percentMax" },
    ],
    e2e: "278-required-fields.cjs",
  },
  {
    file: "client/edit.tsx",
    route: "/client/edit",
    status: "done",
    fields: [
      { id: "clientName", errorKey: "client.f.nameNeeded" },
      { id: "reach", errorKey: "proto.client.form.reach" },
      { id: "address", errorKey: "proto.client.form.address" },
      { id: "billing", errorKey: "proto.client.form.billing" },
    ],
    e2e: "278-required-fields.cjs",
  },
  { file: "job/new.tsx", route: "/job/new", status: "todo", fields: [] },
  { file: "job/schedule.tsx", route: "/job/schedule", status: "todo", fields: [] },
  { file: "client/import.tsx", route: "/client/import", status: "todo", fields: [] },
  { file: "company/checklist/[id].tsx", route: "/company/checklist/[id]", status: "todo", fields: [] },
  { file: "settings/delete-account.tsx", route: "/settings/delete-account", status: "todo", fields: [] },
  // #5051: the wrong numbers of the card go through the form (the press leads to the field); the name and the cost are not converted yet
  { file: "catalog/[id].tsx", route: "/catalog/[id]", status: "exempt", fields: [], why: "what is missing (the name, the cost) is said in one place at «Сохранить» (`catalog-need`, design review of #1728); only a text that is not a number leads to its field" },
  { file: "company/[section].tsx", route: "/company/[section]", status: "exempt", fields: [], why: "#5065: only the wrong numbers of «Новые сметы» lead to their fields; the name (the button off) and the rows of contacts and licenses are still the old way" },
  { file: "team.tsx", route: "/team", status: "todo", fields: [] },
  { file: "purchase-order/[id].tsx", route: "/purchase-order/[id]", status: "exempt", fields: [], why: "#5051, #5065: only a tax rate or a quantity that is not one leads to its field; the supplier, the lines and the date are still the old way (a disabled button)" },
  // #3717: a phone or an email — the words go under the phone (the first of the two)
  { file: "f/[token].tsx", route: "/f/[token]", status: "done", fields: [{ id: "phone", errorKey: "intake.needContact" }], e2e: "178-lead-intake-page.cjs" },
  { file: "estimate/templates.tsx", route: "/estimate/templates", status: "todo", fields: [] },
  { file: "auth/company.tsx", route: "/auth/company", status: "exempt", fields: [], why: "#5065: the markup leads to its field; the name is still the old way (the button off)" },
  { file: "auth/sign-in.tsx", route: "/auth/sign-in", status: "todo", fields: [] },
  { file: "job/[id].tsx", route: "/job/[id]", status: "exempt", fields: [], why: "the note composer: «Добавить» is off while the note is empty — one optional input, not a form" },
  // the estimate editor is the exception of DS §12.8: its own rules (РС-4)
  { file: "estimate/new.tsx", route: "/estimate/new", status: "exempt", fields: [], why: "the editor: an open row checks itself in place (useRequiredForm for its fields, DS §8.3); the page's main buttons follow in РС-7 (ActionBar)" },
];

/**
 * #3760 (DS §11 п.4): is a field of a converted form optional? A form in this registry with status `done` lists ALL its required
 * fields, so any other field of it (`fieldId` not listed, or a field with no id) is optional. A form outside the registry or not
 * converted yet — unknown: false (no «необязательно» is guessed).
 */
export function isOptionalField(file: string, fieldId?: string): boolean {
  const form = REQUIRED_FORMS.find((f) => f.file === file && f.status === "done");
  if (!form) return false;
  return !fieldId || !form.fields.some((f) => f.id === fieldId);
}
