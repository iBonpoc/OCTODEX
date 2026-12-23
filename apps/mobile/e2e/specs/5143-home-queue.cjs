/**
 * e2e 5143 (#5124) — «Требует действия» of the office's Home, every view:
 * - the phone and the tablet: a strip of low cards paged sideways, the next card's edge shows; no arrows, no «1 из N»;
 *   at most four cards, then the «Все N» tile; the desktop: three side by side;
 * - «Все N» is the number «Разбор» counts, the urgent ones are counted beside it;
 * - one item — a card the whole width; none — no block, the next visit stands there;
 * - «Напомнить» on a silent estimate opens the sending itself (no «sent» without it).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const desktop = h.layout.width >= 1280;

  await h.go("/today");
  await tid("today-queue-card").waitFor({ timeout: 8000 });
  const head = await tid("home-attention-all").innerText();
  const n = Number(head.match(/\d+/)?.[0]);
  h.expect(n > 4, `the demo has more items than the strip holds (${n})`);
  h.expect(/срочных \d/.test(head), `the head counts the urgent ones (${head})`);
  h.expect((await vis("today-queue-next").count()) === 0 && (await vis("today-queue-count").count()) === 0, "no arrows, no counter");
  const cards = vis("today-queue-card");
  h.expect((await cards.count()) === (desktop ? 3 : 4), `cards: ${await cards.count()}`);
  const a = await cards.nth(0).boundingBox();
  const b = await cards.nth(1).boundingBox();
  h.expect(Math.abs(a.y - b.y) < 1 && b.x > a.x + a.width, "the cards stand side by side");
  if (!desktop) {
    const third = await cards.nth(2).boundingBox();
    const edge = h.layout.width < 600 ? b.x : third.x;
    h.expect(edge < h.layout.width && h.layout.width - edge > 20, `the next card's edge shows (${h.layout.width - edge})`);
    await tid("today-queue-strip").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    await tid("today-queue-more").waitFor({ timeout: 4000 });
  }
  // one left line in a crew's row: the name, the mark, the verb
  const row = vis("crew-row").filter({ has: p.getByTestId("home-next-en-route") });
  const verbed = (await row.count()) ? row.first() : null;
  if (!desktop && h.layout.width < 600 && verbed) {
    const x = async (l) => (await l.boundingBox()).x;
    const nameX = await x(verbed.getByText("Sarah Mitchell").first());
    h.expect(Math.abs((await x(tid("home-next-en-route"))) - nameX) < 2, "the verb starts where the name does");
  }
  await h.shot("queue");
  await tid("home-attention-all").click();
  await p.waitForURL(/\/triage/);
  await h.expectText(new RegExp(`1 из ${n}(?!\\d)`), "the same number on «Разбор»");

  // the card itself opens the record, the button beside it is its own
  await h.go("/today");
  await tid("today-queue-card-open").click({ position: { x: 20, y: 12 } });
  await p.waitForURL((u) => !/\/today/.test(String(u)), { timeout: 5000 });

  // the demo's records cut down to the case at hand (h.seed writes from a page without the app)
  const seed = async (change) => {
    await h.go("/today");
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
  h.expect((await vis("today-queue-card").count()) === 1 && (await vis("today-queue-strip").count()) === 0, "one item: one card, no strip");
  h.expect((await vis("home-attention-all").count()) === 0, "one item: no «Все 1» link");
  const only = await tid("today-queue-card").boundingBox();
  const block = await tid("today-attention").boundingBox();
  h.expect(Math.abs(only.width - block.width) < 2, `one item: the whole width (${only.width} / ${block.width})`);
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
