/**
 * e2e 4178 — «Заменить образцы ценами прайса» (#4178, spec 33 П23.17). Every view.
 * - a company whose Gutters items are still samples (made before the founder's list): «Цены» says how many the list prices,
 *   with «Заменить образцы»;
 * - one press: the default gutter takes the list's cost ($1.68), the tax 10.25 % on top (#5482), its own markup, no longer a sample; an item with the
 *   company's own price stays as it was; the banner is gone;
 * - «Вернуть» in the toast: the samples are back, the banner too; its «✕» hides it for this price list (remembered in the module's settings).
 * Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitDb = async (pred, what) => {
    await p.waitForFunction(([k, src]) => {
      const d = (JSON.parse(localStorage.getItem(k) || "null") || {}).db || {};
      // eslint-disable-next-line no-new-func
      return !!new Function("db", `return (${src})(db)`)(d);
    }, [KEY, pred.toString()], { timeout: 8000 }).catch(() => { throw new Error(what); });
    h.expect(true, what);
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitDb((db) => !!db.company?.modules?.gutters?.enabled, "on");
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  await tid("gpr-missing-n-action").getByRole("button").click();
  // #4364: the labour has no supplier's price — its samples are the banner now
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  await waitDb((db) => (db.catalog || []).some((c) => c.placeholder === false && c.attributes && c.attributes.part === "gutter"), "the made items are stored");

  // as a company made before the list: every made material a sample again, the end caps priced by the company
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.catalog = raw.db.catalog.map((c) => {
    if (!(c.kind === "material" && c.attributes && c.attributes.part)) return c;
    if (c.attributes.part === "end_cap") return { ...c, placeholder: false, priceCents: 777, costCents: 777 };
    return c.placeholder === false ? { ...c, placeholder: true, priceCents: 1000, costCents: 1000, markupBps: 1500 } : c;
  });
  await h.seed(KEY, raw);
  await h.go("/module/gutters/prices");
  const banner = tid("gpr-swap");
  await banner.waitFor({ timeout: 8000 });
  h.expect(/Можно взять цены из прайса поставщика: \d+/.test(await banner.innerText()), `the count (${await banner.innerText()})`);
  await h.shot("swap-banner");

  await tid("gpr-swap-action").getByRole("button").click();
  await waitDb((db) => (db.catalog || []).some((c) => c.attributes && c.attributes.part === "gutter" && c.attributes.size === "5" && c.attributes.gauge === ".027" && c.attributes.profile === "k" && c.attributes.material === "aluminum" && c.placeholder === false && c.costCents === 168 && c.vendorTaxBps === 1025 && c.markupBps === 1500 && c.priceCents === 213),
    "the default gutter: the list's cost $1.68, the tax 10.25 % (#5482), its markup 15 % kept, price $2.13, not a sample");
  const cat = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.catalog, KEY);
  h.expect(cat.filter((c) => c.attributes && c.attributes.part === "end_cap").every((c) => c.priceCents === 777 && !c.placeholder), "the company's own end cap prices untouched");
  await tid("gpr-samples").waitFor({ timeout: 5000 });
  h.expect((await tid("gpr-swap").count()) === 0, "the banner is gone: what is left — the samples the list has not (#4364)");

  // «Вернуть»: the samples are back
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").first().click();
  await waitDb((db) => (db.catalog || []).some((c) => c.attributes && c.attributes.part === "gutter" && c.attributes.size === "5" && c.attributes.gauge === ".027" && c.attributes.profile === "k" && c.attributes.material === "aluminum" && c.placeholder === true && c.costCents === 1000),
    "«Вернуть»: the gutter is a sample again");
  const again = tid("gpr-swap");
  await again.waitFor({ timeout: 8000 });
  h.expect(/05\/18\/2026/.test(await again.innerText()), "the list's date, US format");
  await tid("gpr-swap-close").getByRole("button").click();
  await waitDb((db) => db.company?.modules?.gutters?.settings?.swapHidden === "2026-05-18", "«✕»: hidden for this price list");
  h.expect((await tid("gpr-swap").count()) === 0, "the banner is gone");
};
