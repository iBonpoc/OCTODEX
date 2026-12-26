/**
 * e2e 5509 — what a job costs and earns (#5475, #5474; founder 26.12: «Пусть считаются автоматически хотя бы все, что есть в estimate»).
 * The job j5509: an estimate signed at $10,000 + 10.25% tax, $6,000 of our costs in it.
 * A) «Деньги»: price without tax $10,000, costs $6,000, profit $4,000 · 40% before any receipt; «Обзор» says the same;
 * B) the costs open in place: materials, labor, other and where each is from; the three add up;
 * C) an expense written through the form: under the estimate's materials nothing changes and the card says it; over them — the receipts;
 * D) an approved change order adds its cost at once;
 * E) a line with no cost: «до», no %, the line by name and «Внести расход» → the form of this job;
 * F) a job with no estimate — what is written down; G) the technician sees none of it; H) EN and ES words.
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
  await says("job-expenses-total", /Всего расходов.*\$6,000/, "the estimate's costs with no receipt");
  await says("job-money-left", /Прибыль.*\$4,000(\.00)? · 40%/, "the profit");
  h.expect((await vis("job-cost-missing").count()) === 0, `${w}: every cost known — no warning`);
  await h.go("/job/j5509");
  await tid("job-profit").waitFor({ timeout: 8000 });
  await says("job-profit", "$4,000 · 40%", "«Обзор» says the same");

  // B)
  await money();
  h.expect((await vis("job-cost-material").count()) === 0, `${w}: the parts are folded`);
  const openCosts = async () => { await tid("job-expenses-total").getByText("Всего расходов").click(); await tid("job-cost-labor").waitFor({ timeout: 4000 }); };
  await openCosts();
  await says("job-cost-material", /Материалы · по смете.*\$4,000/, "materials by the estimate");
  await says("job-cost-labor", /Работа · по смете.*\$1,500/, "labor by the estimate");
  await says("job-cost-other", /Остальное · по смете.*\$500/, "the rest by the estimate");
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
  await says("job-cost-material", /\$4,000.*чеков на \$3,200/, "what the receipts say is said");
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
  await says("job-money-left", /до \$5,600/, "a cost not known — «до»");
  h.expect(!/%/.test(await text("job-money-left")), `${w}: and no percent`);
  await says("job-expenses-total", /от \$5,400/, "the costs are «от»");
  await says("job-cost-missing", /Без себестоимости 1 из 4: Demolition and installation\./, "the line by name");
  await shot("5509-missing");
  await h.go("/job/j5509");
  await says("job-profit", /до \$5,600/, "«Обзор» does not call it exact either");
  await money();
  await tid("job-cost-missing-add").click();
  await p.waitForURL(/\/expense\/new\?.*jobId=j5509/, { timeout: 8000 });

  // F)
  await patch((d) => { delete d.jobs.find((j) => j.id === "j5509").estimateId; d.changeOrders = d.changeOrders.filter((c) => c.id !== "co5509"); d.jobs.find((j) => j.id === "j5509").amountCents = 500000; });
  await money();
  await says("job-expenses-total", "$4,300", "no estimate — what is written down");
  await says("job-money-left", "$700", "and the profit from it");

  // H)
  for (const [lang, price, left] of [["en", /Price/, /Profit/], ["es", /Precio/, /Ganancia/]]) {
    await h.seed("octo.lang.v1", lang);
    await money();
    await says("job-money-price", price, `${lang}: the price`);
    await says("job-money-left", left, `${lang}: the profit`);
  }
  await h.seed("octo.lang.v1", "ru");

  // G)
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1?tab=money");
  await tid("job-screen").waitFor({ timeout: 8000 });
  h.expect((await vis("job-money-profit").count()) + (await vis("job-expenses-total").count()) + (await vis("job-profit").count()) === 0, `${w}: the technician sees no costs and no profit`);
  h.expect(!/Прибыль|Всего расходов|по смете/.test(await p.locator("body").innerText()), `${w}: nor a word of them`);
};
