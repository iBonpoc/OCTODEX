/**
 * e2e 5143 (#5124) — «Требует действия» of the office's Home, every view:
 * - the phone and the tablet: one card, «1 из N · дальше <имя>», the arrows go one by one and stop at the ends (no loop);
 *   the desktop: the first card and up to four more as rows, no arrows;
 * - «Все N» is the number «Разбор» counts;
 * - one item — no arrows and no counter; none — no block, the next visit stands there;
 * - «Напомнить» on a silent estimate opens the sending itself (no «sent» without it).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const desktop = h.layout.width >= 1280;
  const card = async () => (await tid("today-queue-card").innerText()).replace(/\n/g, " | ");

  await h.go("/today");
  await tid("today-queue-card").waitFor({ timeout: 8000 });
  const n = Number((await tid("home-attention-all").innerText()).match(/\d+/)?.[0]);
  h.expect(n >= 3, `the demo has several items (${n})`);
  const first = await card();
  if (desktop) {
    h.expect((await vis("today-queue-next").count()) === 0 && (await vis("today-queue-count").count()) === 0, "desktop: no paging");
    const rows = await p.locator('[data-testid^="queue-row-"]:not([data-testid^="queue-row-verb-"])').locator("visible=true").count();
    h.expect(rows === Math.min(4, n - 1), `desktop: ${Math.min(4, n - 1)} rows under the card (${rows})`);
  } else {
    h.expect(new RegExp(`^1 из ${n} · дальше \\S+`).test(await tid("today-queue-count").innerText()), "the counter names the next one");
    h.expect((await vis("today-queue-prev").count()) === 0, "first: no «previous»");
    await tid("today-queue-next").click();
    h.expect((await tid("today-queue-count").innerText()).startsWith(`2 из ${n}`), "the arrow goes to the second");
    h.expect((await card()) !== first, "another card");
    await tid("today-queue-prev").click();
    h.expect((await card()) === first, "back to the first");
    for (let i = 0; i < n + 1; i++) if (await vis("today-queue-next").count()) await tid("today-queue-next").click();
    h.expect((await tid("today-queue-count").innerText()) === `${n} из ${n}`, "the end: no loop, nothing «next»");
  }
  await h.shot("queue");
  await tid("home-attention-all").click();
  await p.waitForURL(/\/triage/);
  await h.expectText(new RegExp(`1 из ${n}(?!\\d)`), "the same number on «Разбор»");

  // the demo's records cut down to the case at hand (h.seed writes from a page without the app)
  const seed = async (change) => {
    const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    for (const k of ["jobs", "visits", "invoices", "tasks", "notices", "priceRecalc", "creditNotes", "cancelledVisits"]) raw.db[k] = [];
    change(raw.db);
    await h.seed("octo.db.v5", raw);
    await h.go("/today");
  };
  const all = await h.db();
  h.expect(all.leads.some((l) => l.status === "new") && all.estimates.some((e) => e.status === "sent"), "the demo has a new lead and a sent estimate");

  // one item: a silent estimate sent ten days ago
  const ago = new Date(Date.parse(await p.evaluate(() => new Date().toISOString())) - 10 * 864e5).toISOString();
  await seed((db) => {
    const e = db.estimates.find((x) => x.status === "sent");
    db.leads = [];
    db.activities = [];
    db.estimates = [{ ...e, sentAt: ago, lastSentAt: ago, depositCents: 0, validUntil: undefined, leadId: undefined }];
  });
  await tid("today-queue-card").waitFor({ timeout: 8000 });
  h.expect((await vis("today-queue-next").count()) === 0 && (await vis("today-queue-count").count()) === 0, "one item: no arrows, no counter");
  const before = (await h.db()).activities.length;
  await tid("home-main-verb").click();
  await p.waitForURL(/\/estimate\/[^?]+\?send=1/, { timeout: 5000 });
  await h.expectText(/Скопировать ссылку/, "«Напомнить» opens the sending");
  h.expect((await h.db()).activities.length === before, "nothing is logged before something is sent");

  // none: no block, the next visit's place
  await seed((db) => {
    db.leads = [];
    db.estimates = [];
  });
  // the desktop with no visits says it in the crews' column alone
  await tid(desktop ? "crew-none" : "today-next").waitFor({ timeout: 8000 });
  h.expect((await vis("today-attention").count()) === 0, "no items: no «Требует действия»");
  await h.shot("empty");
};
