/**
 * e2e 5157 — a supplier with a purchase tax set to a group of parts never moves the client's prices without a question. Every view.
 * «Gutters → Цены и прайс → Поставщики по группам»: four gutter parts, cost $100.00, no tax, markup 0 % — $100.00 to the client:
 * - Home Depot (10.25 %) → the question with «$100.00 → $110.25» of three parts and «и ещё 1»; nothing is written before the answer;
 * - closed — no supplier, no tax, the module keeps no choice;
 * - «Да, с налогом» — the supplier and the tax are on the parts, the client's price is $100.00; «Вернуть» takes all of it back;
 * - «Нет, без налога» — the cost stays, the client's price is $110.25;
 * - then another tax (Sherwin-Williams, 9.5 %): nothing to ask, but the prices are said before one row sets it.
 * By testID and the store; waits on what it checks.
 */
const { enableGutters, stands } = require("../gutters.cjs");
const { undo } = require("../estimateLine.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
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
  const gone = () => p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="gpr-sup-tax"], [data-testid^="sup-pick-"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  const pick = async (supplier) => {
    const row = tid("gpr-sup-gutter");
    for (let i = 0; i < 3; i++) {
      await stands(row);
      await row.click();
      if (await tid(`sup-pick-${supplier}`).waitFor({ timeout: 2500 }).then(() => true, () => false)) break;
    }
    await tid(`sup-pick-${supplier}`).click();
    await tid("gpr-sup-tax").waitFor({ timeout: 5000 });
  };

  await h.go("/today");
  await enableGutters(p);
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const part = (n) => ({ id: `cat-e2e-5157-${n}`, kind: "material", name: n === 1 ? "Gutter 1 (test) K-style 6 in aluminum .032 high-back Royal Brown" : `Gutter ${n} (test)`, unit: "ft", priceCents: 10000, costCents: 10000, vendorTaxBps: 0, markupBps: 0, attributes: { part: "gutter", size: String(n) } });
  raw.db.catalog = [...raw.db.catalog.filter((x) => !(x.attributes && x.attributes.part === "gutter")), ...[1, 2, 3, 4].map(part)];
  await h.seed(KEY, raw);
  await h.go("/module/gutters/prices");

  await pick("sup-hd");
  const said = (await tid("gpr-sup-tax").innerText()).replace(/\s+/g, " ");
  h.expect(/4 деталей/.test(said) && /10\.25/.test(said) && (said.match(/\$100\.00 → \$110\.25/g) || []).length === 3 && /и ещё 1/.test(said), `the question says the prices now and after (${said})`);
  h.expect((await items()).every((x) => !x.supplierId && !x.vendorTaxBps), "nothing is written before the answer");
  await tid("gpr-sup-tax-more").getByRole("button").click();
  await p.getByText("Gutter 4 (test): $100.00 → $110.25").first().waitFor({ timeout: 5000 });
  await h.shot("ask");
  await pressEscUntilClosed(p, tid("gpr-sup-tax"));
  await gone();
  h.expect((await items()).every((x) => !x.supplierId && !x.vendorTaxBps) && !((await h.db()).company.modules.gutters.settings?.suppliers || {}).gutter, "closed — no supplier");

  await pick("sup-hd");
  await tid("gpr-sup-tax-with").click();
  await until(`(g) => g.length === 4 && g.every((x) => x.supplierId === "sup-hd" && x.vendorTaxBps === 1025)`, "«Да, с налогом»: the supplier and the tax");
  h.expect((await items()).every((x) => price(x) === 10000), "the client's price is the same");
  h.expect(await undo(h), "the toast has «Вернуть»");
  await until(`(g, db) => g.every((x) => !x.supplierId && !x.vendorTaxBps && x.costCents === 10000) && !(db.company.modules.gutters.settings.suppliers || {}).gutter`, "«Вернуть»: the cost, the tax and the supplier as they were");

  await pick("sup-hd");
  await tid("gpr-sup-tax-without").click();
  await until(`(g) => g.every((x) => x.supplierId === "sup-hd" && x.vendorTaxBps === 1025 && x.costCents === 10000)`, "«Нет, без налога»: the cost stays, the tax on top");
  await gone();

  await pick("sup-sw");
  const moved = (await tid("gpr-sup-tax-other").innerText()).replace(/\s+/g, " ");
  h.expect(/9\.5%/.test(moved) && /\$110\.25 → \$109\.50/.test(moved), `another tax: the prices are said (${moved})`);
  h.expect((await p.getByTestId("gpr-sup-tax-with").locator("visible=true").count()) === 0, "…and nothing is asked");
  await stands(tid("gpr-sup-tax-set"));
  await h.shot("other");
  await tid("gpr-sup-tax-set").getByRole("button").click();
  await until(`(g) => g.every((x) => x.supplierId === "sup-sw" && x.vendorTaxBps === 950)`, "the supplier with his tax");
};
