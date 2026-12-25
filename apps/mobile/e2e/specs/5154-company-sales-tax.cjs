/**
 * e2e 5154 — sales tax is one setting of the company (founder 24.12.2026: «Отдельную строку точно не надо. И должна быть возможность
 * включить и выключить»), every view, by testID:
 * С1 ДАНО компания налог не берёт (по умолчанию) ТОГДА в новой смете и у работы строки налога нет;
 * С2 КОГДА в «Компания → Документы» включено со ставкой 8.875 % ТОГДА новая смета сразу с налогом: $200.00 × 8.875 % = $17.75, итог $217.75;
 * С3 КОГДА включено без ставки ТОГДА «Сохранить» ведёт к полю, слова под ним, ничего не сохранено;
 * С4 КОГДА выключено ТОГДА ставка помнится, новая смета без строки, а сохранённая с налогом та же до цента и строку показывает.
 */
const DB = "octo.db.v5";
const { useFontScale } = require("../fontScale.cjs");
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const totals = require("../estimateTotals.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const rate = () => tid("co-sales-tax-rate").locator("input");
  const salesTax = async () => (await h.db())?.company?.estimate?.salesTax;
  const saved = (cond) => p.waitForFunction(([k, c]) => new Function("s", `return ${c}`)(JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.estimate?.salesTax), [DB, cond], { timeout: 6000 });
  const newEstimate = async (name, price) => {
    // an unfinished estimate of this client comes back as it was (its own tax): each step starts a truly new one
    await h.go("/");
    await h.seed("octo.drafts.v1.demo", []);
    await h.go("/estimate/new?customerId=c2&propertyId=p2");
    await tid("est-add-new").waitFor({ timeout: 8000 });
    await line.addCustom(h, name, price);
    await tid("est-discount-row").waitFor({ timeout: 3000 });
  };
  const settings = async () => {
    await h.go("/company/documents");
    await tid("co-sales-tax").waitFor({ timeout: 8000 });
  };
  const jobWithLine = async () => {
    await h.go("/job/j3");
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    raw.db.jobLines = [...(raw.db.jobLines ?? []).filter((l) => l.jobId !== "j3"), { id: "e2e-5154", jobId: "j3", position: 0, name: "Labor", quantity: "1", unitPriceCents: 100000, taxable: true, totalCents: 100000 }];
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 100000, taxEnabled: false, taxRateBps: 0, taxRatePpm: undefined, estimateId: undefined } : j));
    raw.db.invoices = raw.db.invoices.filter((i) => i.jobId !== "j3");
    await h.seed(DB, raw);
    await h.go("/job/j3");
    await tid("job-screen-sections-overview").click();
    await tid("job-lines-add").waitFor({ timeout: 5000 });
  };

  // С1: by default — no tax row, neither in a new estimate nor on a job of its own lines
  await newEstimate("Roof work", 200);
  h.expect((await count("est-tax-row")) === 0, "С1: a new estimate has no tax row");
  await line.wholeBar(h);
  await h.expectText(/Итого[ |]*\$200\.00/, "С1: the total is the sum of the lines");
  await h.shot("estimate-off");
  await jobWithLine();
  h.expect((await count("job-tax-toggle")) === 0 && (await count("job-tax-line")) === 0, "С1: the job has no tax row");
  await tid("job-line-e2e-5154").click();
  await p.getByLabel("Название").or(p.getByPlaceholder("Название")).locator("visible=true").first().waitFor({ timeout: 4000 });
  h.expect((await count("job-line-taxable")) === 0, "С1: nor a «taxable» switch in its line");

  // С3: on with no rate — «Сохранить» leads to the field, nothing is saved; no rate of our own stands there
  await settings();
  h.expect((await tid("co-sales-tax").getAttribute("aria-checked")) === "false" && (await count("co-sales-tax-rate")) === 0, "off by default, no rate field");
  await h.shot("company-off");
  await tid("co-sales-tax").click();
  await rate().waitFor({ timeout: 3000 });
  h.expect((await rate().inputValue()) === "", "С3: the field is empty — no rate of ours");
  await tid("co-save").getByRole("button").click();
  await tid("co-sales-tax-bad").getByText("Впишите ставку налога или выключите его").waitFor({ timeout: 3000 });
  await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid="co-sales-tax-rate"]'), null, { timeout: 4000 });
  h.expect(/\/company\/documents/.test(p.url()) && (await salesTax()) === undefined, "С3: the screen stays, nothing is saved");
  await h.shot("company-no-rate");

  // С3: a wrong text in the field, then the tax switched off — the hidden field holds nothing, «Сохранить» saves
  await rate().fill("abc");
  await tid("co-sales-tax").click();
  await p.getByTestId("co-sales-tax-rate").waitFor({ state: "detached", timeout: 3000 });
  await tid("co-save").getByRole("button").click();
  await p.waitForURL((u) => !/\/company\/documents/.test(u.pathname), { timeout: 6000 });
  h.expect((await salesTax()) === undefined, "С3: off with no rate ever — no setting is made");
  await settings();
  await tid("co-sales-tax").click();
  await rate().waitFor({ timeout: 3000 });

  // С2: on with 8.875 % — the next estimate starts with it
  await rate().fill("8.875");
  await p.getByTestId("co-sales-tax-bad").waitFor({ state: "detached", timeout: 3000 });
  await h.shot("company-on");
  await tid("co-save").getByRole("button").click();
  await saved("s?.enabled === true && s.ratePpm === 88750");
  await newEstimate("Taxed work", 200);
  h.expect((await totals.sumIs(h, "est-tax-row", "$17.75")) === "$17.75", "С2: $200.00 × 8.875 % = $17.75");
  h.expect((await tid("est-tax-rate").locator("input").inputValue()) === "8.875", "С2: the company's rate in the field");
  // the rate is seen whole (was «8.87»), a longer one too
  const inp = tid("est-tax-rate").locator("input");
  const cut = (el, k) => {
    const own = el.style.fontSize; // the size is the app's inline style: put back as it was
    el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * k}px`;
    const r = [el.scrollWidth, el.clientWidth];
    el.style.fontSize = own;
    return r;
  };
  const whole = async (at, k, what) => { const [need, has] = await at.evaluate(cut, k); h.expect(need <= has, `С2: ${what} is seen whole (${need} of ${has})`); };
  await whole(inp, 1, "8.875");
  await inp.fill("10.875");
  await whole(inp, 1, "10.875");
  await inp.fill("8.875");
  await inp.blur();
  await line.wholeBar(h);
  await h.expectText(/\$217\.75/, "С2: the total $217.75");
  await h.shot("estimate-on");
  await tid("ue-save").click();
  const isMine = (e) => e.customerId === "c2" && e.doc?.settings?.tax?.ratePpm === 88750;
  await p.waitForFunction(([k, f]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates ?? []).some(new Function(`return ${f}`)()), [DB, isMine.toString()], { timeout: 8000 });
  const mine = (await h.db()).estimates.find(isMine);
  h.expect(mine.totalCents === 21775, `С2: saved with $217.75 (${mine.totalCents})`);
  // …and so does one made from a template, whatever the template kept ($400.00 × 8.875 % = $35.50)
  const TPL = "00000000-0000-4000-8000-000000005154";
  await h.go("/");
  const all = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  all.db.estimateTemplates = [{ id: TPL, name: "Guards (тестовые)", doc: { options: [{ id: "00000000-0000-4000-8000-0000000054a1", name: "Good", lines: [{ id: "00000000-0000-4000-8000-0000000054b1", name: "Guards", group: "service", quantity: "1", unit: "ea", unitPriceCents: 40000 }] }], settings: { discount: null, tax: { enabled: true, rateBps: 500, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: true } } }];
  await h.seed(DB, all);
  await h.seed("octo.drafts.v1.demo", []);
  await h.go(`/estimate/new?customerId=c2&propertyId=p2&template=${TPL}`);
  await tid("est-tax-row").waitFor({ timeout: 8000 });
  h.expect((await totals.sumIs(h, "est-tax-row", "$35.50")) === "$35.50", "С2: from a template — the company's rate, not the template's 5 %");
  // the template goes: with one a new estimate opens «С чего начать?» over the editor
  await h.go("/");
  const less = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  less.db.estimateTemplates = [];
  await h.seed(DB, less);
  await jobWithLine();
  h.expect((await count("job-tax-toggle")) === 1, "С2: the job has its tax switch");

  // С4: off — the rate is remembered, a new estimate has no row, the saved one is the same to the cent
  await settings();
  h.expect((await rate().inputValue()) === "8.875", "the saved rate is shown");
  // a rate that is not one («150», key by key), then off: «Сохранить» saves, the saved rate stays
  await rate().click();
  await rate().press("ControlOrMeta+a");
  await rate().pressSequentially("150", { delay: 30 });
  await tid("co-sales-tax").click();
  await tid("co-save").getByRole("button").click();
  await saved("s?.enabled === false && s.ratePpm === 88750");
  await newEstimate("Untaxed work", 200);
  h.expect((await count("est-tax-row")) === 0, "С4: a new estimate has no tax row");
  await h.go(`/estimate/new?id=${mine.id}`);
  await tid("est-tax-row").waitFor({ timeout: 8000 });
  h.expect((await totals.sumIs(h, "est-tax-row", "$17.75")) === "$17.75", "С4: the saved estimate keeps its tax $17.75");
  await line.wholeBar(h);
  await h.expectText(/\$217\.75/, "С4: the saved estimate keeps $217.75");
  const after = (await h.db()).estimates.find((e) => e.id === mine.id);
  h.expect(after.totalCents === 21775 && after.doc.settings.tax.enabled === true && after.doc.settings.tax.ratePpm === 88750, "С4: the stored estimate is as it was");
  await h.shot("saved-keeps-tax");
  // on again: the remembered rate, not a new one
  await settings();
  await tid("co-sales-tax").click();
  await rate().waitFor({ timeout: 3000 });
  h.expect((await rate().inputValue()) === "8.875", "on again: the same rate");

  // the phone's bigger text (1.25): the field grows with it (`ModeRow`), «10.875» is whole; the input's own text is not grown by
  // fontScale.cjs, so it is grown here
  await useFontScale(p, 1.25);
  await h.go(`/estimate/new?id=${mine.id}`);
  await tid("est-tax-row").waitFor({ timeout: 8000 });
  const big = tid("est-tax-rate").locator("input");
  await big.fill("10.875");
  await whole(big, 1.25, "10.875 in the bigger text");
  await big.scrollIntoViewIfNeeded();
  await h.shot("big-text");
};
