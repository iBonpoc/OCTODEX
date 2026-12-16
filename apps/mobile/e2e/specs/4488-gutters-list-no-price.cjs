/**
 * e2e — «Без цены», не «$0.00», на вкладке Gutters (#4469; #4461 — проход основателя 16.12; правило 31, DS §8 «Строки без цены»). Every view.
 * С1: a lead → «Замер gutter» → a run → «Готово»: the estimate comes by itself with no prices (the demo's price list has no gutter items);
 *     the measurement's row on the Gutters tab says «Без цены», never «$0.00».
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, savedOnce, freeLead, enableGutters, openView } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  await h.go("/today");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  const lead = freeLead(await db());
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  await waitFor(async () => ((await db()).estimates || []).some((e) => e.leadId === lead.id), "the estimate came by itself");
  await h.go("/module/gutters/list");
  await tid(`measurement-${mid}`).waitFor({ timeout: 8000 });
  const row = (await tid(`measurement-${mid}`).innerText()).replace(/ /g, " ");
  h.expect(/Без цены/.test(row) && !/\$0\.00/.test(row), `С1: the row says «Без цены», not «$0.00» («${row.replace(/\n/g, " | ")}»)`);
  await h.shot("row-no-price");
};
