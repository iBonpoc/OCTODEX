/**
 * e2e 5062 — one client, one language (#5062, rule 7; docs/15-story-map.md §4, lead → estimate → invoice). A Spanish request of a
 * client who is there already comes WITH its client (as the server makes it), the client has no language of their own; the app
 * is Russian, the company's documents English. The estimate goes in Spanish → the client keeps Spanish: the page, the
 * signature, the deposit invoice's reminder. Then the office puts «как у
 * компании» back by hand: a new estimate from the same Spanish lead is English — the estimate and the invoice have one source.
 */
const line = require("../estimateLine.cjs");
const { invRemind } = require("../invoiceMenu.cjs");
const { settle } = require("../settle.cjs");

const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const mainOf = async () => (await h.db()).customers.find((c) => c.id === client.id).people?.[0];

  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const lead = raw.db.leads.find((x) => x.status === "new" && !x.customerId);
  const client = raw.db.customers.find((c) => c.phone && c.status !== "archived" && c.status !== "do_not_service" && !c.mergedIntoId
    && raw.db.properties.some((x) => x.customerId === c.id));
  const place = raw.db.properties.find((x) => x.customerId === client.id);
  Object.assign(lead, { name: client.name, phone: client.phone, language: "es", people: undefined, contacts: undefined, customerId: client.id, propertyId: place.id });
  client.people = [{ id: "5062aaaa-0000-4000-8000-000000000001", name: client.name, role: "main", phones: [{ number: client.phone, label: "mobile", primary: true }], emails: [] }];
  raw.db.company.docLanguage = "en";
  await h.seed(KEY, raw);

  // the estimate of the request goes: the client has its language from now on
  await h.go(`/estimate/new?leadId=${lead.id}`);
  await line.addCustom(h, "Replace water heater", "1850");
  await line.saveSend(h);
  await tid("send-copy").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.leadId === id && e.token), [KEY, lead.id], { timeout: 8000 });
  let db = await h.db();
  const est = db.estimates.find((e) => e.leadId === lead.id);
  const got = await mainOf();
  h.expect(got?.language === "es" && got.languageSource === "request", `#5062: the client has the request's language (${JSON.stringify(got)})`);

  // the client's page: Spanish
  await h.go(`/p/${est.token}`);
  await h.expectText(/Descargar PDF/, "the estimate's page is in Spanish");

  // the invoice has no lead — its language is the client's
  await p.getByPlaceholder("Su nombre").last().fill(client.name);
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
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
  await h.sheet().getByTestId("remind-text").getByText(/factura/).first().waitFor({ timeout: 8000 });
  await h.shot("invoice-es");

  // the same invoice had it gone BEFORE the request's language came: its message (and PDF) stays English, a reminder is Spanish
  const s1 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mark = s1.db.customers.find((c) => c.id === client.id).people[0].languageSourceAt;
  s1.db.invoices.find((i) => i.id === inv.id).sentAt = new Date(Date.parse(mark) - 86_400_000).toISOString();
  await h.seed(KEY, s1);
  await h.go(`/invoice/${inv.id}`);
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  await tid("invoice-screen-more").getByRole("button").first().click();
  await tid("invoice-act-sms").click(); // «⋯» → «Отправить по SMS»
  await p.waitForFunction(() => window.__opened.length === 1, null, { timeout: 8000 });
  const sms = decodeURIComponent((await p.evaluate(() => window.__opened))[0]);
  h.expect(/^sms:/.test(sms) && /invoice/i.test(sms) && !/factura/i.test(sms), `#5062: an invoice that went before keeps its language: ${sms.slice(0, 160)}`);
  await invRemind(p);
  await h.sheet().getByTestId("remind-text").getByText(/factura/).first().waitFor({ timeout: 8000 });

  // «как у компании» by hand, then another estimate of the same Spanish lead: English, as the client's invoice
  await h.go(`/lead/${lead.id}`);
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await tid("lead-fold-phone-0").click();
  await h.sheet().getByTestId("people-0-lang").getByText(/Español/).first().waitFor({ timeout: 8000 });
  await h.sheet().getByTestId("people-0-lang-button").click();
  await p.getByTestId("people-0-lang-auto").click();
  await h.sheet().getByTestId("people-save").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === id).people[0].languageSource === "company", [KEY, client.id], { timeout: 8000 });
  const s2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const l2 = { ...s2.db.leads.find((x) => x.id === lead.id), id: "lead-5062-2", number: "LEA-5062", status: "new", wonVia: undefined };
  s2.db.leads.unshift(l2);
  await h.seed(KEY, s2);
  await h.go(`/estimate/new?leadId=${l2.id}`);
  await line.addCustom(h, "Flush water heater", "150");
  await line.saveSend(h);
  await tid("send-copy").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.leadId === id && e.token), [KEY, l2.id], { timeout: 8000 });
  db = await h.db();
  h.expect((await mainOf()).language === undefined, "#5062: «как у компании» put back by hand stays");
  await h.go(`/p/${db.estimates.find((e) => e.leadId === l2.id).token}`);
  await h.expectText(/Download PDF/, "#5062: the estimate from the Spanish lead is in the company's language, as the invoice");
  await h.shot("estimate-company");
};
