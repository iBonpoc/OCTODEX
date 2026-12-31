/**
 * e2e 4369 — #4369 (founder 13.12, iPhone and web: «При создании лида не могу ввести штат, ZIP и email. А когда создал лид и
 * нажимаю «＋ Email» — открывается поле с добавлением телефона»). Every view.
 * С1 the new lead form has Email, State (the company's by default; both under «Ещё», #5091) and ZIP (beside the city once the
 *    street is typed); a wrong email / ZIP is said under its field and nothing is saved; right — the lead keeps all three.
 * С2 (#5091) a lead with no address: «Чего не хватает» has one line for it («＋ Адрес работ»), none for the email or ZIP.
 * С2б (#4493) a street without a ZIP: «＋ ZIP» opens the address sheet with the keyboard in the ZIP field.
 * С3 the lead made a client (S3): its property has the lead's state and ZIP.
 * By testID; waits on what it checks.
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => vis(id).locator("input, textarea").first();
  // the store writes after a moment (250 ms): wait for the lead itself
  const leadNamed = async (name) => {
    await p.waitForFunction((n) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.some((x) => x.name === n), name, { timeout: 8000 });
    return ((await h.db()).leads ?? []).find((l) => l.name === name);
  };
  // ---- С1: the form
  await h.go("/lead/new");
  const coState = ((await h.db()).company?.address?.state ?? "").trim().toUpperCase();
  await vis("field-phone").waitFor({ timeout: 5000 });
  await vis("new-lead-more").click();
  await vis("field-email").waitFor({ timeout: 5000 });
  await input("new-lead-street").fill("4369 Elm St");
  await vis("field-zip").waitFor({ timeout: 5000 });
  h.expect((await input("new-lead-state").inputValue()) === coState, `the state is the company's by default (${coState})`);
  const before = ((await h.db()).leads ?? []).length;
  await input("field-phone").fill("(555) 201-4369");
  await input("field-name").fill("Nora Diaz");
  await input("field-email").fill("nora-at-example");
  await input("field-zip").fill("891");
  await vis("lead-save").click();
  await vis("field-email-error").waitFor({ timeout: 3000 });
  await vis("field-zip-error").waitFor({ timeout: 3000 });
  h.expect(((await h.db()).leads ?? []).length === before, "a wrong email / ZIP: nothing saved");
  await h.shot("errors");
  await input("field-email").fill("nora@example.com");
  await input("field-zip").fill("89501");
  await input("new-lead-state").fill("NV");
  await vis("lead-save").click();
  await p.waitForURL(/\/lead\/(?!new)/, { timeout: 8000 });
  const made = await leadNamed("Nora Diaz");
  h.expect(!!made, "the lead is saved");
  h.expect(made.email === "nora@example.com" && made.state === "NV" && made.zip === "89501", `the lead keeps email, state, ZIP (${JSON.stringify({ e: made.email, s: made.state, z: made.zip })})`);

  // ---- С2: a lead with no address
  await h.go("/lead/new");
  await vis("field-phone").waitFor({ timeout: 5000 });
  await input("field-phone").fill("(555) 202-4369");
  await input("field-name").fill("Omar Reyes");
  await vis("lead-save").click();
  await p.waitForURL(/\/lead\/(?!new)/, { timeout: 8000 });
  const omar = await leadNamed("Omar Reyes");
  h.expect(!!omar && !omar.email, "a lead without an email");
  h.expect(!omar.state, `no street, city or ZIP: the default state alone is not kept as an address (${omar.state})`);
  await vis("lead-missing-address").waitFor({ timeout: 8000 });
  for (const gone of ["lead-missing-email", "lead-missing-zip", "lead-missing-request"]) h.expect((await p.getByTestId(gone).count()) === 0, `no «${gone}» while there is no address`);
  await vis("lead-missing-address").getByRole("button").first().click();
  await h.sheet().getByPlaceholder("Улица, дом, офис", { exact: true }).fill("7 Oak St");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).first().click();
  await sheetGone(p);

  // ---- С2б (#4493, DS §13.2): «⊕ ZIP» opens the address sheet with the keyboard in the ZIP field, not on the street
  await vis("lead-missing-zip").waitFor({ timeout: 8000 });
  await vis("lead-missing-zip").getByRole("button").first().click();
  await p.waitForFunction(() => {
    const a = document.activeElement;
    return !!a && a.tagName === "INPUT" && !!a.closest('[data-testid="lead-address-zip"]');
  }, null, { timeout: 5000 });
  await h.shot("plus-zip");
  await p.keyboard.type("89502");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).first().click();
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === id)?.zip === "89502", omar.id, { timeout: 5000 });

  // ---- С3: the lead made a client — the property has its state and ZIP
  await h.go(`/lead/${made.id}`);
  await vis("lead-header-status").click();
  await vis("lead-header-status-won").click();
  await vis("lead-make-client").click();
  await p.waitForFunction((id) => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === id)?.customerId, made.id, { timeout: 5000 });
  const d = await h.db();
  const lead = d.leads.find((l) => l.id === made.id);
  const prop = d.properties.find((x) => x.id === lead.propertyId);
  h.expect(prop?.place?.state === "NV" && prop?.place?.zip === "89501", `the property has the lead's state and ZIP (${JSON.stringify(prop?.place)})`);
  h.expect(/NV 89501/.test(prop?.city ?? ""), `the property's line says «NV 89501» (${prop?.city})`);
};
