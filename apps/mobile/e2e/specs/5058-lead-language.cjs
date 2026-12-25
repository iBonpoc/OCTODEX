/**
 * e2e 5058 — the language of a request goes on to the client (#5058, rule 7; docs/15-story-map.md §4, lead → client). A lead
 * in Spanish whose phone and name are an existing client's (no language of their own): estimate from the lead → signed →
 * countersigned → the job and the deposit invoice. The lead is linked to that client, and the client keeps «es»: the
 * estimate, its /p/ page and the invoice (by the client alone — it has no lead) are all Spanish. The app is Russian, the
 * company's documents English. And «Контакты» of a lead say the language is «из заявки», not «как у клиента».
 */
const line = require("../estimateLine.cjs");
const { invRemind } = require("../invoiceMenu.cjs");
const { settle } = require("../settle.cjs");

const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const lead = raw.db.leads.find((x) => x.status === "new" && !x.customerId);
  const client = raw.db.customers.find((c) => c.phone && c.status !== "archived" && c.status !== "do_not_service" && !c.mergedIntoId);
  // the request is Spanish; its person has no language of its own — the request's goes
  const main = { id: `${lead.id}-main`, name: client.name, role: "main", phones: [{ number: client.phone, label: "mobile", primary: true }], emails: [] };
  Object.assign(lead, { name: client.name, phone: client.phone, language: "es", people: [main], contacts: undefined });
  for (const x of client.people || []) delete x.language;
  raw.db.company.docLanguage = "en";
  await h.seed(KEY, raw);

  // the request's language is the lead's own — the row says so
  await h.go(`/lead/${lead.id}`);
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await tid("lead-fold-phone-0").click();
  const field = h.sheet().getByTestId("people-0-lang");
  await field.waitFor({ timeout: 8000 });
  const said = await field.innerText();
  h.expect(/Español · из заявки/.test(said), `#5058: «из заявки» under the language (${said.replace(/\n/g, " ")})`);
  await h.shot("from-request");

  // a lead that has a client with no language (a request of a client from the site): the invoice goes by the client — the
  // row must not promise the request's Spanish
  const state = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const linked = state.db.leads.find((x) => x.id === lead.id);
  linked.customerId = client.id;
  await h.seed(KEY, state);
  await h.go(`/lead/${lead.id}`);
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await tid("lead-fold-phone-0").click();
  await field.waitFor({ timeout: 8000 });
  const withClient = await field.innerText();
  h.expect(/English · как у компании/.test(withClient), `#5058: a lead with a client says what the invoice goes with (${withClient.replace(/\n/g, " ")})`);
  delete linked.customerId;
  await h.seed(KEY, state);
  await h.go(`/lead/${lead.id}`);

  await h.go(`/estimate/new?leadId=${lead.id}`);
  await line.addCustom(h, "Replace water heater", "1850");
  await line.saveSend(h);
  await tid("send-copy").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.leadId === id && e.token), [KEY, lead.id], { timeout: 8000 });
  let db = await h.db();
  const est = db.estimates.find((e) => e.leadId === lead.id);
  h.expect(db.leads.find((l) => l.id === lead.id).customerId === client.id, "the lead goes to the existing client");
  const person = db.customers.find((c) => c.id === client.id).people?.[0];
  h.expect(person?.language === "es", `#5058: the client's main person keeps the request's language (${person?.language})`);

  // the client's page: Spanish
  await h.go(`/p/${est.token}`);
  await h.expectText(/Descargar PDF/, "the estimate's page is in Spanish");

  // the invoice has no lead — its language is the client's
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  await p.getByPlaceholder("Su nombre").last().fill(client.name);
  const sig = p.getByLabel(/firma aquí/i).last();
  await sig.scrollIntoViewIfNeeded();
  await settle(p);
  const sb = await sig.boundingBox();
  await p.mouse.move(sb.x + 30, sb.y + 90);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(sb.x + 30 + i * 12, sb.y + 90 - Math.sin(i / 2) * 40);
  await p.mouse.up();
  await p.getByRole("button", { name: "Aprobar y firmar" }).last().click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === id).status === "awaiting_countersign", [KEY, est.id], { timeout: 8000 });
  await h.go(`/estimate/${est.id}`);
  const pad = await require("../estimateMenu.cjs").countersignPad(p);
  await pad.scrollIntoViewIfNeeded();
  await settle(p);
  const bb = await pad.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 90);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 12, bb.y + 90 - Math.sin(i / 2) * 40);
  await p.mouse.up();
  await p.getByRole("button", { name: "Подписать договор" }).last().click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.jobs.some((j) => j.estimateId === id), [KEY, est.id], { timeout: 8000 });
  db = await h.db();
  const job = db.jobs.find((j) => j.estimateId === est.id);
  const inv = db.invoices.find((i) => i.jobId === job.id);
  await h.go(`/invoice/${inv.id}`);
  await p.locator('[data-testid="invoice-contact"], [data-testid="invoice-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  await invRemind(p);
  const msg = h.sheet().getByTestId("remind-text");
  await msg.getByText(/factura/).first().waitFor({ timeout: 8000 });
  await h.shot("invoice-reminder");
};
