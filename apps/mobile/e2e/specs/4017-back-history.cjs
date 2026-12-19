/**
 * e2e 4017 — «‹» goes where you came from (DS §12.13 п.1, #4015 PR 3; founder's «да» #4017), every view:
 * - the invoice list → an invoice → its client: «‹ Счёт» (a document by its kind, never its number) back to the invoice, then
 *   «‹ Деньги» (the list screen's title) back to the list — by history, not by the hierarchy (the client's parent is «Клиенты»);
 * - Esc goes the same way (the web);
 * - a link straight into an invoice (no history: a reload, a notification) — «‹» to its parent in the hierarchy (its work or estimate,
 *   «‹ Работа»), never an empty «Назад».
 * Finds things by testID and the button's name; waits on the address it checks.
 */
const { escOnPage } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const back = (to) => p.getByRole("button", { name: `Назад: ${to}`, exact: true }).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname;
  // where the list opens the row in a side panel (1280), «Открыть» takes it to its own page; elsewhere the row is the page already
  const openFull = async () => {
    const panel = p.getByTestId("list-panel-open").locator("visible=true").first();
    const opened = await p
      .waitForFunction(() => /^\/invoice\/[^/]+$/.test(location.pathname) || !!document.querySelector('[data-testid="list-panel-open"]'), null, { timeout: 8000 })
      .then(() => true, () => false);
    h.expect(opened, "the row opened");
    if (!/^\/invoice\/[^/]+$/.test(path()) && (await panel.count())) await panel.getByRole("button").first().click();
  };
  // the client: the contact row's tap (820/1280); on a phone (#4692) the card has its own bottom bar and no row — the «⌄» panel's «Связано» row
  const openClient = async () => {
    if ((await p.getByTestId("invoice-contact").locator("visible=true").count()) > 0) return p.getByTestId("invoice-contact").locator("visible=true").first().click({ position: { x: 40, y: 20 } });
    await require("../objectScreen.cjs").objOpenHead(p, "invoice-head");
    return p.getByTestId("related-customer").locator("visible=true").first().click();
  };
  const at = (re, what) => p.waitForURL((u) => re.test(u.pathname), { timeout: 8000 }).then(() => true, () => false).then((ok) => h.expect(ok, `${what}: ${path()}`));

  // the list → an invoice (a phone pushes the card; from 820 the side panel opens it in full)
  await h.go("/invoice");
  const row = p.locator('[data-testid^="invoice-row-"]').locator("visible=true").first();
  await row.waitFor({ timeout: 8000 });
  const id = (await row.getAttribute("data-testid")).replace("invoice-row-", "");
  await row.click();
  await openFull();
  await at(new RegExp(`^/invoice/${id}$`), "the invoice opened");
  h.expect((await back("Деньги").count()) === 1, "on the invoice «‹ Деньги» (the list's screen title) — where it came from");
  // → its client
  // #4054: the invoice names its client in the contact row (`invoice-contact`): a tap on the row (not its circles) opens the client
  await openClient();
  await at(/^\/client\//, "the client opened");
  const client = path();
  await back("Счёт").waitFor({ timeout: 5000 });
  // the phone's one «‹» does not name the hierarchy's parent; from 820 the address trail still shows it (the trail is the hierarchy)
  if (!wide) h.expect((await back("Клиенты").count()) === 0, "not «‹ Клиенты» (the hierarchy): it came from the invoice");
  // back by history: the invoice, then the list
  await back("Счёт").click();
  await at(new RegExp(`^/invoice/${id}$`), "«‹ Счёт» went back to the invoice");
  await back("Деньги").click();
  await at(/^\/invoice\/?$/, "«‹ Деньги» (the list's screen) went back to the list");

  // Esc — the same way: the list → the invoice → the client → Esc → the invoice
  await p.locator(`[data-testid="invoice-row-${id}"]`).locator("visible=true").first().click();
  await openFull();
  await at(new RegExp(`^/invoice/${id}$`), "the invoice again");
  // #4054: the invoice names its client in the contact row (`invoice-contact`): a tap on the row (not its circles) opens the client
  await openClient();
  await at(/^\/client\//, "the client again");
  await back("Счёт").waitFor({ timeout: 5000 });
  await escOnPage(p);
  await at(new RegExp(`^/invoice/${id}$`), "Esc went back to the invoice");

  // a link straight into the invoice: no history — its parent in the hierarchy (the work / the estimate), by name, never an empty «Назад»
  await h.go(`/invoice/${id}`);
  const head = p.getByRole("button", { name: /^Назад: / }).locator("visible=true").first();
  await head.waitFor({ timeout: 8000 });
  const name = (await head.getAttribute("aria-label")) || "";
  h.expect(name !== "Назад: Назад" && name !== "Назад: Деньги" && name.length > "Назад: ".length, `a link in: «‹» names the parent: ${name}`);
  await head.click();
  await at(/^\/(job|estimate)\//, "a link in: «‹» goes to the invoice's parent (the hierarchy)");
};
