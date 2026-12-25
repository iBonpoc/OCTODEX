/**
 * e2e 5331 — no address known (founder 24.12: «А если я не знаю адреса и телефона»). Every view, by testID.
 * С1 ДАНО лид с одним email, без адреса; КОГДА «Сделать клиентом» ТОГДА клиент есть, объекта у него нет, карточка клиента открывается без «—».
 * С2 ДАНО у клиента объект без адреса (смета лида, запись сервера «—»); ТОГДА карточка объекта и «Адреса» говорят «Адрес не указан», маршрута в никуда нет;
 *    КОГДА в «Изменить» вписали улицу ТОГДА адрес у того же объекта, второго объекта нет.
 * С3 ДАНО клиент без адреса; КОГДА его выбрали в новой смете и нажали «Сохранить» ТОГДА открывается форма адреса; сохранили — смета у этого адреса.
 */
const { sheetGone } = require("../sheet.cjs");
const line = require("../estimateLine.cjs");
const KEY = "octo.db.v5";
const LEAD = "l-e2e-5331";
const BARE = "p-e2e-5331";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, KEY, { timeout: 8000 });
  let st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.leads.push({ id: LEAD, name: "Zoe Quill", phone: "", email: "zoe.quill@example.com", city: "", sourceId: st.db.leads[0].sourceId, message: "", status: "replied", receivedAt: st.db.leads[0].receivedAt });
  await h.seed(KEY, st);

  // С1
  const places = st.db.properties.length;
  await h.go(`/lead/${LEAD}`);
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-client").click();
  await tid("lead-make-client").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) || "null")?.db?.leads?.find((x) => x.id === id)?.status === "won", [KEY, LEAD], { timeout: 6000 });
  await sheetGone(p);
  let db = await h.db();
  const lead = db.leads.find((l) => l.id === LEAD);
  h.expect(!!lead.customerId && !lead.propertyId && db.properties.length === places, `С1: a client, no property (${JSON.stringify([lead.customerId, lead.propertyId, db.properties.length - places])})`);
  await h.go(`/client/${lead.customerId}`);
  await tid("client-header-toggle").waitFor({ timeout: 8000 });
  await h.expectText(/Zoe Quill/, "С1: the client's card opens");
  await h.shot("client");

  // С3: an estimate of a client without an address — «Сохранить» asks for it, never «выберите клиента»
  await h.go("/estimate/new");
  await tid("est-client-pick").waitFor({ timeout: 8000 });
  await h.sheet().locator("input").first().fill("Zoe Quill");
  await h.sheet().getByText(/Адрес не указан/).first().click();
  await sheetGone(p);
  h.expect(/Zoe Quill/.test(await tid("est-client-card").innerText()) && /Адрес не указан/.test(await tid("est-client-card").innerText()), "С3: the client is picked, no address yet");
  await line.addCustom(h, "Gutter cleaning", "250");
  await tid("ue-save").click();
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("33 First St");
  await h.shot("ask");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await sheetGone(p);
  await tid("ue-save").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.some((e) => e.customerId === id), [KEY, lead.customerId], { timeout: 6000 });
  db = await h.db();
  const made = db.properties.filter((x) => x.customerId === lead.customerId);
  h.expect(made.length === 1 && made[0].address === "33 First St" && db.estimates.find((e) => e.customerId === lead.customerId).propertyId === made[0].id, `С3: the estimate is at the new address (${JSON.stringify(made)})`);

  // С2
  st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.estimates = st.db.estimates.filter((e) => e.customerId !== lead.customerId);
  st.db.properties = st.db.properties.filter((x) => x.customerId !== lead.customerId);
  st.db.properties.push({ id: BARE, customerId: lead.customerId, address: "", city: "", place: { city: "", state: "CA" }, stories: 1 });
  await h.seed(KEY, st);
  await h.go(`/client/${lead.customerId}`);
  await tid("client-header-toggle").click();
  const row = tid(`client-address-${BARE}`);
  await row.waitFor({ timeout: 5000 });
  h.expect(/Адрес не указан/.test(await row.innerText()), `С2: «Адреса» say it (${await row.innerText()})`);
  h.expect((await p.getByTestId(`client-address-route-${BARE}`).count()) === 0, "С2: no route to nowhere");
  await h.go(`/property/${BARE}`);
  await tid("prop-add-address").waitFor({ timeout: 8000 });
  await h.expectText(/Адрес не указан/, "С2: the property's card says it");
  await h.shot("property");
  await tid("prop-add-address").click();
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("5331 Pine St");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) || "null")?.db?.properties?.find((x) => x.id === id)?.address === "5331 Pine St", [KEY, BARE], { timeout: 6000 });
  db = await h.db();
  h.expect(db.properties.filter((x) => x.customerId === lead.customerId).length === 1, "С2: the same property, not a second one");
  await h.expectText(/5331 Pine St/, "С2: the address on the card");
};
