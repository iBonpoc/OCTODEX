/**
 * e2e 4334 — spec 33 П23.19 С5–С7 (the settings): the joints' fasteners (#4334, founder 13.12: «саморезы вместо заклёпок; окрашенные
 * заклёпки и окрашенные саморезы — разные позиции; ~20 на downspout»). Every view.
 * - «Настройки» → «Расходники»: «Стыки downspout и gutter» — «Саморезы» by default, «Саморезов на downspout» 20, «Саморезы и заклёпки
 *   стыков — в смете» on;
 * - «Заклёпки»: the count row goes, the company's settings keep `dsJoin: rivet`; the estimate switch off — kept.
 * Finds things by testID and the store; waits on what it checks.
 */
const { openSetPage, setPick, setShown, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const use = async () => (await h.db())?.company?.modules?.gutters?.settings?.use ?? {};

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await openSetPage(h, "estimate");
  await tid("gset-use-dsJoin").waitFor({ timeout: 8000 });
  await tid("gset-use-dsJoin").scrollIntoViewIfNeeded();
  h.expect(/Саморезы/.test(await setShown(p, "gset-use-dsJoin")), "screws by default");
  h.expect(/20/.test(await tid("gset-use-dsScrewsPerDs").innerText()), "20 a downspout by default");
  h.expect((await tid("gset-use-joinInEstimate").getByRole("switch").getAttribute("aria-checked")) === "true", "in the estimate by default");
  await h.shot("join");

  await setPick(p, "gset-use-dsJoin", "rivet"); // «Заклёпки»
  await waitFor(async () => (await use()).dsJoin === "rivet", "«Заклёпки» kept");
  await waitFor(async () => (await p.getByTestId("gset-use-dsScrewsPerDs").locator("visible=true").count()) === 0, "no screw count on rivets");
  await tid("gset-use-joinInEstimate").getByRole("switch").click();
  await waitFor(async () => (await use()).joinInEstimate === false, "«в смете» off kept");
};
