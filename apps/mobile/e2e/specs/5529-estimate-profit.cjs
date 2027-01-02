/**
 * e2e 5529 — #5516, the founder's words of 30.12 («выручка минус себестоимость, получается прибыль», «прибыль, да, 48%»). Every view:
 * С1. ДАНО смета на $1,842.00 с налогом клиента, себестоимость $956.00 КОГДА открыт низ сметы ТОГДА «Выручка $1,842.00», «Себестоимость
 *     −$956.00», «Прибыль $886.00 (48%)», слов «маржа» и «наценка» нет;
 * С2. ДАНО она же КОГДА нажата «Себестоимость» и в ней «Wages» ТОГДА видно, из чего она, и открылась позиция «Wages»;
 * С3. ДАНО позиция без себестоимости КОГДА нажата «Себестоимость не вписана: 1 ›» ТОГДА открыто её поле; вписали — процент появился;
 * С4. ДАНО себестоимость больше выручки ТОГДА «Убыток −$114.00 (−6%)»;
 * С5. ДАНО карточка этой сметы ТОГДА «Прибыль $886 (48%)»; подписанная — те же числа, строки не нажимаются;
 * С6. ДАНО мастер или «Как увидит клиент» ТОГДА ни выручки, ни прибыли, ни «не вписана».
 * #5571: a draft is its editor — the card (С5, С7) is looked at on the SENT ones; «Сумма не посчитана» — on the draft's own screen.
 * С7. ДАНО скидка съела выручку ТОГДА карточка говорит «Убыток −$60», без процента; одни расходы — «Расходы $60», как низ; «Нет цены» — «Расходы», не «Убыток»; «Сумма не посчитана» — прибыли рядом нет.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, text, why) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.offsetParent && e.innerText.replace(/\s+/g, " ").trim() === x), [id, text], { timeout: 8000 }).catch(async () => h.expect(false, `${why}: «${text}» (${await flat(id)})`));

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const L = (id, group, name, unitPriceCents, unitCostCents, more) => ({ id, group, name, quantity: "1", unit: "ea", unitPriceCents, ...(unitCostCents === undefined ? {} : { unitCostCents }), ...more });
  const hid = { clientVisible: false };
  const lines = (ads) => [L("g", "material", 'Gutter 5", K-Style, White', 65000, 39000), L("d", "material", 'Downspout 2x3", White', 19200, 11600), L("i", "labor", "Gutter installation", 100000, 0), L("w", "service", "Wages", 0, 30000, hid), L("a", "service", "Ads", 0, ads, hid)];
  const make = (id, ls, more) => {
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.settings = { ...doc.settings, discount: null, tax: { enabled: true, rateBps: 950, groups: { service: true, labor: false, material: true } }, deposit: { kind: "none" } };
    doc.options = [{ ...doc.options[0], id: `${id}-o`, sections: undefined, lines: ls }];
    return { ...base, id, number: `EST-${id.slice(1)}`, title: "Front of the house", status: "draft", approval: undefined, countersign: undefined, token: undefined, sentAt: undefined, viewedAt: undefined, marginPct: null, totalCents: 192199, depositCents: undefined, createdBy: raw.db.me, doc, ...more }; // i18n-old: ok — a testID or a note, not the label
  };
  raw.db.estimates.push(make("e5529", lines(15000)), make("e5530", lines(undefined)), make("e5531", lines(115000)), make("e5532", lines(15000), { status: "approved", approval: { optionId: "e5532-o", addonIds: [], name: "Rosa", at: "2026-12-05T17:00:00Z" } }));
  const undecided = { source: { module: "gutters", key: "k5534", hash: "h", open: ["color"] } };
  const free0 = make("e5535", [L("g", "material", "Gutter", 10000, 6000)], { totalCents: 0 });
  free0.doc.settings.discount = { kind: "fixed", cents: 10000 };
  const unpriced = { source: { detached: true, noPrice: true } };
  raw.db.estimates.push(free0, make("e5536", [L("g", "material", "Gutter", 0, 6000, unpriced)], { totalCents: 0 }), make("e5533", [L("w", "service", "Wages", 0, 6000, hid)], { totalCents: 0 }), make("e5534", [L("g", "material", "Gutter", 65000, 39000), L("d", "material", "Downspout", 19200, 11600, undecided)], { marginPct: "40.0" })); // i18n-old: ok — a field, not a word
  await h.seed(KEY, raw);

  // С1
  await require("../estimateLine.cjs").open(h, "e5529");
  await tid("est-tot-own").waitFor({ timeout: 10000 });
  await says("est-tot-revenue", "Выручка $1,842.00", "С1: what the client pays without his tax");
  await says("est-own", "Себестоимость −$956.00", "С1: the cost");
  await says("est-tot-profit", "Прибыль $886.00 (48%)", "С1: the profit");
  h.expect(!/маржа|наценка/i.test(await flat("est-tot-own")), "С1: no «маржа», no «наценка»"); // i18n-old: ok — these words must be gone
  h.expect((await count("est-own-missing")) === 0, "С1: every cost is written — nothing is asked");
  await tid("est-tot-profit").scrollIntoViewIfNeeded();
  await h.shot("profit");

  // С2
  await tid("est-own").click();
  await says("est-own-material", "Материалы $506.00", "С2: the materials in one sum");
  await says("est-own-cost-w", "Wages $300.00", "С2: the wages");
  h.expect((await count("est-own-cost-i")) === 0, "С2: a line that costs $0 is not listed");
  const zone = await tid("est-own-cost-w").boundingBox();
  h.expect(zone.height >= 44, `С2: the row takes a finger (${Math.round(zone.height)})`);
  await tid("est-own-cost-w").scrollIntoViewIfNeeded();
  await h.shot("cost-open");
  await tid("est-own-cost-w").click();
  await tid("est-collapse-w").waitFor({ timeout: 5000 });

  // С3
  await require("../estimateLine.cjs").open(h, "e5530");
  await says("est-tot-profit", "Прибыль $1,036.00", "С3: no percent while a cost is not written");
  await says("est-own-missing", "Себестоимость не вписана: 1", "С3: how many");
  await tid("est-own-missing").scrollIntoViewIfNeeded();
  await h.shot("missing");
  await tid("est-own-missing").click();
  await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid="est-cost-a"]'), null, { timeout: 5000 });
  await p.locator('[data-testid="est-cost-a"] input').locator("visible=true").first().fill("150");
  await says("est-tot-profit", "Прибыль $886.00 (48%)", "С3: written — the percent is there at once");
  h.expect((await count("est-own-missing")) === 0, "С3: nothing more is asked");

  // С4
  await require("../estimateLine.cjs").open(h, "e5531");
  await says("est-tot-profit", "Убыток −$114.00 (−6%)", "С4: the loss");
  await tid("est-tot-profit").scrollIntoViewIfNeeded();
  await h.shot("loss");

  // С5 — the card: the client has these
  {
    await h.go("/today");
    const now = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    for (const e of now.db.estimates) if (["e5529", "e5533", "e5535", "e5536"].includes(e.id)) Object.assign(e, { status: "sent", sentAt: new Date().toISOString() });
    await h.seed(KEY, now);
  }
  await h.go("/estimate/e5529");
  await tid("estimate-screen-subtitle").waitFor({ timeout: 8000 });
  h.expect(/Прибыль \$886 \(48%\)/.test(await flat("estimate-screen-subtitle")), `С5: the card (${await flat("estimate-screen-subtitle")})`);
  await h.shot("card");
  await require("../estimateLine.cjs").open(h, "e5532");
  await says("est-tot-profit", "Прибыль $886.00 (48%)", "С5: a signed one — the same");
  await tid("est-own").click();
  await tid("est-own-cost-w").waitFor({ timeout: 3000 });
  h.expect((await tid("est-own-cost-w").getAttribute("role")) !== "button", "С5: a signed estimate's lines do not open");

  // С7
  const card = async (id) => {
    await h.go(`/estimate/${id}`);
    await tid("estimate-screen-subtitle").waitFor({ timeout: 8000 });
    return (await h.text()).replace(/\s+/g, " ");
  };
  const free = await card("e5535");
  h.expect(/Убыток −\$60(?!\.?\d)/.test(free) && !/Убыток −\$60 \(/.test(free), "С7: no revenue — the loss in money, no percent");
  await h.shot("no-revenue");
  const spent = await card("e5533");
  h.expect(/Расходы \$60(?!\.?\d)/.test(spent) && !/Убыток/.test(spent), "С7: expenses alone — what is spent, not a loss");
  await h.shot("expenses");
  const noPrice = await card("e5536");
  h.expect(/Нет цены/.test(noPrice) && /Расходы \$60(?!\.?\d)/.test(noPrice) && !/Прибыль|Убыток/.test(noPrice), "С7: «Нет цены» — no profit and no loss beside it");
  await require("../estimateLine.cjs").open(h, "e5533");
  await says("est-tot-profit", "Расходы $60.00", "С7: the bottom says the same");
  await require("../estimateLine.cjs").open(h, "e5535");
  await says("est-tot-profit", "Убыток −$60.00", "С7: the bottom says the same of a loss");
  await require("../estimateLine.cjs").open(h, "e5534");
  await require("../estimateLine.cjs").ready(h);
  await p.getByText("Сумма не посчитана").locator("visible=true").first().waitFor({ timeout: 8000 });
  // (a line says its own profit — what is looked at is the estimate's: its totals and the bar)
  const open = await p.locator('[data-testid="est-totals"], [data-testid="est-bar-total"]').locator("visible=true").allInnerTexts();
  h.expect(open.length > 0 && !/Прибыль|Убыток/.test(open.join(" ")), `С7: the sum is not counted — no profit beside it (${open.join(" ").replace(/\s+/g, " ")})`);
  await h.shot("not-counted");

  // С6
  await require("../estimateLine.cjs").open(h, "e5530");
  await tid("est-tot-own").waitFor({ timeout: 8000 });
  await require("../estimateLine.cjs").editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  h.expect(!/выручка|revenue|прибыль|profit|себестоимост|\bcost\b/i.test(await flat("est-client-view")), "С6: the client reads none of it");
  await h.seed("octo.role.v1", "tech");
  await require("../estimateLine.cjs").open(h, "e5530");
  await p.locator('[data-testid^="est-line-"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("est-tot-own").count()) === 0 && !/выручка|прибыль|не вписана/i.test(await h.text()), "С6: the technician — none of it");
};
