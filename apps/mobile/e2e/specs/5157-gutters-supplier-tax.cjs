/**
 * e2e 5157 — a supplier with a purchase tax set to a group of parts never moves the client's prices, and nothing is asked (the founder 23.12).
 * Every view. «Gutters → Цены и прайс → Поставщики по группам»: four gutter parts, cost $100.00, no tax, markup 0 % — $100.00 to the client:
 * - Home Depot (10.25 %) — set at once, no window: the tax is on the parts, the cost $90.70, the client's price $100.00;
 * - «Вернуть» takes all of it back: the cost, the tax, the supplier, the module's choice;
 * - Home Depot, then another tax (Sherwin-Williams, 9.5 %) — the price is $100.00 still.
 * By testID and the store; waits on what it checks.
 */
const { enableGutters, stands } = require("../gutters.cjs");
const { undo } = require("../estimateLine.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const items = async () => (await h.db()).catalog.filter((x) => x.id.startsWith("cat-e2e-5157"));
  /** the client's price from the item's own cost, tax and markup 0 % */
  const price = (x) => Math.round((x.costCents * (10000 + (x.vendorTaxBps || 0))) / 10000);
  const until = (src, what) => p.waitForFunction(([k, f]) => {
    const db = (JSON.parse(localStorage.getItem(k) || "null") || {}).db;
    // eslint-disable-next-line no-new-func
    return !!db && new Function("g", "db", `return (${f})(g, db)`)(db.catalog.filter((x) => x.id.startsWith("cat-e2e-5157")), db);
  }, [KEY, src], { timeout: 8000 }).then(() => h.expect(true, what), () => { throw new Error(what); });
  const gone = () => p.waitForFunction(() => ![...document.querySelectorAll('[data-testid^="sup-pick-"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  const pick = async (supplier) => {
    const row = tid("gpr-sup-gutter");
    for (let i = 0; i < 3; i++) {
      await stands(row);
      await row.click();
      if (await tid(`sup-pick-${supplier}`).waitFor({ timeout: 2500 }).then(() => true, () => false)) break;
    }
    await tid(`sup-pick-${supplier}`).click();
    await gone();
  };

  await h.go("/today");
  await enableGutters(p);
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const part = (n) => ({ id: `cat-e2e-5157-${n}`, kind: "material", name: n === 1 ? "Gutter 1 (test) K-style 6 in aluminum .032 high-back Royal Brown" : `Gutter ${n} (test)`, unit: "ft", priceCents: 10000, costCents: 10000, vendorTaxBps: 0, markupBps: 0, attributes: { part: "gutter", size: String(n) } });
  raw.db.catalog = [...raw.db.catalog.filter((x) => !(x.attributes && x.attributes.part === "gutter")), ...[1, 2, 3, 4].map(part)];
  await h.seed(KEY, raw);
  await h.go("/module/gutters/prices");

  await pick("sup-hd");
  await until(`(g) => g.length === 4 && g.every((x) => x.supplierId === "sup-hd" && x.vendorTaxBps === 1025 && x.costCents === 9070)`, "the supplier and his tax at once, what is paid in all as it was");
  h.expect((await items()).every((x) => price(x) === 10000), "the client's price is the same");
  h.expect((await p.getByRole("dialog").locator("visible=true").count()) === 0, "no window, nothing is asked");
  await h.shot("set");
  h.expect(await undo(h), "the toast has «Вернуть»");
  await until(`(g, db) => g.every((x) => !x.supplierId && !x.vendorTaxBps && x.costCents === 10000) && !(db.company.modules.gutters.settings.suppliers || {}).gutter`, "«Вернуть»: the cost, the tax and the supplier as they were");

  await pick("sup-hd");
  await until(`(g) => g.every((x) => x.supplierId === "sup-hd")`, "the supplier again");
  await pick("sup-sw");
  await until(`(g) => g.every((x) => x.supplierId === "sup-sw" && x.vendorTaxBps === 950)`, "another supplier with another tax");
  h.expect((await items()).every((x) => price(x) === 10000), "…and the client's price is the same");
};
