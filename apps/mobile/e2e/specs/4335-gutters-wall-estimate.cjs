/**
 * e2e 4335 — spec 33 П23.18 С4–С6 (the setting): the downspout's wall screws and anchors in the client's estimate (#4335, founder 13.12:
 * «шурупы тоже в смету отдельной строкой, клиент пусть видит»; «стены по умолчанию — штукатурка: пластиковый дюбель»). Every view.
 * - «Настройки» → «Расходники»: «Шурупы и дюбели крепежа downspout к стене — в смете» is on by default; the anchor is «Пластиковый дюбель»;
 * - off: the company's settings keep `wallInEstimate: false`; on again — true.
 * Finds things by testID and the store; waits on what it checks.
 */
const { openSetPage, setShown, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const stored = async () => ((await h.db())?.company?.modules?.gutters?.settings?.use ?? {}).wallInEstimate;
  const sw = () => tid("gset-use-wallInEstimate").getByRole("switch");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await openSetPage(h, "estimate");
  await tid("gset-use-wallInEstimate").waitFor({ timeout: 8000 });
  await tid("gset-use-wallInEstimate").scrollIntoViewIfNeeded();
  h.expect((await sw().getAttribute("aria-checked")) === "true", "on by default");
  await h.shot("wall");

  await sw().click();
  await waitFor(async () => (await stored()) === false, "off is kept in the company's settings");
  await sw().click();
  await waitFor(async () => (await stored()) === true, "on again");
  // #4463: the fasteners are on «Дополнительно»
  await openSetPage(h, "more");
  h.expect(/Пластиковый дюбель/.test(await setShown(p, "gset-use-anchor")), "the plastic anchor by default");
};
