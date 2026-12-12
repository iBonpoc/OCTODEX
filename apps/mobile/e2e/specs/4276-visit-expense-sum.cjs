/**
 * e2e 4276 — the technician sees no company money on a visit (crm review of #4275): the job's last expense on the visit
 * V1 («Материалы · ABC Supply») shows its sum to the office, and to a technician only when the receipt is his own
 * (spec 53 §484 «свой чек»). The demo's receipt is a crew member's (Ivan), not the owner's: the owner switched to the
 * technician's view sees the row without «$884». Every view. Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const row = () => p.getByTestId("visit-expense").locator("visible=true").first();
  const text = async () => (await row().innerText()).replace(/\s+/g, " ");

  // the office: the sum is there
  await h.go("/visit/v1");
  await row().waitFor({ timeout: 8000 });
  h.expect(/ABC Supply/.test(await text()), `the job's expense on the visit (${await text()})`);
  h.expect(/\$884/.test(await text()), `the director sees its sum (${await text()})`);

  // the technician: another person's receipt — no sum
  await h.seed("octo.role.v1", "tech");
  await h.go("/visit/v1");
  await row().waitFor({ timeout: 8000 });
  h.expect(/ABC Supply/.test(await text()), `the technician sees the expense (${await text()})`);
  h.expect(!/\$\s?\d/.test(await text()), `…without its sum (${await text()})`);
  await h.shot("tech");

  // his own receipt — with its sum
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.expenses = raw.db.expenses.map((x) => (x.id === "x2" ? { ...x, memberId: raw.db.me } : x));
  await h.seed("octo.db.v5", raw);
  await h.go("/visit/v1");
  await row().waitFor({ timeout: 8000 });
  h.expect(/\$884/.test(await text()), `the technician's own receipt has its sum (${await text()})`);
};
