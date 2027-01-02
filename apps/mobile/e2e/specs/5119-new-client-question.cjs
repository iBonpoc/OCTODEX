/**
 * e2e 5119 — «＋ Клиент» asks before a second client is made (spec 04 §15). Every view, by testID.
 * С8  ДАНО телефон клиента и другое имя; КОГДА «Создать клиента» и вопрос закрыт; ТОГДА форма на месте, ничего не записано, «назад» спрашивает.
 * С9  КОГДА «Тот же клиент» с новым адресом; ТОГДА открыта его карточка, адрес добавлен, второго клиента нет, «Вернуть» снимает адрес.
 * С10 КОГДА «Новый клиент»; ТОГДА клиент создан, как набрано.
 * С11 ДАНО клиент в архиве / «не обслуживаем»; КОГДА «Тот же клиент»; ТОГДА первый снова активный, у второго только открыта карточка.
 * С12 ДАНО форма из сметы; КОГДА «Тот же клиент»; ТОГДА смета у него; «не обслуживаем» — форма на месте, ничего не записано.
 * С14 ДАНО «Новая работа», новый клиент с телефоном существующего; КОГДА вопрос закрыт; ТОГДА форма на месте, ничего не записано.
 * С15 КОГДА «Тот же клиент»; ТОГДА работа у него на набранном адресе, второго клиента нет; «Вернуть» снимает работу и адрес.
 * С16 КОГДА он «не обслуживаем»; ТОГДА «Не записано», работы нет; «Новый клиент» — клиент и работа созданы, как набрано.
 * С17 ДАНО он в архиве, у работы дата; КОГДА «Тот же клиент» и «Вернуть»; ТОГДА сначала всё записано, потом нет ни работы, ни выезда, ни адреса, он в архиве.
 * С18 КОГДА время выезда прошло, пока стоял вопрос; ТОГДА ничего не записано, форма на месте.
 * С13 ДАНО мастер и телефон чужого ему клиента; КОГДА «Создать клиента»; ТОГДА вопроса нет.
 */
const { sheetGone } = require("../sheet.cjs");
const { pickVisitDay } = require("../visitForm.cjs");
const { workdayOffset } = require("../companyTime.cjs");
const line = require("../estimateLine.cjs");
const { settle } = require("../settle.cjs");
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
  /** the form over the list, in the app (a page load leaves the app on «back») */
  const fromList = async () => {
    await h.go("/clients");
    await tid("clients-create").click();
    const item = p.getByTestId("clients-create-new").locator("visible=true").first();
    await item.or(tid("client-form")).first().waitFor({ timeout: 8000 });
    if (await item.count()) await item.click();
    await tid("client-form").waitFor({ timeout: 8000 });
  };
  const shot = async (name) => { await settle(p); await h.shot(name); };
  const dbWhen = (fn, what) => p.waitForFunction(fn.src, fn.arg, { timeout: 8000 }).catch(() => h.expect(false, what));
  const onClient = () => p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });

  // С8
  await fresh();
  await fromList();
  await fill({ email: "zed@example.com" });
  await create();
  await tid("lead-match").waitFor({ timeout: 8000 });
  // the question and its answers: the answers stand in the window's bottom (#5562)
  const text = await h.sheet().innerText();
  for (const want of ["Такой телефон уже есть у клиента ниже", client.name, "Добавим ему адрес: 77 Nowhere Rd, Reno", "Не перенесём: zed@example.com", "Тот же клиент", "Новый клиент"]) h.expect(text.includes(want), `С8: «${want}» (${text})`);
  h.expect(!/Nowhere|zed@/.test(await tid(`lead-match-${client.id}`).innerText()), "С8: what the answer does is not among the client's own lines");
  h.expect(!/лид/i.test(text.split(client.name)[0]), "С8: the question does not speak of a lead");
  await shot("question");
  await tid("sheet-close").click();
  await sheetGone(p);
  h.expect((await field("Имя").inputValue()) === "Zed", "С8: the form is as it was");
  let db = await h.db();
  h.expect(db.customers.length === db0.customers.length && places(db) === places(db0), "С8: nothing written");
  await p.goBack();
  await tid("unsaved-discard").waitFor({ timeout: 8000 });
  // «Сохранить» of that question is the same save: it asks about the client too
  await tid("unsaved-save").click();
  await tid("lead-match").waitFor({ timeout: 8000 });
  h.expect((await h.db()).customers.length === db0.customers.length, "С8: «Сохранить» on the way out asks first");
  await tid("sheet-close").click();
  await sheetGone(p);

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
  h.expect(await line.undo(h), "С9: the toast has «Вернуть»");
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
  await shot("archived");
  await tid(`lead-match-${client.id}-pick`).click();
  await onClient();
  await dbWhen({ src: ([k, id]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === id).status === "active", arg: [KEY, client.id] }, "С11: active again");
  h.expect(await line.undo(h), "С11: the toast has «Вернуть»");
  await dbWhen({ src: ([k, id]) => JSON.parse(localStorage.getItem(k)).db.customers.find((c) => c.id === id).status === "archived", arg: [KEY, client.id] }, "С11: «Вернуть» — in the archive again");
  await fresh("do_not_service");
  await h.go("/client/edit");
  await fill();
  await create();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  h.expect((await tid("lead-match").innerText()).includes("Two invoices unpaid."), "С11: the reason is said");
  const tail = await tid(`lead-match-${client.id}-tail`).innerText();
  h.expect(tail === "Не перенесём: 77 Nowhere Rd, Reno", `С11: «do not service» — only what is left out (${tail})`);
  await shot("refused");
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

  // С14–С16: «Новая работа» with a new client typed in it
  const newJob = async () => {
    await h.go("/job/new");
    await p.getByRole("button", { name: "Новый клиент", exact: true }).locator("visible=true").first().click();
    const last = (ph) => p.getByPlaceholder(ph, { exact: true }).locator("visible=true").last();
    await last("Имя").fill("Zed");
    await last("(555) 555-0100").fill(client.phone);
    await last("Улица, дом, офис").fill("79 Nowhere Rd");
    await last("Pasadena, CA 91103").fill("Reno, NV 89501");
    await tid("job-new-title").locator("input").fill("Job 5119");
  };
  const makeJob = () => p.getByRole("button", { name: "Создать работу", exact: true }).locator("visible=true").last().click();
  const jobs = (d) => d.jobs.filter((j) => j.title === "Job 5119");
  await fresh();
  await newJob();
  await makeJob();
  await tid("lead-match").waitFor({ timeout: 8000 });
  await shot("job");
  await tid("sheet-close").click();
  await sheetGone(p);
  h.expect((await tid("job-new-title").locator("input").inputValue()) === "Job 5119", "С14: the form is as it was");
  db = await h.db();
  h.expect(!jobs(db).length && db.customers.length === db0.customers.length && places(db) === places(db0), "С14: nothing written");
  await makeJob();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}-pick`).click();
  await dbWhen({ src: ([k]) => JSON.parse(localStorage.getItem(k)).db.jobs.some((j) => j.title === "Job 5119"), arg: [KEY] }, "С15: the job is made");
  db = await h.db();
  const job = jobs(db)[0];
  h.expect(jobs(db).length === 1 && job.customerId === client.id && db.customers.length === db0.customers.length, "С15: one job, his; no second client");
  h.expect(db.properties.find((x) => x.id === job.propertyId)?.address === "79 Nowhere Rd" && places(db) === places(db0) + 1, "С15: at the typed address");
  h.expect(await line.undo(h), "С15: the toast has «Вернуть»");
  await dbWhen({ src: ([k, id, n]) => { const d = JSON.parse(localStorage.getItem(k)).db; return !d.jobs.some((j) => j.title === "Job 5119") && d.properties.filter((x) => x.customerId === id).length === n; }, arg: [KEY, client.id, places(db0)] }, "С15: «Вернуть» takes the job and the address back");
  await fresh("do_not_service");
  await newJob();
  await makeJob();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}-pick`).click();
  await h.expectText(/Не записано: этому клиенту новое не назначаем/, "С16: «do not service» is said");
  await sheetGone(p);
  db = await h.db();
  h.expect(!jobs(db).length && places(db) === places(db0), "С16: no job, no address");
  await makeJob();
  await tid("lead-match-new").waitFor({ timeout: 8000 });
  await tid("lead-match-new").click();
  await dbWhen({ src: ([k]) => JSON.parse(localStorage.getItem(k)).db.jobs.some((j) => j.title === "Job 5119"), arg: [KEY] }, "С16: «Новый клиент» — the job is made");
  db = await h.db();
  h.expect(db.customers.length === db0.customers.length + 1 && db.customers.find((c) => c.id === jobs(db)[0].customerId)?.name === "Zed", "С16: for the new client, as typed");

  // С17: archived, with a date: one «Вернуть» for the address, the archive, the job and the visit
  await fresh("archived");
  await newJob();
  await p.getByRole("switch", { name: "Назначить дату" }).last().click();
  await pickVisitDay(p, workdayOffset(3));
  await makeJob();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}-pick`).click();
  await dbWhen({ src: ([k, id]) => { const d = JSON.parse(localStorage.getItem(k)).db; const j = d.jobs.find((x) => x.title === "Job 5119"); return !!j && d.visits.some((v) => v.jobId === j.id) && d.customers.find((c) => c.id === id).status === "active"; }, arg: [KEY, client.id] }, "С17: the job, its visit, the client active again");
  await h.sheet().getByRole("button", { name: "Не сейчас" }).click();
  h.expect(await line.undo(h), "С17: the toast has «Вернуть»");
  await dbWhen({ src: ([k, id, n, v]) => { const d = JSON.parse(localStorage.getItem(k)).db; return !d.jobs.some((j) => j.title === "Job 5119") && d.visits.length === v && d.properties.filter((x) => x.customerId === id).length === n && d.customers.find((c) => c.id === id).status === "archived"; }, arg: [KEY, client.id, places(db0), db0.visits.length] }, "С17: all goes back");
  await p.waitForURL(/\/job\/new/, { timeout: 8000 });
  h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 0, "С17: «Вернуть» asks nothing on its way");

  // С18: the visit's time passed while the question stood
  await fresh();
  await newJob();
  await p.getByRole("switch", { name: "Назначить дату" }).last().click();
  await pickVisitDay(p, workdayOffset(3));
  await makeJob();
  await tid(`lead-match-${client.id}-pick`).waitFor({ timeout: 8000 });
  await p.clock.setSystemTime(Date.now() + 14 * 86_400_000);
  await tid(`lead-match-${client.id}-pick`).click();
  await h.expectText(/Это время уже прошло/, "С18: said");
  await sheetGone(p);
  // the answer's address is taken back at once in the app; the phone's record of it follows a moment later — waited for, not read at once
  await dbWhen({ src: ([k, id, n]) => JSON.parse(localStorage.getItem(k)).db.properties.filter((x) => x.customerId === id).length === n, arg: [KEY, client.id, places(db0)] }, "С18: the address is taken back");
  db = await h.db();
  h.expect(!jobs(db).length && places(db) === places(db0) && db.visits.length === db0.visits.length, "С18: nothing written");
  await p.clock.setSystemTime(Date.now());

  // С13: a tech who has never been to the client
  await fresh();
  const box = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mine = new Set(box.db.jobs.filter((j) => j.customerId === client.id).map((j) => j.id));
  box.db.visits = box.db.visits.filter((v) => !mine.has(v.jobId));
  await h.seed(KEY, box);
  await h.seed("octo.role.v1", "tech");
  await h.go("/client/edit");
  await fill();
  // pressed twice in one go: one client
  await tid("client-save").evaluate((e) => { const b = e.closest("button, [role=button]") ?? e.querySelector("button, [role=button]") ?? e; b.click(); b.click(); });
  await dbWhen({ src: ([k, n]) => JSON.parse(localStorage.getItem(k)).db.customers.length === n, arg: [KEY, db0.customers.length + 1] }, "С13: made without a question");
  await settle(p);
  h.expect((await h.db()).customers.length === db0.customers.length + 1, "С13: two presses — one client");
  h.expect((await p.getByTestId("lead-match").locator("visible=true").count()) === 0, "С13: another's client is not named to a tech");
};
