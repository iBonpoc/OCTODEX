/**
 * e2e 5359 — #5146 А4, А5, А6, А7, А9 (founder 23.12.2026): the card of a catalog item, every view, by testID:
 * - «название → описание → Тип · Единица → Закупка → Продажа → Ещё», no more than two fields in a row, every label whole;
 * - the supplier is a selector; the description is kept;
 * - a material: the client price is typed — the markup is counted from it and becomes «своя»; «Поставить общую» brings the
 *   company's back; a price under the cost stops «Сохранить»;
 * - a service: its cost is typed and kept, the profit is said.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => tid(id).locator("input, textarea").first();
  const tap = (id) => tid(id).locator('[role="button"]').first().click();
  const item = (id) => p.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).db.catalog.find((x) => x.id === id), [DB_KEY, id]);
  const saved = async (id, ok, what) => {
    await p.waitForFunction(([k, id, src]) => {
      const it = (JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog || []).find((x) => x.id === id);
      // eslint-disable-next-line no-new-func
      return !!it && new Function("it", `return (${src})(it)`)(it);
    }, [DB_KEY, id, ok.toString()], { timeout: 8000 }).catch(async () => { throw new Error(`${what}: ${JSON.stringify(await item(id))}`); });
    h.expect(true, what);
  };
  const value = async (id, v, what) => {
    await p.waitForFunction(([id, v]) => [...document.querySelectorAll(`[data-testid="${id}"] input`)].some((e) => e.value === v), [id, v], { timeout: 5000 })
      .catch(async () => { throw new Error(`${what}: ${await input(id).inputValue()}`); });
    h.expect(true, what);
  };

  // ---- the material: Railing bracket, $10.00 + 10.25 % + its own 10 %
  await h.go("/catalog/cat-bracket");
  await tid("catalog-desc").waitFor({ timeout: 8000 });
  const y = async (id) => (await tid(id).boundingBox()).y;
  const order = [];
  for (const id of ["catalog-name", "catalog-desc", "catalog-kind-unit", "catalog-supplier", "catalog-cost", "catalog-price", "catalog-more"]) order.push(await y(id));
  h.expect(order.every((v, i) => i === 0 || v > order[i - 1]), `the order of the card (${order.map(Math.round).join(" ")})`);
  // any clipped word anywhere on the card, the floating labels too
  const cut = await p.evaluate(() => [...document.querySelectorAll('[data-testid="catalog-kind-unit"] *, [data-testid="catalog-buy"] *, [data-testid="catalog-sell"] *')]
    .filter((e) => e.textContent && getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  h.expect(cut.length === 0, `the labels are whole (${cut.join(", ")})`);
  h.expect((await p.getByTestId("catalog-kind").locator("visible=true").count()) === 1, "one «Тип» on the card");
  await input("catalog-desc").fill("Holds the rail (test)");
  await value("catalog-price", "12.13", "the price counted from the cost");
  await input("catalog-price").fill("13");
  await input("catalog-price").blur();
  await value("catalog-markup-own", "17.91", "the markup counted from the typed price");
  await value("catalog-price", "13", "the price stays as typed");
  // the company's markup, a digit erased and typed back — the item still follows the company
  await h.go("/catalog/cat-bracket");
  await tid("catalog-desc").waitFor({ timeout: 8000 });
  await input("catalog-price").click();
  await input("catalog-price").fill("12.1");
  await input("catalog-price").fill("12.13");
  await input("catalog-price").blur();
  await value("catalog-markup-own", "10", "the same price typed back keeps the markup");
  await input("catalog-desc").fill("Holds the rail (test)");
  await input("catalog-price").fill("13");
  await input("catalog-price").blur();
  await h.shot("material");
  // under the cost: said, not saved
  await input("catalog-price").fill("5");
  await input("catalog-price").blur();
  await tid("catalog-price-bad").waitFor({ timeout: 3000 });
  await value("catalog-price", "5", "the refused price stays in the field, not the old one");
  await tap("catalog-save");
  h.expect(/\/catalog\/cat-bracket/.test(p.url()), "a price under the cost stops «Сохранить»");
  // «Поставить общую»
  await tid("catalog-markup-co").getByRole("button").click();
  await tid("catalog-markup").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("catalog-price-bad").count()) === 0, "the company's markup: the price is counted again");
  await input("catalog-price").fill("13");
  await input("catalog-price").blur();
  await tap("catalog-save");
  await saved("cat-bracket", (it) => it.priceCents === 1300 && it.markupBps === 1791 && !it.markupFromCompany && it.description === "Holds the rail (test)", "price, own markup and description kept");

  // ---- a service: its cost
  const svc = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.catalog.find((x) => x.kind === "service" && !x.deletedAt), DB_KEY);
  await h.go(`/catalog/${svc.id}`);
  await tid("catalog-cost").waitFor({ timeout: 8000 });
  await input("catalog-price").fill("100");
  await input("catalog-cost").fill("60");
  await tid("est-profit-catalog").getByText(/\$40/).first().waitFor({ timeout: 3000 });
  await h.shot("service");
  await tap("catalog-save");
  await saved(svc.id, (it) => it.priceCents === 10000 && it.costCents === 6000, "the service's cost kept");
};
