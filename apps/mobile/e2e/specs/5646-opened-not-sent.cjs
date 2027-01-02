/**
 * e2e 5646 — «открыл окно» — не «отправил» (#5646, docs/specs/98). Every view, on «Главной» and the lead:
 * С1 SMS opened — the lead stays new, the card asks; С4 «Уже отправил» with «Вернуть»; С2/С3 a call: the window closed by «✕»
 * writes nothing; С6 «Не ответил»; С10 the card opens the lead with «Ответить»; С12 «История» keeps the unconfirmed one with
 * «Отправил»; С7 «Позже».
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const card = () => tid("today-queue-card");
  const until = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });
  const lead = async () => (await h.db()).leads.find((l) => l.id === "l1");

  /** one new lead that waits, nothing else in the queue */
  const seed = async () => {
    await h.go("/today");
    await until((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.leads ?? []).length > 0, KEY);
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const db = raw.db;
    const first = db.leads.find((l) => l.id === "l1");
    Object.assign(first, { status: "new", receivedAt: new Date(Date.now() - 95 * 60_000).toISOString(), lastInboundAt: undefined, firstResponseAt: undefined, callAttempts: 0, customerId: undefined });
    db.leads = [first];
    for (const k of ["estimates", "invoices", "jobs", "visits", "tasks", "notices", "priceRecalc", "creditNotes", "cancelledVisits", "activities", "leadOpens", "attentionSnoozes"]) db[k] = [];
    await h.seed(KEY, raw);
    await h.go("/today");
    await card().waitFor({ timeout: 8000 });
  };
  const openSms = async () => {
    await card().getByTestId("home-main-verb").click();
    await tid("lead-reply-send").waitFor({ timeout: 5000 });
    await tid("lead-reply-send").getByRole("button").first().click();
    await until((k) => (JSON.parse(localStorage.getItem(k)).db.leadOpens ?? []).length > 0, KEY);
    for (const x of p.context().pages()) if (x !== p) await x.close();
  };
  const asks = async (re, where) => h.expect(re.test(await card().innerText()), `${where}: the card says ${re} (${(await card().innerText()).replace(/\n/g, " | ")})`);

  await h.seed("octo.role.v1", "director");
  await seed();

  // С1: opened — not answered
  await openSms();
  await card().getByText("Отправили SMS?").waitFor({ timeout: 5000 });
  let l = await lead();
  h.expect(l.status === "new" && !l.firstResponseAt, `С1: the lead stays new (${l.status})`);
  h.expect((await h.db()).activities.length === 0, "С1: no contact event is written");
  await asks(/Вы открыли SMS/, "С1");
  await h.shot("asks-sms");

  // С10: the card opens the lead, «Ответить» is there
  await tid("today-queue-card-open").click();
  await tid("lead-next-reply").waitFor({ timeout: 8000 });

  // С4: «Уже отправил», «Вернуть»
  await h.go("/today");
  await card().getByTestId("home-main-verb").click();
  await until((k) => (JSON.parse(localStorage.getItem(k)).db.activities ?? []).some((a) => a.kind === "sms"), KEY);
  l = await lead();
  const opened = (await h.db()).leadOpens[0];
  h.expect(l.status === "replied" && l.firstResponseAt === opened.openedAt, `С4: answered, with the time of opening (${l.status}, ${l.firstResponseAt} vs ${opened.openedAt})`);
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").last().click();
  await card().getByText("Отправили SMS?").waitFor({ timeout: 5000 });
  // the store writes 250 ms after a change: wait for it
  await until((k) => JSON.parse(localStorage.getItem(k)).db.leads[0].status === "new", KEY);

  // С7: «Позже» — until tomorrow, the card is gone
  await tid("home-ask-second").click();
  await tid("triage-later-tomorrow").click();
  await until(() => ![...document.querySelectorAll('[data-testid="today-queue-card"]')].some((e) => e.getClientRects().length));

  // С2, С3: a call — closed by «✕», nothing written, the card asks
  await seed();
  await tid("today-queue-card-open").click();
  await tid("lead-call").waitFor({ timeout: 8000 });
  await tid("lead-call").click();
  await h.sheet().getByText("Дозвонились?").first().waitFor({ timeout: 8000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, h.sheet());
  l = await lead();
  h.expect((l.callAttempts ?? 0) === 0 && (await h.db()).activities.length === 0, "С3: the closed window writes nothing");
  await h.go("/today");
  await card().getByText("Дозвонились?").waitFor({ timeout: 5000 });
  await h.shot("asks-call");

  // С6: «Не ответил»
  await tid("home-ask-second").click();
  await card().getByText(/Не дозвонились/).waitFor({ timeout: 5000 });
  await until((k) => JSON.parse(localStorage.getItem(k)).db.leads[0].callAttempts === 1, KEY);
  l = await lead();
  h.expect(l.status === "new" && l.callAttempts === 1, `С6: one attempt, still new (${l.status}, ${l.callAttempts})`);
  h.expect((await card().getByTestId("home-main-verb").innerText()).trim() === "Ответить", "С6: «Ответить» again");

  // С12: «История» keeps what was not confirmed
  await seed();
  await openSms();
  await h.go("/lead/l1?tab=history");
  await p.getByText("Открывали SMS · не подтверждено").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("history");
  await p.locator('[data-testid^="lead-open-sent-"]').locator("visible=true").first().click();
  await until((k) => (JSON.parse(localStorage.getItem(k)).db.activities ?? []).some((a) => a.kind === "sms"), KEY);
};
