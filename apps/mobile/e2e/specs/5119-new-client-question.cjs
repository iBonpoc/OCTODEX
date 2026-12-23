/**
 * e2e 5119 — «＋ Клиент» asks before a second client is made (spec 04 §15). Every view, by testID.
 * С8  ДАНО телефон клиента и другое имя; КОГДА «Создать клиента» и вопрос закрыт; ТОГДА форма на месте, ничего не записано, «назад» спрашивает.
 * С9  КОГДА «Тот же клиент» с новым адресом; ТОГДА открыта его карточка, адрес добавлен, второго клиента нет, «Вернуть» снимает адрес.
 * С10 КОГДА «Новый клиент»; ТОГДА клиент создан, как набрано.
 * С11 ДАНО клиент в архиве / «не обслуживаем»; КОГДА «Тот же клиент»; ТОГДА первый снова активный, у второго только открыта карточка.
 * С12 ДАНО форма из сметы; КОГДА «Тот же клиент»; ТОГДА смета у него; «не обслуживаем» — форма на месте, ничего не записано.
 * С13 ДАНО мастер и телефон чужого ему клиента; КОГДА «Создать клиента»; ТОГДА вопроса нет.
 */
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const field = (ph) => tid("client-form").getByPlaceholder(ph, { exact: true });
  await h.go("/today");
  const db0 = await h.db();
  const n10 = (x) => String(x ?? "").replace(/\D/g, "").slice(-10);
  // a client no one shares the phone with, with an address; a tech who has no visit to him
  const client = db0.customers.find((c) => n10(c.phone).length === 10 && !c.mergedIntoId && (c.status ?? "active") === "active" && db0.customers.filter((x) => n10(x.phone) === n10(c.phone)).length === 1 && db0.properties.some((x) => x.customerId === c.id));
  h.expect(!!client, "the demo has a client with his own phone and an address");
  const places = (db) => db.properties.filter((x) => x.customerId === client.id).length;
  const fresh = async (status) => {
    await p.evaluate((k) => localStorage.removeItem(k), KEY);
    await h.go("/today");
    if (status) {
      const box = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
      box.db.customers = box.db.customers.map((c) => (c.id === client.id ? { ...c, status, statusReason: status === "do_not_service" ? "Two invoices unpaid." : undefined } : c));
      await h.seed(KEY, box);
    }
  };
  const fill = async (o = {}) => {
    await tid("client-form").waitFor({ timeout: 8000 });
    await field("Имя").fill(o.name ?? "Zed");
    await field("(555) 555-0100").fill(client.phone);
    if (o.email) await field("client@example.com").fill(o.email);
    await field("Улица, дом, офис").fill(o.street ?? "77 Nowhere Rd");
    await field("Pasadena, CA 91103").fill("Reno, NV 89501");
  };
  const create = () => tid("client-save").click();
  const dbWhen = (fn, what) => p.waitForFunction(fn.src, fn.arg, { timeout: 8000 }).catch(() => h.expect(false, what));
  const onClient = () => p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });

  // С8
  await fresh();
  await h.go("/client/edit");
  await fill({ email: "zed@example.com" });
  await create();
  await tid("lead-match").waitFor({ timeout: 8000 });
  const text = await tid("lead-match").innerText();
  for (const want of ["Такой телефон уже есть у клиента ниже", client.name, "Адрес добавим: 77 Nowhere Rd, Reno, NV 89501", "Не перенесём: zed@example.com", "Тот же клиент", "Новый клиент"]) h.expect(text.includes(want), `С8: «${want}» (${text})`);
  h.expect(!/лид/i.test(text.split(client.name)[0]), "С8: the question does not speak of a lead");
  await h.shot("question");
  await tid("sheet-close").click();
  await sheetGone(p);
  h.expect((await field("Имя").inputValue()) === "Zed", "С8: the form is as it was");
  let db = await h.db();
  h.expect(db.customers.length === db0.customers.length && places(db) === places(db0), "С8: nothing written");
  await p.goBack();
  await tid("unsaved-discard").waitFor({ timeout: 8000 });
  await pressEscUntilClosed(p, tid("unsaved-discard"));

  // С9: his card is looked at and the question comes back; then «Тот же клиент»
  await create();
  await tid(`lead-match-${client.id}`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}`).click();
  await onClient();
  await p.goBack();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}-pick`).click();
  await onClient();
  await dbWhen({ src: ([k, id, n]) => JSON.parse(localStorage.getItem(k)).db.properties.filter((x) => x.customerId === id).length === n, arg: [KEY, client.id, places(db0) + 1] }, "С9: the typed address is his");
  db = await h.db();
  h.expect(db.customers.length === db0.customers.length, "С9: no second client");
  h.expect(!JSON.stringify(db.customers.find((c) => c.id === client.id)).includes("zed@example.com"), "С9: the other email is not written to him");
  await p.getByRole("button", { name: "Вернуть", exact: true }).locator("visible=true").first().click();
  await dbWhen({ src: ([k, id, n]) => JSON.parse(localStorage.getItem(k)).db.properties.filter((x) => x.customerId === id).length === n, arg: [KEY, client.id, places(db0)] }, "С9: «Вернуть» takes the address back");

  // С10
  await fresh();
  await h.go("/client/edit");
  await fill();
  await create();
  await tid("lead-match-new").waitFor({ timeout: 8000 });
  await tid("lead-match-new").click();
  await dbWhen({ src: ([k, n]) => JSON.parse(localStorage.getItem(k)).db.customers.length === n, arg: [KEY, db0.customers.length + 1] }, "С10: the new client is made");
  h.expect((await h.db()).customers.some((c) => c.name === "Zed"), "С10: as typed");

  // С11
  await fresh("archived");
  await h.go("/client/edit");
  await fill();
  await create();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await h.shot("archived");
  await tid(`lead-match-${client.id}-pick`).click();
  await onClient();
  await dbWhen({ src: ([k, id]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === id).status === "active", arg: [KEY, client.id] }, "С11: active again");
  await fresh("do_not_service");
  await h.go("/client/edit");
  await fill();
  await create();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  h.expect((await tid("lead-match").innerText()).includes("Two invoices unpaid."), "С11: the reason is said");
  await h.shot("refused");
  await tid(`lead-match-${client.id}-pick`).click();
  await onClient();
  db = await h.db();
  h.expect(db.customers.find((c) => c.id === client.id).status === "do_not_service" && places(db) === places(db0) && db.customers.length === db0.customers.length, "С11: «do not service» — only his card opens");

  // С12
  const fromEstimate = async () => {
    await h.go("/estimate/new");
    await tid("est-client-new").waitFor({ timeout: 8000 });
    await tid("est-client-new").click();
    await fill({ street: "78 Nowhere Rd" });
    await create();
    await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
    await tid(`lead-match-${client.id}-pick`).click();
  };
  await fromEstimate();
  await h.expectText(/Не записано: этому клиенту новое не назначаем/, "С12: «do not service» is said");
  await tid("client-form").waitFor({ timeout: 8000 });
  h.expect(places(await h.db()) === places(db0), "С12: nothing written");
  await fresh();
  await fromEstimate();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await tid("est-client-card").waitFor({ timeout: 8000 });
  const card = await tid("est-client-card").innerText();
  h.expect(card.includes(client.name) && card.includes("78 Nowhere Rd"), `С12: the estimate is his, at the typed address (${card})`);
  h.expect((await h.db()).customers.length === db0.customers.length, "С12: no second client");

  // С13: a tech who has never been to the client
  await fresh();
  const box = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mine = new Set(box.db.jobs.filter((j) => j.customerId === client.id).map((j) => j.id));
  box.db.visits = box.db.visits.filter((v) => !mine.has(v.jobId));
  await h.seed(KEY, box);
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/client/edit");
  await fill();
  await create();
  await dbWhen({ src: ([k, n]) => JSON.parse(localStorage.getItem(k)).db.customers.length === n, arg: [KEY, db0.customers.length + 1] }, "С13: made without a question");
  h.expect((await p.getByTestId("lead-match").locator("visible=true").count()) === 0, "С13: another's client is not named to a tech");
};
