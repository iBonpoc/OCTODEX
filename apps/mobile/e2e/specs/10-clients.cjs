const { listSearch, listSearchClear } = require("../listSearch.cjs");
const { listCreate, listChip } = require("../listScreen.cjs");
/** Clients: new client by hand → active with a property → found by search; filters count; each client a card. */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/clients");
  const before = await h.db();
  const active = before.customers.filter((c) => c.status !== "prospect").length;
  // DS (#2350): the chip «Все 7» — the word and its number
  await listChip(p, "clients", new RegExp(`^Все ${active}$`)).waitFor({ timeout: 5000 });

  // #3348 (DS §11 п.3): «Создать клиента» is always on — an empty form only says what is missing (e2e 278 presses it).
  await listCreate(p, "clients", "clients-create-new"); // DS: «＋» of the list's header → «Новый клиент»
  const create = p.getByTestId("client-save").locator("visible=true").last();
  h.expect(!(await create.isDisabled()), "create is on with an empty form");
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Tom Becker");
  await p.getByPlaceholder("(555) 555-0100").last().fill("(626) 555-0199");
  await p.getByPlaceholder("Улица, дом, офис").last().fill("77 Lake Ave");
  await p.getByPlaceholder("Pasadena, CA 91103").last().fill("Pasadena, CA 91101");
  await h.page.getByRole("button", { name: /Referral|Источник.*Выберите/ }).last().click(); await h.page.waitForTimeout(300);
  await h.sheet().getByText("Google", { exact: true }).click(); await h.page.waitForTimeout(300);
  await create.click();
  await p.waitForTimeout(500);
  await h.expectText(/Tom Becker/, "client page opened");
  await h.shot("created");

  const db = await h.db();
  const c = db.customers.find((x) => x.name === "Tom Becker");
  h.expect(c && c.status === "active" && c.sourceId === "src-google" && c.phone === "(626) 555-0199", "client saved as active with source");
  const prop = db.properties.find((x) => x.customerId === c.id);
  h.expect(prop && prop.address === "77 Lake Ave" && prop.city === "Pasadena, CA 91101", "property saved");

  // List: count +1, search by phone digits and by address.
  await h.go("/clients");
  await listChip(p, "clients", new RegExp(`^Все ${active + 1}$`)).waitFor({ timeout: 5000 }); // the count grew
  await listSearch(p, "5550199");
  await p.waitForTimeout(300);
  h.expect((await p.getByTestId(`client-row-${c.id}`).locator("visible=true").count()) === 1, "found by phone");
  await listSearch(p, "lake ave");
  await p.waitForTimeout(300);
  h.expect((await p.getByTestId(`client-row-${c.id}`).locator("visible=true").count()) === 1, "found by address");
  await listSearchClear(p);

  // Filters: «Должны» lists only clients with a balance; Tom (no invoices) is not there.
  await listChip(p, "clients", /^Должны \d+$/).click();
  await p.waitForTimeout(300);
  h.expect((await p.getByTestId(`client-row-${c.id}`).locator("visible=true").count()) === 0, "new client does not owe");
  await h.shot("owes");
};
