const { dueKey, todayKey } = require("../companyTime.cjs");
/**
 * #3232 (two outside UX audits, founder 01.12: «исправляй»): Spanish says its own words on «Inicio».
 * - the «Deben» row counts the overdue invoices in Spanish number: «1 vencida» (was «1 vencidas»), «2 vencidas»;
 * - nothing on the screen is left in English («checklist»).
 * One overdue invoice of our own: the rest of the debts are moved to the future, no reliance on the demo's dates.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const today = todayKey();
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const owed = raw.db.invoices.filter((i) => i.totalCents - i.paidCents > 0);
  h.expect(owed.length >= 2, `the demo has at least two debts (${owed.length})`);
  // the first owed is overdue (due a week ago), every other one is due next year
  const ago = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const later = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  raw.db.invoices = raw.db.invoices.map((i) => (i.totalCents - i.paidCents > 0 ? { ...i, dueDate: i.id === owed[0].id ? ago : later } : i));
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "director");
  await h.seed("octo.lang.v1", "es");
  await h.go("/today");
  await tid("money-owed").waitFor({ timeout: 8000 });
  const db = await h.db();
  const late = db.invoices.filter((i) => i.totalCents - i.paidCents > 0 && dueKey(i.dueDate) < today);
  h.expect(late.length === 1, `one overdue invoice (${late.length})`);
  const tile = (await tid("money-owed").innerText()).replace(/\n/g, " | ");
  h.expect(/(^|\D)1 vencida(?!s)/.test(tile), `«1 vencida», not «1 vencidas»: ${tile}`);
  h.expect(!/checklist/i.test(await h.text()), "no English «checklist» on the Spanish screen");
  await h.shot("es-one-overdue");
};
