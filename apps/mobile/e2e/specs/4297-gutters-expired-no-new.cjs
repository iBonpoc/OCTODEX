/**
 * e2e 4297 — after the Gutters trial nothing new is started on its tab (crm-review of #2166: the canvas opened, nothing was saved — the
 * master's drawing lost, rule 6). Every view.
 * - in the trial: «＋» in the header and «Новый замер» on the empty list;
 * - the trial ran out (the stored row as the founder's phone had it): the banner «Пробный период закончился» with its one action; no «＋»
 *   in the header, no «Новый замер» and no «всё сохраняется само» on the empty list; «⋯» (settings, prices) stays.
 * The stored state is changed on a page where the app does not run (h.seed); waits on what it checks, by testID.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // in the trial: both ways to start
  await h.go("/module/gutters/list");
  await tid("measurements-empty").waitFor({ timeout: 8000 });
  await tid("measurements-new").waitFor({ timeout: 5000 });
  await tid("measurements-empty-new").waitFor({ timeout: 5000 });
  h.expect((await tid("measurements-expired").count()) === 0, "in the trial: no banner");

  // the trial ran out a week ago, no payment
  await h.seed("e2e.4297.left", 1);
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = raw.db.company.modules.gutters;
  g.trialEndsAt = new Date(Date.now() - 7 * 86_400_000).toISOString();
  g.unlimited = false;
  delete g.paidUntil;
  await h.seed(KEY, raw);

  await h.go("/module/gutters/list");
  await tid("measurements-expired").waitFor({ timeout: 8000 });
  await tid("measurements-empty").waitFor({ timeout: 5000 });
  await tid("measurements-more").waitFor({ timeout: 5000 });
  h.expect((await tid("measurements-new").count()) === 0, "the trial is over: no «＋» in the header (nothing would be saved)");
  h.expect((await tid("measurements-empty-new").count()) === 0, "the trial is over: no «Новый замер» on the empty list");
  const empty = await tid("measurements-empty").innerText();
  h.expect(!/сохраняется само/.test(empty), `no «всё сохраняется само» after the trial (${empty})`);
  h.expect((await tid("measurements-expired").getByRole("button").count()) === 1, "the banner holds the one action (rule 34)");
  await h.shot("expired-empty");
};
