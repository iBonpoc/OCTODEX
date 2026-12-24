/**
 * Client language (founder's rule 05.11.2026, docs/specs/07 §2.1): each person of a lead / client can have their own; the card
 * shows it. The company's own setting is gone from «Сметы и оплата» (#4740, founder 18.12 #4691). The app's language does not change.
 */
exports.run = async (h) => {
  const p = h.page;
  // #4740 (founder 18.12 #4691): no company setting on «Сметы и оплата» — he keeps a template per language; the person's own stays
  await h.go("/company/documents");
  await p.getByTestId("co-group-estimate").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Язык документов для клиентов").locator("visible=true").count()) === 0, "no «Язык документов для клиентов» in the company's settings");
  let db = await h.db();

  // a person's own language beats the company's: Tom Becker reads Russian
  const tom = db.leads.find((x) => x.name === "Tom Becker");
  await h.go(`/lead/${tom.id}`);
  // #5105: a phone of the lead's «⌄» opens the people sheet
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await p.getByTestId("lead-fold-phone-0").locator("visible=true").first().click();
  // «Язык · Любой ⌄» — a row with a menu (spec 56 §3а.3)
  await h.sheet().getByTestId("people-0-lang-button").click();
  await p.getByTestId("people-0-lang-ru").click();
  await p.getByRole("menu").waitFor({ state: "detached" });
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  const t2 = db.leads.find((x) => x.id === tom.id);
  h.expect(t2.people && t2.people[0].language === "ru", "main person: Russian");
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await h.expectText(/Язык: RU/, "language on the lead card");
  // the app itself stays in Russian
  await h.expectText(/Контакты клиента|Контакт/, "app language unchanged");
};
