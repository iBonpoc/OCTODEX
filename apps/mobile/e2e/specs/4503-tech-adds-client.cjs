/**
 * e2e 4503 — мастер добавляет клиента и адрес; в «Истории» видно, кто (#4503 г; основатель 16.12, #4440). Every view.
 * С1 ДАНО роль «мастер»; КОГДА «Клиенты» → «＋» → «Новый клиент» ТОГДА форма: один телефон и один email (без ярлыков и «＋»),
 *    без «Компании»; в «Источнике» нет «＋ Новый источник»; «Язык документов» есть — язык компании, пока не выбран (#5046).
 * С2 КОГДА имя, телефон, улица и язык Español и «Создать» ТОГДА открыт клиент, в базе автор — я, язык — es; клиент в списке «Клиенты» мастера.
 * С3 КОГДА «Журнал» клиента ТОГДА строка «Клиент добавлен · Alex Petrov».
 * С4 КОГДА «＋» → «Адрес», улица и «Сохранить» ТОГДА адрес у клиента, в «Журнале» — «Адрес добавлен · <улица> · Alex Petrov»;
 *    в «Истории» адреса — «Адрес добавлен · Alex Petrov».
 * С5 мастер не правит клиента: /client/edit?id=… — пустой экран (сервер: customers_update — офис).
 * By testID (rule 19); waits on what it checks.
 */
const { listCreate } = require("../listScreen.cjs");
const { objCreate } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  // the role is switched on /today (the canvas writes its state when left; .claude/rules/e2e.md)
  await h.go("/today");
  await h.seed("octo.role.v1", "tech");
  await h.go("/clients");

  // С1: the tech's form — what add_customer takes, nothing more (#4515, #4516)
  await listCreate(p, "clients", "clients-create-new");
  await tid("client-phone-one").waitFor({ timeout: 6000 });
  h.expect((await count("client-phones")) === 0 && (await count("client-email-one")) === 1, "tech: one phone and one email field");
  h.expect((await p.getByPlaceholder("Компания или ООО", { exact: false }).locator("visible=true").count()) === 0 && (await p.getByText("Компания", { exact: true }).locator("visible=true").count()) === 0, "tech: no company field");
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Nora Fieldadd");
  await tid("client-phone-one").locator("input").fill("(626) 555-4503");
  await p.getByPlaceholder("Улица, дом, офис").last().fill("45 Tech Way");
  await p.getByRole("button", { name: /Источник.*Выберите/ }).last().click();
  await h.sheet().getByText("Google", { exact: true }).waitFor({ timeout: 4000 });
  h.expect((await h.sheet().getByRole("button", { name: /Новый источник/ }).count()) === 0, "tech: no «＋ Новый источник»");
  await h.sheet().getByText("Google", { exact: true }).click();
  await tid("client-source").filter({ hasText: "Google" }).waitFor({ timeout: 4000 });
  // #5046: the language of the client's documents — the company's is shown, the picked one goes with the client
  h.expect(/English/.test(await tid("client-lang").innerText()), "tech: the company's language is shown by default");
  await p.getByTestId("client-lang-button").click();
  await p.getByTestId("client-lang-es").click();
  await p.getByRole("menu").waitFor({ state: "detached" });
  await tid("client-lang").filter({ hasText: "Español" }).waitFor({ timeout: 4000 });
  await h.shot("tech-new-client");

  // С2: made — the author is me, it is in his list
  await tid("client-save").click();
  await p.waitForURL((u) => /\/client\/[^/?]+/.test(u.pathname) && !u.pathname.endsWith("/edit"), { timeout: 8000 });
  // the store writes after a short delay — wait for the record, not a time (CHECKS §9 №3)
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.customers || []).some((x) => x.name === "Nora Fieldadd"), null, { timeout: 6000 });
  const db = await h.db();
  const c = db.customers.find((x) => x.name === "Nora Fieldadd");
  h.expect(!!c && c.createdBy === db.me && !!c.createdAt && c.sourceId === "src-google" && c.phone === "(626) 555-4503", `client saved with its author: ${JSON.stringify(c && { by: c.createdBy, me: db.me, at: c.createdAt, src: c.sourceId, ph: c.phone })}`);
  h.expect(c?.people?.[0]?.language === "es" && c.people[0].phones[0]?.number === "(626) 555-4503", `the person has the picked language and the phone: ${JSON.stringify(c?.people)}`);
  await h.go("/clients");
  await tid(`client-row-${c.id}`).waitFor({ timeout: 6000 });

  // С3: «Клиент добавлен · Alex Petrov» in the client's log
  await h.go(`/client/${c.id}?tab=log`);
  await tid("client-feed").filter({ hasText: "Клиент добавлен" }).waitFor({ timeout: 6000 });
  await h.expectText(/Клиент добавлен[\s\S]*Alex Petrov/, "history: who added the client");

  // С4: «＋» → «Адрес»
  await h.go(`/client/${c.id}`);
  await objCreate(p, "client-screen", "client-create-property");
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("46 Tech Way");
  await p.getByRole("button", { name: "Сохранить" }).locator("visible=true").last().click();
  await p.getByTestId("toast").locator("visible=true").filter({ hasText: "Объект сохранён" }).first().waitFor({ timeout: 5000 });
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.properties || []).some((x) => x.address === "46 Tech Way"), null, { timeout: 6000 });
  const db2 = await h.db();
  const second = db2.properties.find((x) => x.customerId === c.id && x.address === "46 Tech Way");
  h.expect(!!second && second.createdBy === db2.me, "the address saved with its author");
  await h.go(`/client/${c.id}?tab=log`);
  await tid("client-feed").filter({ hasText: "Адрес добавлен" }).waitFor({ timeout: 6000 });
  await h.expectText(/46 Tech Way[\s\S]*Alex Petrov/, "history: who added the address");
  await h.go(`/property/${second.id}?s=history`);
  await tid("prop-h-added").waitFor({ timeout: 6000 });
  h.expect(/Alex Petrov/.test(await tid("prop-h-added").innerText()), "the address's history: who added it");

  // С5: editing stays the office's
  await h.go(`/client/edit?id=${c.id}`);
  await h.expectText(/Ничего не найдено/, "tech: the edit form is an empty screen");
  h.expect((await p.getByPlaceholder("Фамилия", { exact: true }).locator("visible=true").count()) === 0, "tech: no edit form");
};
