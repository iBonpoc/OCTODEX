/**
 * e2e 5632 — «Требует действия» and the lead: the same step about the same estimate. Every view; by testID.
 * Demo lead l5 (Linda Alvarez), estimate EST-0006 went out 5 days ago:
 * - a new estimate made after it: the card says «Новая смета EST-0099 · $…», the bar «… · не отправлена», «Отправить смету» opens it;
 * - still waiting: the card says «EST-0006 · отправлена …», the bar «EST-0006 · нет ответа 5 дней» and «Напомнить»;
 * - changed after the send and not sent: «Отправить снова», never «Напомнить» (the client cannot sign it).
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const flat = (s) => s.replace(/\s+/g, " ").trim();

  const seed = async (kind) => {
    await h.go("/today");
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const db = raw.db;
    const ago = new Date(Date.parse(await p.evaluate(() => new Date().toISOString())) - 5 * 864e5).toISOString();
    const a = db.estimates.find((e) => e.id === "e6");
    Object.assign(a, kind === "wait" ? { status: "sent", sentAt: ago, savedAt: ago, depositCents: 0, validUntil: undefined } : { status: "draft", sentAt: undefined, lastSentAt: ago, savedAt: ago });
    a.doc.savedAt = ago;
    db.estimates = [a, ...(kind === "new" ? [{ ...a, id: "e-new", number: "EST-0099", lastSentAt: undefined, token: undefined, savedAt: new Date(Date.parse(ago) + 864e5).toISOString() }] : [])];
    db.leads = db.leads.filter((l) => l.id === "l5");
    for (const k of ["jobs", "visits", "invoices", "tasks", "notices", "priceRecalc", "creditNotes", "cancelledVisits", "activities"]) db[k] = [];
    await h.seed(KEY, raw);
    await h.go("/today");
    await tid("today-queue-card").waitFor({ timeout: 8000 });
    return flat(await tid("today-queue-card").innerText());
  };
  /** the lead's own line and button (the bar on a phone, «Сейчас» on the wider screens) */
  const leadSays = async () => {
    await p.waitForURL(/\/lead\/l5/, { timeout: 5000 });
    const where = p.locator('[data-testid="lead-now"], [data-testid="lead-bar"]').locator("visible=true").first();
    await where.waitFor({ timeout: 8000 });
    return flat(await where.innerText());
  };

  let card = await seed("new");
  h.expect(/Новая смета EST-0099 · \$[\d,.]+/i.test(card), `the card names the new estimate and its sum (${card})`);
  await h.shot("new-home");
  await tid("home-main-verb").click();
  let lead = await leadSays();
  h.expect(/EST-0099 · \$[\d,.]+ · не отправлена/i.test(lead), `the bar says the same estimate (${lead})`);
  h.expect((await vis("lead-next-remind").count()) === 0, "no «Напомнить» over a new estimate");
  await h.shot("new-lead");
  await tid("lead-next-send").click();
  await p.waitForURL(/\/estimate\/e-new\?send=1/, { timeout: 5000 });

  // waiting on a sent one: the Home has the estimate's card («Напомнить» opens its send), the lead says the same estimate
  card = await seed("wait");
  h.expect(/EST-0006 · отправлена .+/i.test(card), `the card names the estimate and the day (${card})`);
  await h.shot("wait-home");
  await h.go("/lead/l5");
  lead = await leadSays();
  h.expect(/EST-0006 · нет ответа 5 дней/i.test(lead), `the bar: the same estimate and the silence (${lead})`);
  await tid("lead-next-remind").waitFor({ timeout: 3000 });
  await h.shot("wait-lead");

  card = await seed("changed");
  h.expect(/Изменена, не отправлена/i.test(card) && /EST-0006 · отправлена/i.test(card), `the card says it was changed (${card})`);
  await h.shot("changed-home");
  await tid("home-main-verb").click();
  lead = await leadSays();
  h.expect(/EST-0006 · изменена, не отправлена/i.test(lead), `the bar says the same (${lead})`);
  h.expect(/Отправить снова/i.test(flat(await tid("lead-next-send").innerText())) && (await vis("lead-next-remind").count()) === 0, "«Отправить снова», not «Напомнить»");
  await h.shot("changed-lead");
};
