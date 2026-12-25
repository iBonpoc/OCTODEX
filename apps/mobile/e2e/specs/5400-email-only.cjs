/**
 * e2e 5400 (#5331) — имя и телефон ИЛИ email, адрес не обязателен. Every view, by testID.
 * С1 ДАНО «Новый лид»; КОГДА только имя и email, «Сохранить» ТОГДА лид записан без телефона и адреса, после перезагрузки он есть;
 *    в списке лидов у него письмо, а не звонок.
 * С2 ДАНО «Новый клиент»; КОГДА только имя и email ТОГДА клиент записан без объекта и есть после перезагрузки.
 * С3 неполный телефон и неверный email — ошибка, ничего не записано.
 * С4 ДАНО клиент без адреса; в «Плане» «＋ Осмотр» он есть, выбор открывает форму адреса.
 */
const line = require("../estimateLine.cjs");
const { sheetGone } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => tid(id).locator("input").first();
  const has = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 6000 });

  // С3 + С1
  await h.go("/lead/new");
  await tid("field-name").waitFor({ timeout: 8000 });
  await tid("field-phone-hint").waitFor({ timeout: 3000 });
  h.expect(!(await tid("field-phone").innerText()).includes("*"), "С1: no «*» on the phone");
  h.expect((await tid("field-name").innerText()).includes("*"), "С1: «*» on the name");
  const top = async (id) => (await tid(id).boundingBox()).y;
  const [yName, yPhone, yEmail, yHint] = [await top("field-name"), await top("field-phone"), await top("field-email"), await top("field-phone-hint")];
  h.expect(yName < yPhone && yPhone < yEmail && yEmail < yHint, `С1: name, phone, email, the words under the pair (${[yName, yPhone, yEmail, yHint].map(Math.round)})`);
  await input("field-name").fill("Eve Emailonly");
  await input("field-phone").fill("(626) 55");
  await tid("lead-save").click();
  await tid("field-phone-error").waitFor({ timeout: 3000 });
  h.expect(!((await h.db()).leads ?? []).some((l) => l.name === "Eve Emailonly"), "С3: an incomplete phone — nothing saved");
  await input("field-phone").fill("");
  await input("field-email").fill("eve@");
  await tid("lead-save").click();
  await tid("field-email-error").waitFor({ timeout: 3000 });
  h.expect(!((await h.db()).leads ?? []).some((l) => l.name === "Eve Emailonly"), "С3: a wrong email — nothing saved");
  await input("field-email").fill("eve.only@example.com");
  h.expect((await p.getByTestId("field-phone-hint").count()) === 0, "С1: the words of the group are gone");
  await tid("lead-save").click();
  await has((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.leads?.some((l) => l.email === "eve.only@example.com"), KEY);
  await p.reload();
  const lead = (await h.db()).leads.find((l) => l.email === "eve.only@example.com");
  h.expect(!!lead && !lead.phone && !lead.address, `С1: kept after a reload (${JSON.stringify(lead)})`);
  await h.go("/leads");
  await tid(`lead-row-${lead.id}`).waitFor({ timeout: 8000 });
  await tid(`lead-row-mail-${lead.id}`).waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId(`lead-row-tel-${lead.id}`).count()) === 0, "С1: no call without a phone");
  await h.shot("lead-list");

  // С2
  await h.go("/client/edit");
  await tid("client-save").waitFor({ timeout: 8000 });
  const first = tid("field-clientName").locator("input").first();
  await first.fill("Mona Mailonly");
  await tid("client-emails").locator("input").first().fill("mona@");
  await tid("client-save").click();
  await tid("field-email-error").waitFor({ timeout: 3000 });
  await tid("client-emails").locator("input").first().fill("mona.only@example.com");
  h.expect((await p.getByTestId("field-reach-hint").count()) === 0, "С2: the words of the group are gone");
  await h.shot("client-form");
  await tid("client-save").click();
  await has((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.customers?.some((c) => c.name === "Mona Mailonly"), KEY);
  await p.reload();
  let db = await h.db();
  const c = db.customers.find((x) => x.name === "Mona Mailonly");
  h.expect(!!c && !c.phone && c.email === "mona.only@example.com" && !db.properties.some((x) => x.customerId === c.id), "С2: an email-only client without a property, after a reload");

  // С4: «＋ Осмотр» lists him; his address is asked, then the visit
  const sheetStreet = () => h.sheet().getByPlaceholder("Улица и дом", { exact: true });
  await h.go("/plan");
  await tid("plan-create").getByRole("button").first().click();
  await tid("plan-create-visit").click();
  h.expect((await h.db()).properties.length >= 8, "С4: more addresses than the list shows");
  await h.sheet().getByText("Mona Mailonly", { exact: true }).first().waitFor({ timeout: 3000 });
  await h.sheet().locator("input").first().fill("mona.only@");
  await h.sheet().getByText("Mona Mailonly", { exact: true }).first().waitFor({ timeout: 3000 });
  await h.sheet().getByText("Mona Mailonly", { exact: true }).first().click();
  await sheetStreet().waitFor({ timeout: 5000 });
  await sheetStreet().fill("54 Plan St");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await h.sheet().getByRole("button", { name: "Записать на оценку", exact: true }).first().waitFor({ timeout: 6000 });
  await has(([k, id]) => JSON.parse(localStorage.getItem(k) || "null")?.db?.properties?.some((x) => x.customerId === id && x.address === "54 Plan St"), [KEY, c.id]);
  h.expect(true, "С4: the address is saved for him, the visit form follows");

  // С5: the property card without an address has «Добавить адрес»
  let st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.properties.push({ id: "p-e2e-5400", customerId: c.id, address: "", city: "", stories: 1 });
  const base = { ...st.db.customers[0], people: undefined, email: undefined, billing: undefined, status: "active" };
  st.db.customers.push({ ...base, id: "c-e2e-5400", number: "CLT-5400", name: "Nora Noaddr", phone: "(626) 555-0154" });
  await h.seed(KEY, st);
  await h.go("/property/p-e2e-5400");
  await tid("prop-add-address").waitFor({ timeout: 6000 });
  h.expect((await tid("prop-add-address").innerText()).includes("Добавить адрес"), "С5: the card's step");
  h.expect((await p.getByTestId("prop-main").locator("visible=true").count()) === 0, "С5: no visit before the address");
  h.expect((await p.getByTestId("prop-edit").locator("visible=true").count()) === 0, "С5: «Изменить» does not repeat it (rule 34)");
  h.expect((await tid("property-screen").innerText()).split("Адрес не указан").length === 2, "С5: «Адрес не указан» once");
  await h.shot("property");
  await tid("prop-add-address").click();
  await sheetStreet().waitFor({ timeout: 5000 });

  // С6: the client made from an estimate with no address comes back to the estimate
  await h.go("/estimate/new");
  await tid("est-client-pick").waitFor({ timeout: 8000 });
  await tid("est-client-new").click();
  await tid("client-form").waitFor({ timeout: 8000 });
  await tid("field-clientName").locator("input").first().fill("Back Toestimate");
  await tid("client-emails").locator("input").first().fill("back@example.com");
  await tid("client-save").click();
  await has(() => [...document.querySelectorAll('[data-testid="est-client-card"]')].some((e) => e.getClientRects().length && /Back Toestimate/.test(e.textContent)));
  h.expect(/\/estimate\/new/.test(p.url()), "С6: back on the estimate, the client is in it");

  // С7: the tech is told to ask the office — no address form
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/new?customerId=c-e2e-5400");
  await tid("ue-tech-no-address").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Gutter cleaning", "250");
  await tid("ue-save").click();
  await tid("ue-tech-no-address").waitFor({ timeout: 3000 });
  h.expect((await sheetStreet().count()) === 0, "С7: the tech gets no address form");
  h.expect((await p.getByText(/составит офис/).locator("visible=true").count()) === 0, "С7: one message, not two");
  h.expect(/Попросите офис добавить адрес и выезд/.test(await tid("ue-tech-no-address").innerText()), "С7: what to do");
  // the press brings the words into sight (under the header, above the bottom bar)
  await has(() => [...document.querySelectorAll('[data-testid="ue-tech-no-address"]')].some((e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.top >= 0 && r.bottom <= window.innerHeight / 2; }));
  // the action stands under the words, not in a column beside them (both measured in one frame: the page scrolls)
  const call = tid("ue-tech-call-office");
  const at = await tid("ue-tech-no-address").evaluate((root) => {
    const leaf = (re) => [...root.querySelectorAll("*")].find((e) => !e.children.length && re.test(e.textContent)).getBoundingClientRect();
    const words = leaf(/Попросите офис/), label = leaf(/Позвонить в офис/);
    return { under: label.top >= words.bottom - 1 };
  });
  h.expect(at.under, "С7: the action is under the words");
  h.expect((await call.count()) === 1, "С7: «Позвонить в офис»");
  await h.shot("tech-estimate");
  // the same with an empty address card he has no visit at
  st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.properties.push({ id: "p-e2e-5400-empty", customerId: "c-e2e-5400", address: "", city: "", stories: 1 });
  await h.seed(KEY, st);
  await h.go("/estimate/new?customerId=c-e2e-5400&propertyId=p-e2e-5400-empty");
  await tid("ue-tech-no-address").waitFor({ timeout: 8000 });
};
