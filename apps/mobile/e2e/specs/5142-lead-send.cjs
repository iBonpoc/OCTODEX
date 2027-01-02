/**
 * e2e 5142 — a lead never says «отправлено» when the SMS only opened, or did not open (#5142):
 * A) «Ответить»: the SMS does not open — the sheet stays with the reason and «Копировать текст», nothing is logged;
 * B) it opens — «проверьте, что ушло», never «отправлен»;
 * C) «Напомнить про смету» opens the same window first: closed, not opened or only opened — nothing is marked (#5646).
 */
const DB_KEY = "octo.db.v5";
const L = "l5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const lead = () => p.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).db.leads.find((l) => l.id === id), [DB_KEY, L]);
  const open = (works) => p.evaluate((ok) => { window.__opened = []; window.open = (u) => { if (!ok) throw new Error("no app"); window.__opened.push(String(u)); return null; }; }, works);
  const screen = () => p.locator("body").innerText();

  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, DB_KEY, { timeout: 8000 });
  const now = await p.evaluate(() => Date.now());
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const ago = new Date(now - 4 * 86400000).toISOString();
  // no visit today: the step is «Напомнить»
  raw.db.visits = raw.db.visits.filter((v) => v.leadId !== L && v.propertyId !== "p3" && v.jobId !== "j3");
  for (const e of raw.db.estimates) if (e.leadId === L) Object.assign(e, { status: "sent", sentAt: ago, savedAt: ago });
  Object.assign(raw.db.leads.find((l) => l.id === L), { remindedAt: undefined, askAgainAt: undefined, receivedAt: ago, lastActivityAt: ago });
  await h.seed(DB_KEY, raw);

  // C) «Напомнить про смету»: a window first
  await h.go(`/lead/${L}`);
  await tid("lead-next-remind").waitFor({ timeout: 8000 });
  await open(false);
  await tid("lead-next-remind").click();
  await tid("lead-reply").waitFor({ timeout: 5000 });
  await tid("lead-reply-send").click();
  await tid("lead-reply-failed").waitFor({ timeout: 5000 });
  h.expect(!/отправлен/i.test(await tid("lead-reply").innerText()), "nothing «sent» when the SMS did not open");
  h.expect(!/Напоминание отправлено/.test(await screen()), "no «Напоминание отправлено»"); // i18n-old: ok
  h.expect(!(await lead()).remindedAt, "not marked as reminded");
  h.expect(/Копировать текст/.test(await tid("lead-reply-failed").innerText()), "the next step: «Копировать текст»");
  await h.shot("failed");

  await open(true);
  await tid("lead-reply-send").click();
  await p.getByText("проверьте, что ушло").first().waitFor({ timeout: 5000 });
  h.expect(/sms:/.test(await p.evaluate(() => window.__opened.join(" "))), "the SMS opened");
  h.expect(!/Напоминание отправлено|Ответ отправлен/.test(await screen()), "never «sent»"); // i18n-old: ok
  // #5646: opened is not sent — the opening keeps that it was a reminder, nothing is marked until it is confirmed
  await p.waitForFunction(([k, id]) => (JSON.parse(localStorage.getItem(k)).db.leadOpens ?? []).some((o) => o.leadId === id && o.remind), [DB_KEY, L], { timeout: 5000 });
  h.expect(!(await lead()).remindedAt, "not marked as reminded by the opening alone");
  await h.shot("opened");

  // A) + B) «Ответить»
  await h.go(`/lead/${L}`);
  await tid("lead-sms").or(tid("lead-sms")).first().waitFor({ timeout: 8000 });
  await open(false);
  await tid("lead-sms").click();
  await tid("lead-reply-send").click();
  await tid("lead-reply-failed").waitFor({ timeout: 5000 });
  h.expect(!/Ответ отправлен/.test(await screen()), "no «Ответ отправлен»");
  await open(true);
  // a double tap opens and logs once
  await tid("lead-reply-send").locator('[role="button"]').first().evaluate((b) => { b.click(); b.click(); });
  await p.getByText("проверьте, что ушло").first().waitFor({ timeout: 5000 });
  h.expect((await p.evaluate(() => window.__opened.length)) === 1, "opened once");
  h.expect(!/Ответ отправлен/.test(await screen()), "still not «sent»");
};
