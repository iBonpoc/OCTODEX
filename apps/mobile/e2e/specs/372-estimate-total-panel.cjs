/**
 * e2e 372 — «Итого ˅» (DS §8.9, #1362), every view, by testID:
 * - a line in the red ($1,000, cost $1,200) and an add-on «на выбор клиента» ($500, тестовые цены);
 * - phone (390): the panel's «Итого $1,000» is a figure (no sheet — founder 21.11, С5, #2387);
 * - every width: the totals card has «если клиент включит всё на выбор — итог $1,500» (the engine's) and «Только для вас»
 *   (#5146: folded «Убыток $200.00 · маржа −20%»; open — cost, profit, margin, markup; «по N из M» and «По разделам»);
 * - the tech: no «Только для вас» at all.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const vis = (sel) => p.locator(sel).locator("visible=true");

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.estimateTemplates = [];
  await h.seed(DB_KEY, raw);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);

  // a line in the red: $1,000, cost $1,200
  await require("../estimateLine.cjs").press(h, "new");
  const a = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${a}"] textarea`).first().fill("Install gutters (тестовые)");
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("1000");
  await vis(`[data-testid="est-cost-${a}"] input`).first().fill("1200");
  await line.fold(h);
  // an add-on «на выбор клиента»: $500
  await require("../estimateLine.cjs").press(h, "new");
  const b = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${b}"] textarea`).first().fill("Gutter guards (тестовые)"); // i18n-old: ok — a name the person types, not the dictionary's
  await vis(`[data-testid="est-price-${b}"] input`).first().fill("500");
  await vis(`[data-testid="est-cost-${b}"] input`).first().fill("200");
  await tid(`est-optional-toggle-${b}`).getByRole("switch").click();
  await line.fold(h);

  const phone = h.layout.width < 820;
  if (phone) {
    // the pinned bar: «Итого $1,000» is a figure, not a button — no sheet (founder 21.11, С5, #2387)
    await tid("est-bar-total").waitFor({ timeout: 3000 });
    h.expect(/\$1,000(\.00)?(?![.\d])/.test(await tid("est-bar-total").innerText()), "the panel: «Итого $1,000.00»");
    h.expect((await tid("est-bar-total").getAttribute("role")) !== "button", "the bar's total is not a button");
  } else {
    h.expect((await count("est-bar-total")) === 0, "no panel from 820");
  }
  // the totals card (every width): the «если включит» row and «Только для вас»
  const card = tid("est-card-breakdown");
  await card.scrollIntoViewIfNeeded();
  h.expect(/\$1,500(\.00)?(?![.\d])/.test(await card.getByTestId("est-tot-ifAll").innerText()), "the card: «если включит — итог $1,500.00»");
  h.expect((await card.getByTestId("est-tot-own").count()) === 1, "the card: «Только для вас»");
  // #5146: folded — the profit in the red with its margin, one line; the figures open under it
  const head = card.getByTestId("est-own");
  h.expect(/Убыток \$200\.00 · маржа −20%/.test(await head.innerText()), `the block folded: the loss and the margin (${await head.innerText()})`);
  h.expect((await card.getByTestId("est-tot-cost").count()) === 0, "folded: no figures under it");
  await h.shot("own-folded");
  await head.click();
  await card.getByTestId("est-tot-cost").waitFor({ timeout: 3000 });
  const said = async (id) => (await card.getByTestId(id).innerText()).replace(/\s+/g, " ");
  h.expect(/\$1,200\.00/.test(await said("est-tot-cost")), "open: the cost $1,200.00");
  h.expect(/Убыток \$200\.00/.test(await said("est-tot-profit")), "open: the loss «Убыток $200.00»");
  h.expect(/−20%/.test(await said("est-tot-margin")) && /−16\.7%/.test(await said("est-tot-markup")), "open: the margin −20%, the markup −16.7%");
  h.expect((await card.getByTestId("est-own-sections").count()) === 0, "no sections — no «По разделам»");
  await card.scrollIntoViewIfNeeded();
  await h.shot("card");

  // #5146: a section of its own and a line with no cost — «по 1 из 2», no percents, each section says its own
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const line1 = { id: "own-1", name: "Gutters (тестовые)", group: "material", quantity: "1", unit: "ea", unitPriceCents: 100000, unitCostCents: 60000, sectionId: "own-s1" };
  const line2 = { id: "own-2", name: "Cleaning (тестовые)", group: "service", quantity: "1", unit: "ea", unitPriceCents: 50000, sectionId: "own-s2" };
  const settings = { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } };
  const doc = { options: [{ id: "own-o", name: "A", recommended: true, lines: [line1, line2], sections: [{ id: "own-s1", title: "Front (тестовые)" }, { id: "own-s2", title: "Back (тестовые)" }] }], settings };
  st.db.estimates = [...st.db.estimates, { id: "own-5146", customerId: "c2", propertyId: "p2", title: "Two sections (тестовые)", status: "draft", totalCents: 150000, doc }];
  await h.seed(DB_KEY, st);
  await h.go("/estimate/new?id=own-5146");
  await tid("est-own").waitFor({ timeout: 8000 });
  await card.scrollIntoViewIfNeeded();
  h.expect(/Прибыль \$400\.00 · по 1 из 2/.test(await head.innerText()) && !/маржа/.test(await head.innerText()), `partly known: «по 1 из 2», no margin (${await head.innerText()})`);
  await head.click();
  await card.getByTestId("est-own-sections").waitFor({ timeout: 3000 });
  const front = await said("est-own-sec-own-s1");
  h.expect(/Прибыль \$400\.00/.test(front) && /себестоимость \$600\.00/.test(front) && /наценка 66\.7%/.test(front) && /маржа 40%/.test(front), `the section says its profit, cost, markup, margin (${front})`);
  h.expect(/Нет цены или себестоимости/.test(await said("est-own-sec-own-s2")), "the section with no cost says so");
  h.expect(/\$1,000\.00/.test(await said("est-tot-counted")), "partly known: the price of the lines counted");
  h.expect((await card.getByTestId("est-tot-margin").count()) === 0, "partly known: no margin of the whole");
  await card.getByTestId("est-own-sections").scrollIntoViewIfNeeded();
  await h.shot("own-sections");

  // the tech: no «Только для вас» at all (cost and profit are not his), «если включит» stays (the draft opens again)
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await p.locator('[data-testid^="est-line-"]').first().waitFor({ timeout: 8000 });
  await tid("est-card-breakdown").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("est-tot-own").count()) === 0, "the tech: no «Только для вас»");
  h.expect((await count("est-tot-ifAll")) >= 1, "the tech: «если включит» is there");
};
