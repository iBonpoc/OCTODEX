/**
 * e2e 5483 — a supplier with a purchase tax for a group of parts whose colours cost differently (#5182). Every view.
 * «Gutters → Цены и прайс → Поставщики по группам»: one gutter part, white $100.00 and brown $120.00, in one price group already.
 * - С1 ДАНО закупка цветов разная; КОГДА группе ставят Home Depot (10,25 %); ТОГДА цены и поставщик деталей прежние, тост говорит почему, над
 *   списком — путь к одной цене;
 * - С2 ДАНО «Сделать одну цену»; КОГДА тот же поставщик выбран снова; ТОГДА он у обоих цветов, цена клиенту у них одна и та же, что и до него;
 * - С4 ДАНО у всех деталей группы свой поставщик; КОГДА выбирают другого «Только остальным»; ТОГДА тост говорит, что он — новым позициям.
 * - С5 ДАНО цена цветов одна, а закупка разная; КОГДА ставят Home Depot; ТОГДА ничего не меняется, тост называет закупку, кнопка ведёт в карточку.
 * By testID and the store; waits on what it checks.
 */
const { createHash } = require("node:crypto");
const { enableGutters, stands } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const items = async () => (await h.db()).catalog.filter((x) => x.id.startsWith("cat-e2e-5483"));
  /** the client's price from the item's own cost, tax and markup */
  const price = (x) => Math.round((x.costCents * (10000 + (x.vendorTaxBps || 0)) * (10000 + (x.markupBps || 0))) / 1e8);
  const until = (src, what) => p.waitForFunction(([k, f]) => {
    const db = (JSON.parse(localStorage.getItem(k) || "null") || {}).db;
    // eslint-disable-next-line no-new-func
    return !!db && new Function("g", "db", `return (${f})(g, db)`)(db.catalog.filter((x) => x.id.startsWith("cat-e2e-5483")), db);
  }, [KEY, src], { timeout: 8000 }).then(() => h.expect(true, what), () => { throw new Error(what); });
  const gone = () => p.waitForFunction(() => ![...document.querySelectorAll('[data-testid^="sup-pick-"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  const said = (re, what) => p.getByText(re).locator("visible=true").first().waitFor({ timeout: 5000 }).then(() => h.expect(true, what), () => { throw new Error(what); });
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
  const attrs = { part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027" };
  // the module's key of the group (prices/groups.ts `priceGroupKey`): a colour is painted
  const text = ["ft", ...Object.entries({ ...attrs, finish: "painted" }).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`)].join("|");
  const priceGroup = `gutters:v1:${createHash("sha1").update(text).digest("hex").slice(0, 16)}`;
  const part = (color, cents) => ({ id: `cat-e2e-5483-${color}`, kind: "material", name: `Gutter ${color} (test)`, unit: "ft", priceCents: cents, costCents: cents, vendorTaxBps: 0, markupBps: 0, attributes: { ...attrs, color, priceGroup } });
  raw.db.catalog = [...raw.db.catalog.filter((x) => !(x.attributes && x.attributes.part)), part("white", 10000), part("brown", 12000)];
  await h.seed(KEY, raw);
  await h.go("/module/gutters/prices");

  // С1
  await pick("sup-hd");
  await said(/^2 без изменений: сначала одна цена на все цвета$/, "С1 the toast says what comes first");
  h.expect((await items()).every((x) => !x.supplierId && !x.vendorTaxBps && price(x) === (x.id.endsWith("white") ? 10000 : 12000) && x.priceCents === price(x)), "С1 both prices and suppliers are as they were");
  await h.shot("uneven-toast");
  // the way there is over the list — the screen's banner may be another one (DS Б9)
  await tid("gpr-sup-left").waitFor({ timeout: 5000 });
  await h.shot("uneven");

  // С2
  await stands(tid("gpr-sup-left-open"));
  await tid("gpr-sup-left-open").click();
  await tid("gpr-pg-do").waitFor({ timeout: 5000 });
  await stands(tid("gpr-pg-do"));
  h.expect(/Предложена/.test(await tid("gpr-pg-sheet").innerText()), "С2 the suggested price says why");
  await h.shot("uneven-sheet");
  await tid("gpr-pg-do").getByRole("button").first().click();
  await until("(g) => g.length === 2 && g[0].costCents === g[1].costCents", "С2 one price for both colours");
  await tid("gpr-sup-left").waitFor({ state: "detached", timeout: 5000 });
  const one = price((await items())[0]);
  await pick("sup-hd");
  await until(`(g) => g.every((x) => x.supplierId === "sup-hd" && x.vendorTaxBps === 1025)`, "С2 the supplier is on both");
  const after = (await items()).map((x) => [price(x), x.priceCents]);
  h.expect(after.every(([a, b]) => Math.abs(a - one) <= 1 && b === a), `С2 the client's price is the same (${one}: ${JSON.stringify(after)})`);

  // С4: another one, only for the rest — there is no rest
  const own = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  own.db.company.modules.gutters.settings.suppliers = {};
  own.db.catalog = own.db.catalog.map((x) => (x.attributes && ["gutter", "section"].includes(x.attributes.part) ? { ...x, supplierId: x.id === "cat-e2e-5483-white" ? "sup-hd" : "sup-abc" } : x)); // two of them: no one supplier of the group
  await h.seed(KEY, own);
  await h.go("/module/gutters/prices");
  await pick("sup-sw");
  await tid("gpr-sup-ask-rest").waitFor({ timeout: 5000 });
  await stands(tid("gpr-sup-ask-rest"));
  await tid("gpr-sup-ask-rest").click();
  await said(/^Только новым деталям: у нынешних свой поставщик$/, "С4 the toast says the choice is for new items");
  h.expect((await items()).every((x) => x.supplierId !== "sup-sw"), "С4 nobody's own supplier is moved");
  await h.shot("own");

  // С5: one price, another cost under it — no price to choose: the way is the part's card
  const costs = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  costs.db.company.modules.gutters.settings.suppliers = {};
  costs.db.catalog = [...costs.db.catalog.filter((x) => !(x.attributes && x.attributes.part)), part("white", 10000), { ...part("brown", 10000), costCents: 8000, markupBps: 2500 }];
  await h.seed(KEY, costs);
  await h.go("/module/gutters/prices");
  await pick("sup-hd");
  await said(/^2 без изменений: у цветов разная закупка/, "С5 the toast names the cost, not the price");
  await tid("gpr-sup-left").waitFor({ timeout: 5000 });
  await h.shot("costs");
  h.expect((await items()).every((x) => !x.supplierId && price(x) === 10000), "С5 nothing is changed");
  await stands(tid("gpr-sup-left-open"));
  await tid("gpr-sup-left-open").click();
  await p.waitForURL(/\/catalog\/cat-e2e-5483-/, { timeout: 5000 });
};
