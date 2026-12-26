// e2e 5486: «Напомнить всем · N» on «Деньги → Счета» goes through the overdue ones one by one (#5374), every view
/**
 * - the press records nothing: a sheet «Напоминание 1 из N» with the client, the number and the text in the CLIENT's language;
 * - a window that did not open — the toast says so, the sheet stays on the same invoice, nothing recorded;
 * - SMS opened → «Отправили?»; «Нет» records nothing and returns; «Да» records and goes on; «Пропустить» — no record;
 * - «✕» keeps what was confirmed; after the last one the sheet closes and the toast names the count;
 * - a reminder of today that arrives while the sheet is open (a colleague, sync) — that invoice is passed over, not counted;
 *   a confirmed call is `answered` («Звонки» → «Дозвонились»);
 * - «Звонок · Письмо · SMS» stand in one row, one height; a client with only an email has «Письмо» alone, with only a phone —
 *   «Звонок» and «SMS»; a confirmed one leaves the count until tomorrow and its row says «Напомнили сегодня»; the dialer opens → «Дозвонились?» (one that did not open — unit test/dial.test.ts); «Нет» records nothing, «Да» — a `call` in the client's feed.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/invoice");
  // two overdue invoices of two clients: the first speaks Spanish and has a phone, the second has only an email
  const prepared = await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const db = raw.db;
    const day = (back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    const owed = db.invoices.filter((i) => i.totalCents > i.paidCents && i.status !== "void" && i.dueDate);
    const [a, b] = [owed[0], owed.find((i) => i.customerId !== owed[0]?.customerId)];
    if (!a || !b) return null;
    // exactly these two are overdue, `a` the older
    for (const i of owed) i.dueDate = day(-10);
    a.dueDate = day(20);
    b.dueDate = day(5);
    const es = db.customers.find((c) => c.id === a.customerId);
    if (!es.people?.length) es.people = [{ id: `${es.id}-main`, name: es.name, role: "main", phones: [{ number: es.phone, label: "mobile", primary: true }], emails: [] }];
    for (const person of es.people) person.language = "es";
    // the first one has both a phone and an email — all three ways
    es.email = es.email || "es@example.com";
    const mail = db.customers.find((c) => c.id === b.customerId);
    mail.phone = "";
    mail.email = mail.email || "client@example.com";
    for (const person of mail.people ?? []) person.phones = [];
    return { raw, a: { id: a.id, number: a.number, name: es.name }, b: { id: b.id, number: b.number, name: mail.name } };
  });
  h.expect(prepared, "demo has two overdue invoices of two clients");
  const { a, b } = prepared;
  await h.seed("octo.db.v5", prepared.raw);
  await h.go("/invoice");
  const reminders = async () => (await h.db()).activities.filter((x) => x.meta?.reminder === "1" && [a.id, b.id].includes(x.meta?.invoiceId));
  const before = (await reminders()).length;
  const recorded = async () => (await reminders()).length - before;
  // the write reaches the storage a moment after the press
  const saved = (n) => p.waitForFunction(([ids, want]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.activities ?? []).filter((x) => x.meta?.reminder === "1" && ids.includes(x.meta?.invoiceId)).length === want, [[a.id, b.id], before + n], { timeout: 8000 });
  const vis = (id) => p.getByTestId(id).locator("visible=true").last();
  const gone = (id) => p.getByTestId(id).locator("visible=true").first().waitFor({ state: "detached", timeout: 8000 });
  const openWindows = (mode) => p.evaluate((m) => { window.__opened = window.__opened ?? []; window.open = (u) => { if (m === "fail") throw new Error("blocked"); window.__opened.push(String(u)); return null; }; }, mode);
  const windows = () => p.evaluate(() => window.__opened);
  const start = (n = 2) => vis("invoice-list-group-overdue").getByText(`Напомнить всем · ${n}`).click();
  const row = (id) => vis(`invoice-row-${id}`).innerText();
  const sheet = () => h.sheet();

  await openWindows("ok");
  await start();
  await vis("remind-queue-pick").waitFor({ timeout: 8000 });
  h.expect((await sheet().innerText()).includes("Напоминание 1 из 2"), "the title counts");
  const who = await vis("remind-queue-who").innerText();
  h.expect(who.includes(a.name) && who.includes(a.number), `the client and the number: ${who}`);
  h.expect(/le recordamos/.test(await vis("remind-queue-text").innerText()), "the text is in the client's language");
  h.expect((await recorded()) === 0, "the press records nothing");
  await h.shot("pick");
  const boxes = [];
  for (const id of ["call", "email", "sms"]) boxes.push(await vis(`remind-queue-${id}`).boundingBox());
  h.expect(boxes.every((b) => Math.abs(b.y - boxes[0].y) < 1 && Math.abs(b.height - boxes[0].height) < 1), `one row, one height: ${JSON.stringify(boxes)}`);
  h.expect(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x, "«Звонок · Письмо · SMS»");

  // a call: the web dialer is `location = tel:` — caught by the Navigation API; «Нет» records nothing
  const watchDialer = () => p.evaluate(() => { window.__dialed = []; window.navigation.addEventListener("navigate", (e) => { if (e.destination.url.startsWith("tel:")) window.__dialed.push(e.destination.url); }); });
  await watchDialer();
  await vis("remind-queue-call").click();
  await vis("remind-queue-ask").waitFor({ timeout: 8000 });
  const tel = await p.evaluate(() => window.__dialed);
  h.expect(tel.length === 1 && /^tel:\+?\d+$/.test(tel[0]), `the dialer: ${tel[0]}`);
  h.expect((await sheet().innerText()).includes("Дозвонились?"), "the question of a call");
  await h.shot("ask-call");
  await vis("remind-queue-no").click();
  await vis("remind-queue-pick").waitFor({ timeout: 8000 });
  h.expect((await vis("remind-queue-who").innerText()).includes(a.number), "«Нет» — the same invoice");
  h.expect((await recorded()) === 0, "«Нет» records nothing");

  await openWindows("fail");
  await vis("remind-queue-sms").click();
  await p.getByTestId("toast").locator("visible=true").first().waitFor({ timeout: 4000 });
  h.expect((await p.getByTestId("remind-queue-ask").count()) === 0, "a window that did not open asks nothing");
  h.expect((await vis("remind-queue-who").innerText()).includes(a.number), "the same invoice");
  h.expect((await recorded()) === 0, "nothing recorded");

  await openWindows("ok");
  await p.evaluate(() => (window.__opened = []));
  await vis("remind-queue-sms").click();
  await vis("remind-queue-ask").waitFor({ timeout: 8000 });
  const sms = await windows();
  h.expect(sms.length === 1 && /^sms:/.test(sms[0]) && decodeURIComponent(sms[0]).includes("le recordamos"), `SMS with the text: ${sms[0]?.slice(0, 120)}`);
  h.expect((await sheet().innerText()).includes("Отправили?"), "the question");
  h.expect((await recorded()) === 0, "an opened window records nothing");
  await h.shot("ask");

  await vis("remind-queue-no").click();
  await vis("remind-queue-pick").waitFor({ timeout: 8000 });
  h.expect((await vis("remind-queue-who").innerText()).includes(a.number), "«Нет» — the same invoice");
  h.expect((await recorded()) === 0, "«Нет» records nothing");

  await vis("remind-queue-sms").click();
  await vis("remind-queue-yes").click();
  await vis("remind-queue-pick").waitFor({ timeout: 8000 });
  await saved(1);
  h.expect((await sheet().innerText()).includes("Напоминание 2 из 2"), "the numbering does not move");
  h.expect((await vis("remind-queue-who").innerText()).includes(b.number), "the next invoice");
  h.expect((await p.getByTestId("remind-queue-sms").count()) === 0, "no phone — no SMS");
  h.expect((await p.getByTestId("remind-queue-call").count()) === 0, "no phone — no call");

  // «✕»: the confirmed one stays, the other is not recorded
  await vis("sheet-close").click();
  await gone("remind-queue-pick");
  h.expect((await recorded()) === 1, "«✕» keeps what was confirmed only");
  // #5374: reminded today — out of the count, the row says so
  await p.waitForFunction(() => document.body.innerText.includes("Напомнить всем · 1"), null, { timeout: 8000 });
  h.expect((await row(a.id)).includes("Напомнили сегодня"), `the reminded row: ${await row(a.id)}`);
  h.expect(!(await row(b.id)).includes("Напомнили"), "the other one is not reminded");
  await h.shot("after");

  // the rest: skipping records nothing and leaves the count
  await start(1);
  await vis("remind-queue-skip").click();
  await gone("remind-queue-pick");
  h.expect((await recorded()) === 1, "skipping records nothing");

  // by email — the toast counts what was confirmed; all reminded — no action on the group
  await start(1);
  h.expect((await vis("remind-queue-who").innerText()).includes(b.number), "only the one not reminded today");
  await vis("remind-queue-email").click();
  await vis("remind-queue-yes").click();
  await gone("remind-queue-ask");
  await h.expectText(/Напомнили: 1/, "the toast counts");
  await saved(2);
  const mail = (await windows()).at(-1);
  h.expect(/^mailto:/.test(mail), `mail opened: ${mail?.slice(0, 80)}`);
  const last = (await reminders()).filter((x) => x.meta.invoiceId === b.id);
  h.expect(last.length === 1 && last[0].kind === "email", "recorded as email");
  h.expect((await p.getByText(/Напомнить всем/).count()) === 0, "all reminded — no «Напомнить всем»");

  // only a phone: «Звонок» and «SMS»; «Да» after the call — a `call` reminder of this invoice in the client's feed
  const phoneOnly = await p.evaluate((id) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const c = raw.db.customers.find((x) => x.id === raw.db.invoices.find((i) => i.id === id).customerId);
    c.email = "";
    for (const person of c.people ?? []) person.emails = [];
    // the next day: the reminders are yesterday's, both count again
    for (const x of raw.db.activities) if (x.meta?.reminder === "1") x.at = new Date(Date.parse(x.at) - 86_400_000).toISOString();
    return raw;
  }, a.id);
  await h.seed("octo.db.v5", phoneOnly);
  await h.go("/invoice");
  await openWindows("ok");
  await start();
  await vis("remind-queue-call").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("remind-queue-sms").count()) > 0, "«SMS»");
  h.expect((await p.getByTestId("remind-queue-email").count()) === 0, "no email — no «Письмо»");
  await vis("remind-queue-call").click();
  await vis("remind-queue-yes").click();
  await saved(3);
  const call = (await reminders()).filter((x) => x.meta.invoiceId === a.id && x.kind === "call");
  h.expect(call.length === 1 && call[0].direction === "out" && call[0].subjectType === "customer", `recorded as a call: ${JSON.stringify(call)}`);
  h.expect(call[0].meta.outcome === "answered", `the call has its outcome: ${JSON.stringify(call[0].meta)}`);

  // the next day; a colleague reminds the invoice in front of us while the sheet is open
  const nextDay = await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    for (const x of raw.db.activities) if (x.meta?.reminder === "1") x.at = new Date(Date.parse(x.at) - 86_400_000).toISOString();
    return raw;
  });
  await h.seed("octo.db.v5", nextDay);
  await h.go("/invoice");
  await openWindows("ok");
  await start();
  await vis("remind-queue-call").waitFor({ timeout: 8000 });
  h.expect((await vis("remind-queue-who").innerText()).includes(a.number), "the first one is in front");
  const theirs = await p.evaluate((id) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const inv = raw.db.invoices.find((i) => i.id === id);
    raw.db.activities.unshift({ id: "colleague-reminder", subjectType: "customer", subjectId: inv.customerId, kind: "sms", direction: "out", meta: { invoiceId: id, reminder: "1" }, at: new Date().toISOString(), actorId: "colleague" });
    return raw;
  }, a.id);
  await h.seedFromOtherWindow("octo.db.v5", theirs);
  await p.waitForFunction(() => document.body.innerText.includes("Напоминание 2 из 2"), null, { timeout: 8000 });
  h.expect((await vis("remind-queue-who").innerText()).includes(b.number), "passed over to the next one");
  await vis("remind-queue-email").click();
  await vis("remind-queue-yes").click();
  await gone("remind-queue-ask");
  await h.expectText(/Напомнили: 1/, "only our own one is counted");
};
