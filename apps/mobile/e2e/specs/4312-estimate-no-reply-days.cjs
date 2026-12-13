/**
 * e2e 4312 — «Сметы без ответа» (#2802, спека 68 В8, С8/С9), the director, every view, by testID:
 * - a sent estimate quiet for 2 days: no «Без ответа» on its row (the company's remindDays is 3);
 * - quiet for 4 days: «Без ответа 4 дн» on the row;
 * - reminded yesterday (activity {reminder:"1", estimateId}, as the invoice's): the count starts again — no sign the day after.
 * Days from noon (the clock), the row found by its testID and read when it shows.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/estimates");
  const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  const e = raw.db.estimates.find((x) => x.status === "sent" && raw.db.customers.some((c) => c.id === x.customerId));
  h.expect(!!e, "the demo has a sent estimate");
  const DAY = 86_400_000;
  const now = await p.evaluate(() => Date.now());
  const ago = (d) => new Date(now - d * DAY).toISOString();
  const rowText = async () => {
    const row = p.getByTestId(`est-row-${e.id}`).locator("visible=true").first();
    await row.waitFor({ timeout: 8000 });
    await row.scrollIntoViewIfNeeded();
    return (await row.innerText()).replace(/\s+/g, " ");
  };
  const seedWith = async (sentDaysAgo, remindedDaysAgo) => {
    const r = JSON.parse(JSON.stringify(raw));
    r.db.estimates = r.db.estimates.map((x) => (x.id === e.id ? { ...x, sentAt: ago(sentDaysAgo), validUntil: undefined, lastSentAt: undefined } : x));
    r.db.activities = r.db.activities.filter((a) => !(a.meta && a.meta.estimateId === e.id && a.meta.reminder === "1"));
    if (remindedDaysAgo != null)
      r.db.activities.unshift({ id: "a-e2e-4312", subjectType: "customer", subjectId: e.customerId, kind: "sms", direction: "out", meta: { reminder: "1", estimateId: e.id }, at: ago(remindedDaysAgo), actorId: r.db.me });
    await h.seed("octo.db.v5", r);
    await h.go("/estimates");
  };

  await seedWith(2);
  const fresh = await rowText();
  h.expect(!/Без ответа/.test(fresh), `sent 2 days ago: no «Без ответа» yet — the company's 3 days (${fresh})`);

  await seedWith(4);
  const quiet = await rowText();
  h.expect(/Без ответа 4 дн/.test(quiet), `sent 4 days ago: «Без ответа 4 дн» (${quiet})`);
  await h.shot("no-reply");

  await seedWith(10, 1);
  const reminded = await rowText();
  h.expect(!/Без ответа/.test(reminded), `reminded yesterday: the count starts again, no sign (${reminded})`);
};
