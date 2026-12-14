/**
 * e2e 4368 — #4368 (founder 13.12: «При создании лида или клиента поле «Источник» не должно быть предзаполнено — должно быть пустое
 * значение, так как я не сразу знаю, откуда он пришёл»). Every view.
 * С1 a new lead: «Источник» is empty, the lead is saved without one; its card says «Источник не указан» with «Указать» (rule 33),
 *    which opens the sources — the picked one is the lead's.
 * С2 a new client: «Источник» is empty, the client is saved without one; its card says «Источник не указан» → «Указать» opens the
 *    client's form.
 * By testID; waits on what it checks.
 */
const { objOpenHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => vis(id).locator("input, textarea").first();
  const fromDb = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });

  // ---- С1: a lead
  await h.go("/lead/new");
  await vis("new-lead-source").waitFor({ timeout: 5000 });
  h.expect(/Выберите источник/.test(await vis("new-lead-source").innerText()), "the lead's source is empty by default");
  await input("field-phone").fill("(555) 203-4368");
  await input("field-name").fill("Lena Park");
  await vis("lead-save").click();
  await fromDb(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.some((x) => x.name === "Lena Park"));
  const lead = ((await h.db()).leads ?? []).find((l) => l.name === "Lena Park");
  h.expect(!lead.sourceId, `saved without a source (${JSON.stringify(lead.sourceId)})`);
  await p.waitForURL(/\/lead\/(?!new)/, { timeout: 8000 });
  await objOpenHead(p, "lead-header");
  await vis("lead-source-row").waitFor({ timeout: 5000 });
  h.expect(/Источник не указан/.test(await vis("lead-source-row").innerText()), "the card says «Источник не указан»");
  await h.shot("lead-no-source");
  await vis("lead-source-set").click();
  const pick = (await h.db()).sources.find((s) => s.active);
  await h.sheet().getByText(pick.name, { exact: true }).first().click();
  await fromDb(([id, s]) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === id)?.sourceId === s, [lead.id, pick.id]);
  h.expect((await p.getByTestId("lead-source-set").locator("visible=true").count()) === 0, "a source given: no «Указать»");

  // ---- С2: a client
  await h.go("/client/edit");
  await vis("client-source").waitFor({ timeout: 5000 });
  h.expect(/Выберите источник/.test(await vis("client-source").innerText()), "the client's source is empty by default");
  const before = new Set(((await h.db()).customers ?? []).map((c) => c.id));
  await input("field-clientName").fill("Ivan Cole");
  await p.getByTestId("client-phones-row-0-value").locator("visible=true").first().locator("input").fill("(555) 204-4368");
  await input("field-address").fill("5 Pine St");
  await vis("client-save").click();
  await fromDb((ids) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.customers.some((c) => !ids.includes(c.id)), [...before]);
  const client = ((await h.db()).customers ?? []).find((c) => !before.has(c.id));
  h.expect(!!client && !client.sourceId, `the client is saved without a source (${JSON.stringify(client?.sourceId)})`);
  await p.waitForURL(/\/client\/(?!edit)/, { timeout: 8000 });
  // the facts are in the header's «⌄» panel (#4259)
  // a shut panel is clipped to 0 but still «visible» to the locator: open it by its «⌄», then wait for it to say «hide»
  await vis("client-header-toggle").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="client-header-toggle"]')].some((e) => e.offsetParent !== null && /Скрыть/.test(e.getAttribute("aria-label") ?? "")), null, { timeout: 5000 });
  await vis("client-source-none").waitFor({ timeout: 8000 });
  h.expect(/Источник не указан/.test(await vis("client-source-none").innerText()), "the client's card says «Источник не указан»");
  await h.shot("client-no-source");
  await vis("client-source-set").click();
  await p.waitForURL(/\/client\/edit\?id=/, { timeout: 8000 });
  await vis("client-source").waitFor({ timeout: 5000 });
};
