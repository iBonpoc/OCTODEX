/**
 * e2e 5149 — a downspout the program adds to a line that was there is said (#5149, #5159). Every view.
 * A gutter drawn: its downspout comes with it, nothing is said; its length typed 60′: «Downspout стало 2 · Вернуть»; «Вернуть» — one again, the
 * typed 60′ stays.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.autoDs = true; // about the downspouts the program puts

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the elements of this drawing: not the ones of the module's own example */
  let had = [];
  const ids = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).map((x) => x.id), KEY);
  const until = (ds, lengthIn) => p.waitForFunction(([k, n, L, old]) => {
    const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((x) => !x.deletedAt && !old.includes(x.id));
    return e.filter((x) => x.kind === "downspout").length === n && (L === null || e.some((x) => x.kind === "run" && x.geom?.lengthIn === L));
  }, [KEY, ds, lengthIn, had], { timeout: 8000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  had = await ids();
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42, x0 = b.x + b.width * 0.08, x1 = b.x + b.width * 0.4;
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y);
  await p.mouse.up();
  await tid("quick-length").waitFor({ timeout: 5000 });
  await until(1, null).catch(() => h.expect(false, "one downspout with the line"));
  h.expect((await tid("toast-text").filter({ hasText: "Downspout стало" }).count()) === 0, "a line just drawn: nothing is said of its downspout");
  await tid("quick-length-ft").locator("input").fill("60");
  await tid("quick-length-apply").click();
  await until(2, 720).catch(() => h.expect(false, 'two downspouts at 60′'));
  const toast = tid("toast-text").filter({ hasText: "Downspout стало 2" });
  await toast.waitFor({ timeout: 5000 });
  h.expect((await toast.count()) === 1, "one toast says the number");
  await h.shot("more-ds");
  await tid("toast").getByRole("button", { name: "Вернуть" }).first().click();
  await until(1, 720);
  h.expect(true, "«Вернуть»: one downspout, the typed 60′ stays");
};
