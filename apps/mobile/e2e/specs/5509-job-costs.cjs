/**
 * e2e 5509 — what a job costs and earns (#5475, #5474; founder 26.12: «Пусть считаются автоматически хотя бы все, что есть в estimate»).
 * The job j5509: an estimate signed at $10,000 + 10.25% tax, $6,000 of our costs in it.
 * A) «Деньги»: price without tax $10,000, costs $6,000, profit $4,000 · 40% before any receipt; «Обзор» says the same;
 * B) the costs open in place: materials, labor, other and where each is from; the three add up;
 * C) an expense written through the form: under the estimate's materials nothing changes and the card says it; over them — the receipts;
 * D) an approved change order adds its cost at once;
 * E) a line with no cost: «не больше», no %, the line by name; a finished job — «Прибыль», not «Ожидаемая»;
 * I) «Убрать из работ» through the real sheet takes the line's cost off;
 * F) a job with no estimate — what is written down, «не больше», no %; G) the technician sees none of it; H) EN and ES words.
 */
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const KEY = "octo.db.v5";
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = async (id, want, what) => {
    const got = await text(id);
    h.expect(want instanceof RegExp ? want.test(got) : got.includes(want), `${w}: ${what} (${got})`);
  };
  const shot = async (name) => { await tid("job-money-profit").scrollIntoViewIfNeeded(); await settle(p, { quietMs: 400 }); await h.shot(name); };

  await h.go("/visits");
  const box = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const L = (id, group, name, price, cost) => ({ id, name, group, quantity: "1", unit: "ea", unitPriceCents: price, ...(cost === undefined ? {} : { unitCostCents: cost }) });
  const at = new Date().toISOString();
  const lines = [L("l1", "material", "Tile, vanity and fixtures", 600000, 400000), L("l2", "labor", "Demolition and installation", 300000, 150000), L("l3", "service", "Permit and haul-away", 100000, 50000)];
  const settings = { discount: null, tax: { enabled: true, rateBps: 1025, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" } };
  const j1 = box.db.jobs.find((j) => j.id === "j1");
  const e5 = box.db.estimates.find((e) => e.id === "e5");
  box.db.estimates.push({ ...e5, id: "e5509", number: "EST-5509", title: "Bathroom remodel", totalCents: 1102500, doc: { options: [{ id: "o1", name: "Standard", lines }], settings }, approval: { ...e5.approval, optionId: "o1", addonIds: [], totalCents: 1102500, taxCents: 102500, depositCents: 0 } });
  box.db.jobs.push({ ...j1, id: "j5509", number: "JOB-5509", title: "Bathroom remodel", estimateId: "e5509", amountCents: 1102500 });
  await h.seed(KEY, box);
  const patch = async (fn, arg) => {
    const b = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    fn(b.db, arg);
    await h.seed(KEY, b);
  };
  const money = async () => { await h.go("/job/j5509?tab=money"); await tid("job-money-profit").waitFor({ timeout: 8000 }); };

  // A)
  await money();
  await says("job-money-price", /Цена без налога.*\$10,000/, "the price without the client's tax");
  await says("job-expenses-total", /Расходы на работу.*по смете.*\$6,000/, "the estimate's costs with no receipt");
  await says("job-money-left", /Ожидаемая прибыль.*\$4,000 · 40%/, "the profit");
  h.expect((await vis("job-cost-missing").count()) === 0, `${w}: every cost known — no warning`);
  await h.go("/job/j5509");
  await tid("job-profit").waitFor({ timeout: 8000 });
  await says("job-profit", /Ожидаемая прибыль.*\$4,000 · 40%/, "«Обзор» says the same");

  // B)
  await money();
  h.expect((await vis("job-cost-material").count()) === 0, `${w}: the parts are folded`);
  const openCosts = async () => { await tid("job-expenses-total").getByText("Расходы на работу").click(); await tid("job-cost-labor").waitFor({ timeout: 4000 }); };
  await openCosts();
  await says("job-cost-material", /^Материалы \$4,000$/, "materials by the estimate");
  await says("job-cost-labor", /^Работа \$1,500$/, "labor by the estimate");
  await says("job-cost-other", /^Услуги и прочее \$500$/, "the rest by the estimate");
  await shot("5509-open");

  // C) through the form
  const spend = async (sum) => {
    await h.go("/expense/new?jobId=j5509");
    const input = p.getByLabel("Сумма, $").locator("visible=true").first();
    await input.waitFor({ timeout: 8000 });
    await input.fill(sum);
    const before = (await h.db()).expenses.length;
    await tid("expense-save").click();
    await p.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k)).db.expenses.length > n, [KEY, before], { timeout: 8000 });
  };
  await spend("3200");
  await money();
  await says("job-money-left", "$4,000", "a receipt under the estimate is a part of it — the profit stays");
  await openCosts();
  await says("job-cost-material", /\$4,000 · по чекам пока \$3,200/, "what the receipts say is said");
  await spend("1100");
  await money();
  await says("job-money-left", /\$3,700(\.00)? · 37%/, "the receipts over the estimate — the real cost");
  await openCosts();
  await says("job-cost-material", /Материалы · по чекам.*\$4,300.*в смете \$4,000/, "by the receipts now");

  // D)
  await patch((d) => {
    d.changeOrders = [...(d.changeOrders ?? []), { id: "co5509", jobId: "j5509", number: "CO-0001", lines: [{ id: "c1", name: "Heated floor", quantity: "1", unitPriceCents: 100000, unitCostCents: 60000, taxable: false }], amountCents: 100000, taxCents: 0, status: "approved", approvedAt: at, createdAt: at }];
    d.jobs.find((j) => j.id === "j5509").amountCents += 100000;
  });
  await money();
  await says("job-money-price", "$11,000", "the change order's price");
  await says("job-expenses-total", "$6,900", "the change order's cost, at once");
  await says("job-money-left", "$4,100", "the profit with it");

  // E)
  await patch((d) => {
    const e = d.estimates.find((x) => x.id === "e5509");
    delete e.doc.options[0].lines[1].unitCostCents;
  });
  await money();
  await says("job-money-left", /не больше \$5,600/, "a cost not known — «не больше»");
  // the longest words of the row: nothing is cut with «…» (it was at 390)
  const cut = (id) => tid(id).evaluate((n) => [...n.querySelectorAll("*")].filter((x) => !x.children.length && x.textContent && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 4)).map((x) => x.textContent));
  h.expect(!(await cut("job-money-left")).length, `${w}: the profit's name is whole (${await cut("job-money-left")})`);
  h.expect(!/%/.test(await text("job-money-left")), `${w}: and no percent`);
  await says("job-expenses-total", /не меньше \$5,400/, "the costs are «не меньше»");
  await says("job-cost-missing", /Не знаем себестоимость: Demolition and installation \(1 из 4\)\. Прибыль может быть меньше показанной\./, "the line by name");
  await shot("5509-missing");
  await h.go("/job/j5509");
  await says("job-profit", /не больше \$5,600/, "«Обзор» does not call it exact either");
  h.expect(!(await cut("job-profit")).length, `${w}: whole on «Обзор» too (${await cut("job-profit")})`);
  await money();
  h.expect((await tid("job-cost-missing").getByRole("button").count()) === 0, `${w}: no button that would not clear it`);

  // E2) the job is finished: the profit is no longer «expected»
  await patch((d) => { d.estimates.find((x) => x.id === "e5509").doc.options[0].lines[1].unitCostCents = 150000; d.jobs.find((j) => j.id === "j5509").status = "done"; });
  await money();
  await says("job-money-left", /^Прибыль \$4,100/, "finished — «Прибыль»");

  // F)
  await patch((d) => { delete d.jobs.find((j) => j.id === "j5509").estimateId; d.changeOrders = d.changeOrders.filter((c) => c.id !== "co5509"); d.jobs.find((j) => j.id === "j5509").amountCents = 500000; });
  await money();
  await says("job-expenses-total", /по чекам.*не меньше \$4,300/, "no estimate — what is written down, the job itself is not known");
  await says("job-money-left", /не больше \$700$/, "and the profit is not exact, no percent");
  await says("job-cost-missing", "Сметы нет, поэтому не знаем, во что обходится сама работа. Прибыль может быть меньше показанной.", "and why");
  // F2) nothing written down at all: it was «100%»
  const kept = (await h.db()).expenses.filter((x) => x.jobId === "j5509");
  await patch((d) => { d.expenses = d.expenses.filter((x) => x.jobId !== "j5509"); });
  await money();
  await says("job-money-left", /не больше \$5,000$/, "no expenses — not «100%»");
  await says("job-expenses-total", /^Расходы на работу Расходов пока нет$/, "and the costs do not say «не меньше $0»");
  h.expect(!(await cut("job-expenses-total")).length, `${w}: whole (${await cut("job-expenses-total")})`);
  h.expect(!(await cut("job-money-left")).length, `${w}: whole (${await cut("job-money-left")})`);
  await h.go("/job/j5509");
  await says("job-profit", /не больше \$5,000$/, "«Обзор» the same");
  // F3) an old quick estimate with no lines in it
  await patch((d) => {
    const { doc, lines, ...quick } = d.estimates.find((x) => x.id === "e5509");
    d.estimates.push({ ...quick, id: "e5509q", number: "EST-5509Q" });
    d.jobs.find((j) => j.id === "j5509").estimateId = "e5509q";
  });
  await money();
  await says("job-cost-missing", /^В смете нет позиций, поэтому не знаем, во что обходится сама работа\./, "an estimate with no lines is not «Сметы нет»");
  await patch((d) => { delete d.jobs.find((j) => j.id === "j5509").estimateId; d.estimates = d.estimates.filter((x) => x.id !== "e5509q"); });
  await patch((d, x) => { d.expenses.push(...x); }, kept);

  // H)
  for (const [lang, price, left] of [["en", /Price/, /Profit/], ["es", /Precio/, /Ganancia/]]) {
    await h.seed("octo.lang.v1", lang);
    await money();
    await says("job-money-price", price, `${lang}: the price`);
    await says("job-money-left", left, `${lang}: the profit`);
  }
  await h.seed("octo.lang.v1", "ru");

  // I) the office takes «Permit and haul-away» off by the sheet: a typed name and price, no price-list item
  await patch((d) => {
    Object.assign(d.jobs.find((x) => x.id === "j5509"), { estimateId: "e5509", amountCents: 1102500, status: "scheduled" });
    d.expenses = d.expenses.filter((x) => x.jobId !== "j5509");
  });
  await h.go("/job/j5509");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  await tid("job-create-changeOrder").click();
  await tid("chg-sheet").waitFor({ timeout: 4000 });
  await tid("chg-remove-line").click();
  const nameBox = p.locator('[data-testid^="est-name-"]').locator("visible=true").last();
  await nameBox.waitFor({ timeout: 3000 });
  const lineId = (await nameBox.getAttribute("data-testid")).slice("est-name-".length);
  await nameBox.locator("input").fill("Permit and haul-away");
  await tid(`est-price-${lineId}`).locator("input").fill("1000");
  await tid("chg-add").click();
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k)).db.changeOrders ?? []).some((c) => c.jobId === "j5509" && c.status === "approved" && c.amountCents < 0), KEY, { timeout: 8000 });
  await money();
  await says("job-money-price", "$9,000", "the price went down");
  await says("job-expenses-total", "$5,500", "and the line's cost with it");
  await says("job-money-left", /\$3,500 · 38\.9%/, "the profit is exact");
  await shot("5509-removed");

  // G)
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1?tab=money");
  await tid("job-screen").waitFor({ timeout: 8000 });
  h.expect((await vis("job-money-profit").count()) + (await vis("job-expenses-total").count()) + (await vis("job-profit").count()) === 0, `${w}: the technician sees no costs and no profit`);
  h.expect(!/[Пп]рибыль|Расходы на работу|по смете/.test(await p.locator("body").innerText()), `${w}: nor a word of them`);
};
