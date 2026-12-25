/**
 * e2e 5339 (#5331, ревью К1) — смета, когда у клиента нет адреса, а у клиента есть другой дом или у лида адрес есть. Every view, by testID.
 * С4 ДАНО лид с адресом, другой клиент без объекта; КОГДА в смете лида выбрали этого клиента и «Сохранить» ТОГДА форму адреса не спрашивают,
 *    у клиента ровно один объект — с адресом лида, лид и смета у него.
 * С5 ДАНО смета у объекта без адреса, у клиента есть другой дом и адрес для счетов; ТОГДА карточка сметы говорит «Адрес не указан», чужого дома и «Маршрута» нет.
 */
const { sheetGone } = require("../sheet.cjs");
const line = require("../estimateLine.cjs");
const KEY = "octo.db.v5";
const LEAD = "l-e2e-5331b";
const BARE = "c-e2e-5331b";
const TWO = "c-e2e-5331c";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  let st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = { ...st.db.customers[0], people: undefined, email: undefined, billing: undefined, status: "active" };
  st.db.customers.push({ ...base, id: BARE, number: "CLT-5331", name: "Bess Noplace", phone: "(626) 555-0153" });
  st.db.leads.push({ id: LEAD, name: "Zoe Quill", phone: "", email: "zoe.quill@example.com", address: "53 Lead St", city: "Pasadena", state: "CA", zip: "91101", sourceId: st.db.leads[0].sourceId, message: "", status: "replied", receivedAt: st.db.leads[0].receivedAt });
  await h.seed(KEY, st);

  // С4
  await h.go(`/estimate/new?leadId=${LEAD}`);
  await tid("est-client-card").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Gutter cleaning", "250");
  await line.editorMenu(h, "est-change-client");
  await tid("est-client-pick").waitFor({ timeout: 5000 });
  await h.sheet().locator("input").first().fill("Bess Noplace");
  await h.sheet().getByText(/Адрес не указан/).first().click();
  await sheetGone(p);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-client-card"]')].some((e) => /Bess Noplace/.test(e.textContent)), null, { timeout: 5000 });
  h.expect(/53 Lead St/.test(await tid("est-client-card").innerText()), `С4: the lead's address is the estimate's (${await tid("est-client-card").innerText()})`);
  await tid("ue-save").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.some((e) => e.customerId === id), [KEY, BARE], { timeout: 6000 });
  const db = await h.db();
  const his = db.properties.filter((x) => x.customerId === BARE);
  const lead = db.leads.find((l) => l.id === LEAD);
  const est = db.estimates.find((e) => e.customerId === BARE);
  h.expect(his.length === 1 && his[0].address === "53 Lead St" && est.propertyId === his[0].id && lead.customerId === BARE && lead.propertyId === his[0].id, `С4: one property, the lead's (${JSON.stringify([his.map((x) => x.address), lead.customerId])})`);

  // С5
  st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.customers.push({ ...base, id: TWO, number: "CLT-5332", name: "Tia Twohouse", phone: "(626) 555-0154", billing: { line1: "9 Billing Rd", city: "Encino", state: "CA", zip: "91316" } });
  st.db.properties.push({ id: "p-e2e-5331-home", customerId: TWO, address: "1 Home St", city: "Encino, CA 91316", stories: 1 }, { id: "p-e2e-5331-none", customerId: TWO, address: "", city: "", stories: 1 });
  st.db.estimates = st.db.estimates.map((e) => (e.id === est.id ? { ...e, leadId: undefined, customerId: TWO, propertyId: "p-e2e-5331-none" } : e));
  await h.seed(KEY, st);
  await h.go(`/estimate/${est.id}`);
  await p.waitForFunction(() => [...document.querySelectorAll("body *")].some((e) => e.children.length === 0 && /Tia Twohouse/.test(e.textContent) && e.getClientRects().length > 0), null, { timeout: 8000 });
  const text = await p.evaluate(() => document.body.innerText);
  h.expect(/Адрес не указан/.test(text), "С5: it says there is no address");
  h.expect(!/Billing Rd|1 Home St/.test(text), "С5: never another house");
  await h.shot("estimate");
};
