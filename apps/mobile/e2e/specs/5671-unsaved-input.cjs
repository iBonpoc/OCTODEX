/**
 * e2e 5671 — what is typed is never dropped silently (#5671, rule 5): the catalog item, «Запланировать работу», «Моя подпись»,
 * my name in the profile and the sheets with fields ask «Сохранить изменения?»; with no edits nothing is asked. The browser's back
 * stands for the iOS back swipe and the Android «Назад» on a screen; a sheet is closed by its «✕».
 * С1 ДАНО позиция каталога открыта из списка КОГДА поле потрогано, но не изменено, и «назад» ТОГДА без вопроса.
 * С2 ДАНО изменено название КОГДА «‹» / «назад» браузера ТОГДА вопрос; «Продолжить правку» — на месте; «Не сохранять» — к каталогу, в записи прежнее.
 * С3 ДАНО изменена цена КОГДА «назад» и «Сохранить» в вопросе ТОГДА цена записана, экран ушёл.
 * С4 ДАНО в «Запланировать работу» написана заметка мастеру КОГДА «‹» / «назад» браузера ТОГДА вопрос; без правок — без вопроса.
 * С5 то же для имени в «Мой профиль» и в «Моей подписи».
 * С6 ДАНО в шторке набран текст КОГДА «✕» ТОГДА вопрос; «Продолжить правку» — текст на месте; «Не сохранять» — при новом открытии поле как было.
 * By testID (rule 19).
 */
const { sheetGone, waited } = require("../sheet.cjs");
const { estAct } = require("../estimateMenu.cjs");
const { objOpenHead, objMore } = require("../objectScreen.cjs");
const { visitAct } = require("../visitScreen.cjs");
const { rcptAct } = require("../receiptMenu.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (loc) => loc.locator("input, textarea").first();
  const path = () => new URL(p.url()).pathname;
  const onPath = (re, what) => waited(p.waitForFunction((src) => new RegExp(src).test(location.pathname), re.source, { timeout: 8000 })).then(() => h.expect(re.test(path()), `${what} (${path()})`));
  const askShown = async (what) => {
    await tid("unsaved-discard").waitFor({ state: "visible", timeout: 8000 }).catch(() => h.expect(false, `${what}: no question`));
  };
  const noAsk = async (what) => h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 0, what);
  const headBack = () => p.locator('[data-testid="hdr-back"], [data-testid="back-more"]').or(p.getByRole("button", { name: /^Назад/ })).locator("visible=true").first().click();
  const keep = async () => { await tid("unsaved-keep").click(); await sheetGone(p); };
  const discard = async () => { await tid("unsaved-discard").click(); await sheetGone(p); };

  // ── С1–С3: the catalog item ──
  const openItem = async () => {
    await h.go("/catalog");
    await p.getByText("Debris haul-away (pickup load)", { exact: true }).locator("visible=true").first().click();
    await onPath(/^\/catalog\/cat-haul$/, "the item is open from the list");
    await tid("catalog-name").waitFor({ timeout: 8000 });
  };
  const name = () => input(tid("catalog-name"));
  const item = async () => (await h.db()).catalog.find((x) => x.id === "cat-haul");

  await openItem();
  await name().click();
  await input(tid("catalog-price")).click();
  await name().click();
  await p.goBack();
  await onPath(/^\/catalog$/, "С1: nothing changed — the back leaves at once");
  await noAsk("С1: no question");

  await openItem();
  await name().fill("Debris haul-away XL");
  await headBack();
  await askShown("С2: «‹» over a changed name");
  await h.shot("catalog-asks");
  await keep();
  h.expect((await name().inputValue()) === "Debris haul-away XL", "С2: «Продолжить правку» — the name is kept");
  await p.goBack();
  await askShown("С2: the browser's back over a changed name");
  await discard();
  await onPath(/^\/catalog$/, "С2: «Не сохранять» — to the catalog");
  h.expect((await item()).name === "Debris haul-away (pickup load)", "С2: nothing saved");

  await openItem();
  await input(tid("catalog-price")).fill("175");
  await p.goBack();
  await askShown("С3: a changed price");
  await tid("unsaved-save").click();
  await onPath(/^\/catalog$/, "С3: «Сохранить» — saved and gone");
  await waited(p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "{}").db?.catalog?.find((x) => x.id === "cat-haul")?.priceCents === 17500, null, { timeout: 5000 }));
  h.expect((await item()).priceCents === 17500, `С3: the price is saved (${(await item()).priceCents})`);

  // an untouched item deleted — no question (the item goes away under the form)
  await openItem();
  await objMore(p, "catalog-item", "catalog-act-delete");
  await onPath(/^\/catalog$/, "an untouched item deleted — gone at once");
  await noAsk("«Удалить» of an untouched item asks nothing about saving");

  // ── С4: «Запланировать работу» ──
  // opened in the app, from the job waiting for a date (the browser's back is then the app's own)
  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.visits = raw.db.visits.filter((v) => v.jobId !== "j1");
  raw.db.jobs.find((j) => j.id === "j1").status = "unscheduled";
  await h.seed("octo.db.v5", raw);
  const waiting = { id: "j1" };
  const openSchedule = async () => {
    await h.go(`/job/${waiting.id}`);
    await p.getByRole("button", { name: /Запланировать/ }).locator("visible=true").first().click();
    await onPath(/^\/job\/schedule$/, "«Запланировать работу» is open from the job");
    await tid("sch-save").waitFor({ timeout: 8000 });
  };
  const note = () => p.getByLabel(/Заметк/).locator("visible=true").first();
  await openSchedule();
  await headBack();
  await waited(tid("sch-save").waitFor({ state: "hidden", timeout: 8000 }));
  await noAsk("С4: no edits — no question");
  await openSchedule();
  await note().fill("Gate code 4471");
  await headBack();
  await askShown("С4: «‹» over a note");
  await keep();
  h.expect((await note().inputValue()) === "Gate code 4471", "С4: the note is kept");
  await p.goBack();
  await askShown("С4: the browser's back over a note");
  await discard();
  await tid("sch-save").waitFor({ state: "hidden", timeout: 8000 });

  // ── С5: my name, my signature — opened in the app, left by the browser's back (on 820+ the profile has no «‹» of its own) ──
  const openProfile = async () => {
    await h.go("/more");
    await tid("more-profile").click();
    await onPath(/^\/settings\/profile$/, "the profile is open from «Ещё»");
    await tid("profile-name").waitFor({ timeout: 8000 });
  };
  const openSignature = async () => {
    await openProfile();
    await tid("profile-signature").getByRole("button").first().click();
    await onPath(/^\/estimate\/signature$/, "«Моя подпись» is open from the profile");
  };
  for (const [what, open, box, after] of [
    ["the profile name", openProfile, () => tid("profile-name").locator("xpath=self::input | .//input").first(), /^\/more$/],
    ["the signature's name", openSignature, () => p.getByLabel(/Ваше имя|Имя/).locator("visible=true").first(), /^\/settings\/profile$/],
  ]) {
    await open();
    await box().waitFor({ timeout: 8000 });
    const was = await box().inputValue();
    await box().fill(`${was} Jr`);
    await p.goBack();
    await askShown(`С5: «назад» over ${what}`);
    await keep();
    h.expect((await box().inputValue()) === `${was} Jr`, `С5: ${what} is kept`);
    await p.goBack();
    await askShown(`С5: asks again over ${what}`);
    await discard();
    await onPath(after, `С5: «Не сохранять» leaves (${what})`);
  }

  // ── С6: the sheets ──
  const close = () => p.getByTestId("sheet-close").locator("visible=true").last().click();
  const sheetCase = async (what, route, open, box, value) => {
    await h.go(route);
    await open();
    await box().waitFor({ timeout: 8000 });
    const was = await box().inputValue();
    await close();
    await sheetGone(p);
    await noAsk(`С6 ${what}: no edits — no question`);
    await open();
    await box().fill(value);
    const typed = await box().inputValue();
    await close();
    await askShown(`С6 ${what}: «✕» over typed input`);
    await tid("unsaved-keep").click();
    await tid("unsaved-keep").waitFor({ state: "hidden", timeout: 5000 });
    await box().waitFor({ timeout: 8000 });
    h.expect((await box().inputValue()) === typed, `С6 ${what}: «Продолжить правку» keeps it`);
    await close();
    await askShown(`С6 ${what}: asks again`);
    await discard();
    await open();
    await box().waitFor({ timeout: 8000 });
    h.expect((await box().inputValue()) === was, `С6 ${what}: «Не сохранять» — the field is as it was (${await box().inputValue()} / ${was})`);
    await close();
    await sheetGone(p);
  };

  const db = await h.db();
  const first = () => input(h.sheet());
  await sheetCase("invite to the team", "/team", () => p.getByRole("button", { name: "Пригласить" }).locator("visible=true").first().click(), first, "Bob Stone");


  await sheetCase("progress invoice", "/job/j3", async () => {
    await p.getByTestId("job-screen-sections-money").locator("visible=true").click();
    await tid("statement-progress").click();
  }, () => input(tid("statement-progress-amount")), "7");

  const est = db.estimates.find((e) => e.doc && e.status === "sent") ?? db.estimates.find((e) => e.doc);
  await sheetCase("save as a template", `/estimate/${est.id}`, async () => estAct(p, "template"), () => input(tid("est-tpl-save-name")), "Survey visit 5671");

  const inv = db.invoices.find((i) => i.status !== "void" && i.status !== "paid" && i.totalCents > 100);
  h.expect(!!inv, "the demo has an unpaid invoice");
  await sheetCase("take a payment", `/invoice/${inv.id}`, () => p.locator('[data-testid="invoice-take-payment"], [data-testid="invoice-act-pay"]').locator("visible=true").first().click(), () => input(tid("pay-amount")), "1");

  const pay = db.payments.find((x) => x.invoiceId && x.amountCents >= 2000 && !x.refundedCents && x.method !== "card" && x.method !== "ach");
  await sheetCase("refund", `/receipt/${pay.id}`, () => rcptAct(p, "refund"), () => h.sheet().getByLabel(/Причина/).locator("visible=true").first(), "Wrong colour");

  const lead = db.leads.find((l) => !["won", "lost", "declined"].includes(l.status));
  await sheetCase("lead cost", `/lead/${lead.id}`, async () => { await objOpenHead(p, "lead-header"); await tid("lead-cost-row").click(); }, () => input(tid("lead-cost-field").locator("xpath=..")), "4545");
  const leadMenu = async (key) => {
    await tid("lead-header-status").click();
    await tid(`lead-header-status-${key}`).click();
  };
  // closing a lead: nothing chosen — no question; a reason and its words — asks
  await h.go(`/lead/${lead.id}`);
  await leadMenu("close");
  await close();
  await sheetGone(p);
  await noAsk("С6 close the lead: no edits — no question");
  await leadMenu("close");
  await h.sheet().getByRole("radio", { name: "Другое" }).click();
  await close();
  await askShown("С6 close the lead: a chosen reason");
  await discard();
  await leadMenu("close");
  h.expect((await h.sheet().getByRole("radio", { name: "Другое" }).getAttribute("aria-checked")) !== "true", "С6 close the lead: «Не сохранять» — no reason stays chosen");
  await close();
  await sheetGone(p);
  await sheetCase("make a client", `/lead/${lead.id}`, () => leadMenu("won"), () => h.sheet().locator("textarea, input[type=text]").first(), "Paid in cash");


  // ── a template's name, a new lead source, a variant's name, «Клиента нет дома» ──
  await h.go("/today");
  const seeded = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const doc = seeded.db.estimates.find((e) => e.doc).doc;
  seeded.db.estimateTemplates = [{ id: "e2e-5671-tpl", name: "Visit 5671", doc, uses: 0, createdAt: new Date().toISOString() }];
  const visit = seeded.db.visits[0];
  visit.step = "on_site";
  visit.start = new Date(Date.now() - 10 * 60_000).toISOString();
  visit.techId = seeded.db.me;
  visit.assigneeIds = [seeded.db.me];
  await h.seed("octo.db.v5", seeded);

  await sheetCase("a template's name", "/estimate/templates", () => tid("est-tpl-e2e-5671-tpl").click(), () => input(tid("est-tpl-name")), "Visit renamed");

  await sheetCase("a new lead source", "/lead/new", async () => {
    if (!(await p.getByTestId("new-lead-source").locator("visible=true").count())) await tid("new-lead-more").click();
    await p.getByTestId("new-lead-source").locator("visible=true").first().getByRole("button").first().click();
    await h.sheet().getByRole("button", { name: /Новый источник/ }).click();
  }, () => h.sheet().locator("input").first(), "Neighbour Joe");

  await h.seed("octo.role.v1", "tech");
  await sheetCase("«Клиента нет дома»", `/visit/${visit.id}`, () => visitAct(p, "visit-no-show"), () => input(tid("no-show-sheet")), "Left a note");
};
