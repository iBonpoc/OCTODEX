/**
 * Wave 4 (docs/specs/13-app-structure.md §3.3 «Изменить»): one form — first name, last name, company; the main person's
 * phones and emails (as iPhone «Контакты»); «Источник ⌄»; «Счета на другой адрес» (one per client, off = the property). Saved offline
 * with «Отменить»; the client card shows the new name and the billing row.
 */
const { waited } = require("../sheet.cjs");

const { openClientInfo } = require("../objectScreen.cjs");
exports.run = async (h) => {
  const p = h.page;
  // the save writes the store's state a moment later (CHECKS §9 №3/№15, #3779): wait for what is checked, never for seconds; the
  // checks below then say what exactly is wrong if it never comes
  const savedC2 = (ok) => p.waitForFunction((src) => {
    const c = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.customers?.find((x) => x.id === "c2");
    return !!c && new Function("c", `return (${src})(c)`)(c);
  }, ok.toString(), { timeout: 8000 });
  const field = (ph) => p.getByPlaceholder(ph, { exact: true }).last();
  await h.go("/clients");
  const db0 = await h.db();
  const david = db0.customers.find((c) => c.id === "c2");
  const src0 = db0.sources.find((s) => s.id === david.sourceId);

  await h.go("/client/edit?id=c2");
  // an old client with only a name: the form splits it
  h.expect((await field("Имя").inputValue()) === "David", `first name from the name (${await field("Имя").inputValue()})`);
  h.expect((await field("Фамилия").inputValue()) === "Kim", `last name from the name (${await field("Фамилия").inputValue()})`);
  await field("Если клиент — фирма").fill("Kim Remodeling");

  // name is required: no first, last or company → «Сохранить» stays on (DS §11 п.3, #3348); the hint over it and, once pressed,
  // the error under the name say why; nothing is saved
  const save = p.getByRole("button", { name: "Сохранить", exact: true }).last();
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await field("Имя").fill("");
  await field("Фамилия").fill("");
  await field("Если клиент — фирма").fill("");
  h.expect(!(await save.isDisabled()), "save is on with no name");
  h.expect(/Нужно имя или компания/.test(await vis("client-save-reason").innerText()), "the hint over the button says why");
  await save.click();
  await vis("field-clientName-error").waitFor({ timeout: 3000 });
  h.expect(/Нужно имя или компания/.test(await vis("field-clientName-error").innerText()), "the error under the name says why");
  h.expect(/\/client\/edit/.test(p.url()) && (await h.db()).customers.find((c) => c.id === "c2").name === "David Kim", "nothing saved, the form stays");
  await field("Имя").fill("David");
  await field("Фамилия").fill("Kim");
  await field("Если клиент — фирма").fill("Kim Remodeling");

  // «⊕ Добавить телефон» (MultiValueField, spec 56 §3а.5): a second phone of the main person
  await p.getByTestId("client-phones-add").click();
  await p.getByTestId("client-phones-row-1-value").locator("input").fill("(818) 555-0177");

  // source
  await p.getByRole("button", { name: new RegExp(src0 ? src0.name : "Источник.*Выберите") }).last().click(); await p.waitForTimeout(300);
  await h.sheet().getByText("Google", { exact: true }).click(); await p.waitForTimeout(300);

  // billing: «Счета на другой адрес» — a switch, the address fields right under it
  await p.getByRole("switch", { name: /^Счета на другой адрес/ }).click();
  await p.waitForTimeout(200);
  // another address needs a street and a city: a press says so under the street (#3348)
  await save.click();
  await vis("field-billing-error").waitFor({ timeout: 3000 });
  h.expect(/\/client\/edit/.test(p.url()), "another address needs a street and a city: the form stays");
  await field("Улица и дом").fill("PO Box 4512");
  await field("Город").fill("Sherman Oaks");
  await field("91103").fill("91413");
  await h.shot("form");
  await save.click();
  h.expect(await waited(savedC2((c) => c.firstName === "David" && c.billing?.city === "Sherman Oaks")), "the client is saved");

  const db = await h.db();
  const c = db.customers.find((x) => x.id === "c2");
  h.expect(c.firstName === "David" && c.lastName === "Kim" && c.companyName === "Kim Remodeling" && c.name === "David Kim", `name parts saved: ${JSON.stringify([c.firstName, c.lastName, c.companyName, c.name])}`);
  h.expect(c.people[0].phones.map((x) => x.number).includes("(818) 555-0177") && c.people[0].phones.length === 2, `second phone saved: ${JSON.stringify(c.people[0].phones)}`);
  h.expect(c.people[0].phones[0].primary === true, "the first phone stays primary");
  h.expect(c.sourceId === "src-google", `source saved (${c.sourceId})`);
  h.expect(c.billing && c.billing.line1 === "PO Box 4512" && c.billing.city === "Sherman Oaks" && c.billing.zip === "91413", `billing saved: ${JSON.stringify(c.billing)}`);

  // the card (DS: the header's panel) shows the billing address among its facts and the new phone among the contacts
  await h.go("/client/c2");
  // #3023: «Для счетов» — the value, then its name under it
  await openClientInfo(p);
  await p.getByTestId("client-for-invoices").first().waitFor({ state: "attached", timeout: 8000 });
  const rows = (await p.getByTestId("client-for-invoices").first().innerText()).replace(/\s+/g, " ");
  h.expect(/PO Box 4512, Sherman Oaks, CA 91413\s*Адрес для счетов/.test(rows), `billing row (${rows})`);
  h.expect(/\(818\) 555-0177/.test(await p.getByTestId("client-people").first().innerText()), "the new phone in the contacts");

  // «Без налога» (П-2a): a switch with the certificate; the card shows the label
  await h.go("/client/edit?id=c2");
  await p.getByRole("switch", { name: "Без налога" }).click();
  await field("Например, № сертификата перепродажи").fill("RC-4512");
  await p.getByRole("button", { name: "Сохранить", exact: true }).last().click();
  h.expect(await waited(savedC2((c) => c.taxExempt === true && c.taxExemptNote === "RC-4512")), "«Без налога» is saved");
  const ce = (await h.db()).customers.find((x) => x.id === "c2");
  h.expect(ce.taxExempt === true && ce.taxExemptNote === "RC-4512", `tax exempt saved: ${JSON.stringify([ce.taxExempt, ce.taxExemptNote])}`);
  await h.go("/client/c2");
  await openClientInfo(p);
  await p.getByTestId("client-for-invoices").first().waitFor({ state: "attached", timeout: 8000 });
  h.expect(/Без налога · RC-4512\s*Налог/.test(await p.getByTestId("client-for-invoices").first().innerText()), "«Без налога» with the certificate on the card («Для счетов»)");

  // back to «same as the property»: billing cleared
  await h.go("/client/edit?id=c2");
  await p.getByRole("switch", { name: /^Счета на другой адрес/ }).click();
  await p.getByRole("button", { name: "Сохранить", exact: true }).last().click();
  h.expect(await waited(savedC2((c) => !c.billing)), "billing cleared is saved");
  h.expect(!(await h.db()).customers.find((x) => x.id === "c2").billing, "billing cleared = the property address");

  // the form is the office's: the tech does not open it by address (the server refuses his update)
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/client/edit?id=c2");
  h.expect((await p.getByPlaceholder("Фамилия", { exact: true }).count()) === 0, "tech: no client form");
};
