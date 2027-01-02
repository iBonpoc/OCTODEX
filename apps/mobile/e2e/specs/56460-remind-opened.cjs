/**
 * e2e 56460 — #5646 PR 2 (docs/specs/98 §7, every view): «Напомнить» about an invoice only opens the window — nothing is logged, «Главная»
 * asks «Отправили SMS?» (С26); «Уже отправил» writes the reminder with the opening's time, «Вернуть» asks again (С27); «Позже» (С30).
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const until = (fn) => p.waitForFunction(fn, KEY, { timeout: 8000 });
  const db = async () => h.db();
  const reminders = async (id) => (await db()).activities.filter((a) => a.meta?.invoiceId === id && a.meta?.reminder === "1");

  await h.seed("octo.role.v1", "director");
  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.invoices ?? []).length > 0, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const inv = raw.db.invoices.find((i) => i.id === "i2") ?? raw.db.invoices[0];
  const client = raw.db.customers.find((c) => c.id === inv.customerId);
  Object.assign(inv, { paidCents: 0, status: undefined, sentAt: new Date(Date.now() - 40 * 86400000).toISOString(), dueAt: new Date(Date.now() - 20 * 86400000).toISOString() });
  raw.db.invoices = [inv];
  for (const k of ["estimates", "leads", "jobs", "visits", "tasks", "notices", "activities", "docOpens", "leadOpens", "attentionSnoozes"]) raw.db[k] = [];
  client.phone = client.phone || "(626) 555-0101";
  await h.seed(KEY, raw);

  await h.go(`/invoice/${inv.id}`);
  await p.evaluate(() => { window.open = () => null; });
  // not overdue — «Напомнить» is in «⋯»; the window of the reminder, then SMS
  await tid("invoice-screen-more").getByRole("button").first().click();
  await tid("menu-items").getByText("Напомнить", { exact: true }).click();
  await tid("remind-text").waitFor({ timeout: 5000 });
  await h.sheet().getByRole("button", { name: /SMS/ }).click();
  await until((k) => (JSON.parse(localStorage.getItem(k)).db.docOpens ?? []).length === 1);
  h.expect((await reminders(inv.id)).length === 0, "С26: nothing is logged by the opening");

  await h.go("/today");
  const card = () => tid("today-queue-card");
  await card().getByText("Отправили SMS?").waitFor({ timeout: 8000 });
  await h.shot("asks-remind");

  await card().getByTestId("home-main-verb").click();
  await until((k) => JSON.parse(localStorage.getItem(k)).db.activities.some((a) => a.meta?.reminder === "1"));
  const opened = (await db()).docOpens[0];
  h.expect((await reminders(inv.id))[0].at === opened.openedAt, "С27: the reminder has the opening's time");
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").last().click();
  await card().getByText("Отправили SMS?").waitFor({ timeout: 8000 });

  await tid("home-ask-second").click();
  await tid("triage-later-tomorrow").click();
  await until((k) => (JSON.parse(localStorage.getItem(k)).db.attentionSnoozes ?? []).length === 1);
  await p.getByText("Отправили SMS?").locator("visible=true").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  h.expect((await p.getByText("Отправили SMS?").locator("visible=true").count()) === 0, "С30: «Позже» — the card is gone");
};
