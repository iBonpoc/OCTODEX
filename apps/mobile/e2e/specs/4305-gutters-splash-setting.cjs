/**
 * e2e 4305 — spec 33 П23.15 С8 (the setting that makes it): «Splash guard: из катушки / покупной» in Settings → Gutters (#4305, founder 13.12: «splash guard делаем из катушки — 2,5
 * фута на штуку; кто-то покупает готовый»). Every view.
 * - by default «Из катушки» with «Катушки на штуку» 30″; the hint says only the supplier's order changes;
 * - «Покупной»: the length row goes, the company's settings keep `splashCoil: false`; back to «Из катушки» — 30″ again.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const stored = async () => ((await h.db())?.company?.modules?.gutters?.settings?.rules ?? {}).splashCoil;

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/settings");
  await tid("gset-rule-splashCoil").waitFor({ timeout: 8000 });
  await tid("gset-rule-splashCoil").scrollIntoViewIfNeeded();
  h.expect((await tid("gset-rule-splashCoil").locator('[aria-checked="true"]').innerText()).trim() === "Из катушки", "by default «Из катушки»");
  h.expect(/30/.test(await tid("gset-rule-splashCoilIn").innerText()), `30″ a piece by default (${(await tid("gset-rule-splashCoilIn").innerText()).replace(/\s+/g, " ")})`);
  h.expect(/В смете клиенту splash guard — штукой/.test(await p.locator("body").innerText()), "the hint: the client's estimate keeps the piece");
  await h.shot("coil");

  await tid("gset-rule-splashCoil").getByRole("radio", { name: "Покупной", exact: true }).click();
  await waitFor(async () => (await stored()) === false, "«Покупной» is kept in the company's settings");
  await waitFor(async () => (await p.getByTestId("gset-rule-splashCoilIn").locator("visible=true").count()) === 0, "no length row for a bought one");
  await tid("gset-rule-splashCoil").getByRole("radio", { name: "Из катушки", exact: true }).click();
  await waitFor(async () => (await stored()) === true, "«Из катушки» again");
  await tid("gset-rule-splashCoilIn").waitFor({ timeout: 3000 });
};
