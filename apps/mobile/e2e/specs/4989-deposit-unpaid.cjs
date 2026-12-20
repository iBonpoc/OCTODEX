/**
 * e2e 4989 — #4989 п.3 (founder 20.12): an estimate asking a deposit, sent, the deposit unpaid by the end of that day → from the next day
 * of the company it is red in «Требует действия»: «{клиент}: депозит не оплачен — свяжитесь». The day it is sent — not yet.
 * The demo: e6 was sent yesterday with a deposit, unpaid (the runner's clock — noon of the company's day; also E2E_NOW 00:20 LA).
 */
const DB_KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  await h.go("/triage");
  await h.expectText(/смета с депозитом без ответа — свяжитесь/i, "the next day: the deposit's line is in «Требует действия» (unsigned — «без ответа»)");
  // «Позвонить» is the row's phone (the estimate's client), one place — no second verb button, never «Напомнить»
  const call = p.getByTestId(/^triage-call-dep-/).locator("visible=true").first();
  await call.waitFor({ timeout: 5000 });
  h.expect(/Позвонить/.test((await call.getAttribute("aria-label")) ?? ""), "the deposit's line: «Позвонить»");
  h.expect((await p.getByTestId(/^triage-verb-dep-/).count()) === 0, "no second «Позвонить» button beside the phone");
  await call.scrollIntoViewIfNeeded();
  await h.shot("deposit");
  // the same estimate sent today — not yet (the client has the day to pay)
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const e = raw.db.estimates.find((x) => x.status === "sent" && x.depositCents > 0 && !x.depositPaidAt);
  h.expect(!!e, "the demo has a sent estimate with an unpaid deposit");
  for (const x of raw.db.estimates) if (x.depositCents > 0 && !x.depositPaidAt) x.sentAt = new Date().toISOString();
  await h.seed(DB_KEY, raw);
  await h.go("/triage");
  await p.getByTestId(/^triage-top-/).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(!/с депозитом без ответа/i.test(await p.locator("body").innerText()), "the day it is sent: no deposit line yet");
};
