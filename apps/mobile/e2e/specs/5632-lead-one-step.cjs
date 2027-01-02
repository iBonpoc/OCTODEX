/**
 * e2e 5632 — «Требует действия» → «Открыть» → the lead: the same step about the same estimate. Every view; by testID.
 * Demo lead l5 (Linda Alvarez): estimate А went out 5 days ago and is a draft again.
 * - with a new estimate Б made after it: the card and the bar name Б, the bar's button is «Отправить смету» and opens Б;
 * - without Б: the card and the bar say «Смета EST-0006 · отправлена … · нет ответа 5 дн.», the button is «Напомнить».
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const flat = (s) => s.replace(/\s+/g, " ").trim();

  const seed = async (withNew) => {
    await h.go("/today");
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const db = raw.db;
    const ago = new Date(Date.parse(await p.evaluate(() => new Date().toISOString())) - 5 * 864e5).toISOString();
    const a = db.estimates.find((e) => e.id === "e6");
    Object.assign(a, { status: "draft", sentAt: undefined, lastSentAt: ago, savedAt: ago });
    a.doc.savedAt = ago;
    db.estimates = [a, ...(withNew ? [{ ...a, id: "e-new", number: "EST-0099", lastSentAt: undefined, token: undefined, savedAt: new Date(Date.parse(ago) + 864e5).toISOString() }] : [])];
    db.leads = db.leads.filter((l) => l.id === "l5");
    for (const k of ["jobs", "visits", "invoices", "tasks", "notices", "priceRecalc", "creditNotes", "cancelledVisits", "activities"]) db[k] = [];
    await h.seed(KEY, raw);
    await h.go("/today");
    await tid("today-queue-card").waitFor({ timeout: 8000 });
  };
  /** the card of «Требует действия», then «Открыть»: the card's line and the lead's own line and button */
  const through = async (shot) => {
    const card = flat(await tid("today-queue-card").innerText());
    await h.shot(`${shot}-home`);
    await tid("home-main-verb").click();
    await p.waitForURL(/\/lead\/l5/, { timeout: 5000 });
    const where = p.locator('[data-testid="lead-now"], [data-testid="lead-bar"]').locator("visible=true").first();
    await where.waitFor({ timeout: 8000 });
    await h.shot(`${shot}-lead`);
    return { card, lead: flat(await where.innerText()) };
  };

  await seed(true);
  const send = await through("new");
  const sendLine = send.card.match(/Новая смета EST-0099 · \$[\d,]+ · ещё не у клиента/i)?.[0];
  h.expect(!!sendLine, `the card names the new estimate and its sum (${send.card})`);
  h.expect(!!sendLine && send.lead.toLowerCase().includes(sendLine.toLowerCase()), `the lead says the same line (${send.lead})`);
  h.expect((await vis("lead-next-remind").count()) === 0, "no «Напомнить» over a new estimate");
  await tid("lead-next-send").click();
  await p.waitForURL(/\/estimate\/e-new\?send=1/, { timeout: 5000 });

  await seed(false);
  const remind = await through("wait");
  const line = /Смета EST-0006 · отправлена .+ · нет ответа 5 дн\./i;
  const said = remind.card.match(line)?.[0];
  h.expect(!!said, `the card names the estimate and why (${remind.card})`);
  h.expect(!!said && remind.lead.toLowerCase().includes(said.toLowerCase()), `the lead says the same line (${remind.lead})`);
  await tid("lead-next-remind").waitFor({ timeout: 3000 });
  h.expect((await vis("lead-next-send").count()) === 0, "nothing new to send: «Напомнить»");
};
