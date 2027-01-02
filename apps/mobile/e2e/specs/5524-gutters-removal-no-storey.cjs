/**
 * e2e 5524 — the removal of the old system is one position, of no storey (#5457; the founder: «это отдельная строка… не может быть 1, 2, 3, 4 этаж… оценивая по
 * факту. И делаю это как одну позицию»). Every view.
 * С1. ДАНО в прайсе компании только цены по этажам, в замере снимают старое на 2-м этаже КОГДА из замера делают смету ТОГДА в ней одна строка демонтажа, 1 ea, без
 *     этажа и «Нет цены» — цена этажа не подставлена.
 * С2. ДАНО черновик прежней версии: строка «… · 2nd story», $450 из прайса КОГДА приложение открыли ТОГДА та же строка без этажа, $450, сумма сметы та же до цента.
 * С3. ДАНО отправленная смета прежней версии КОГДА приложение открыли ТОГДА в ней ничего не изменилось.
 * С4. ДАНО в прайсе четыре прежние позиции с этажами КОГДА открыли цены Gutters и создали недостающие ТОГДА позиция демонтажа одна, без цены; прежние и их цены целы.
 * The measurement is put in before the app loads (h.seed). Finds things by testID and the store; waits on what it checks.
 */
const { freeLead, autoEstimateOf, openView, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e5524";
const NAME = "Old gutter system removal";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const est = async (id) => (await state()).db.estimates.find((e) => e.id === id);
  const isOff = (l) => /work=system_removal/.test(l.source?.key || "");
  const off = (e) => e.doc.options.flatMap((o) => o.lines).filter(isOff);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await state(), lead = freeLead(st.db);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []), { id: M, label: null, status: "draft", propertyId: lead.propertyId ?? null, leadId: lead.id, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const run = (id, y, attrs) => ({ id: `${M}-${id}`, measurementId: M, kind: "run", geom: { a: [0, y], b: [360, y] }, attrs, confidence: "drawn" });
  g.elements = [...(g.elements || []), run("r1", 0, { story: 1 }), run("r2", 240, { story: 2, install: false })];
  st.db.moduleData.gutters = g;
  const ord = ["1st", "2nd", "3rd", "4th"];
  st.db.catalog = [...st.db.catalog.filter((c) => c.attributes?.work !== "system_removal"),
    ...[1, 2, 3, 4].map((s) => ({ id: `e2e-st-${s}`, kind: "labor", name: `${NAME}\u00a0· ${ord[s - 1]} story`, unit: "ea", priceCents: 30000 + s * 7500, attributes: { work: "system_removal", story: String(s) } }))];
  await h.seed(KEY, st);

  // С1
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openView(p);
  const eid = await autoEstimateOf(p, M);
  const made = off(await est(eid));
  h.expect(JSON.stringify(made.map((l) => [l.source.key, l.name, l.quantity, l.unit, l.unitPriceCents])) === JSON.stringify([["ea|work=system_removal", NAME, "1", "ea", 0]]), `С1: one line, no storey, no price: ${JSON.stringify(made)}`);
  await require("../estimateLine.cjs").open(h, eid);
  await tid(`est-title-${made[0].id}`).waitFor({ timeout: 8000 });
  await tid(`est-noprice-${made[0].id}`).waitFor({ timeout: 4000 });
  h.expect(/Нет цены/.test(await tid(`est-noprice-${made[0].id}`).innerText()), "С1: the line says «no price»");
  await tid(`est-title-${made[0].id}`).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await h.shot("no-price");

  // С2: the same estimate as the version before wrote it
  const before = await state(), e = before.db.estimates.find((x) => x.id === eid), key = "ea|story=2|work=system_removal", name = `${NAME}\u00a0· 2nd story`;
  for (const o of e.doc.options) {
    o.lines = o.lines.map((l) => (l.source ? { ...l, source: { ...l.source, engineVersion: "18" } } : l)).map((l) => {
      if (!isOff(l)) return l;
      const { noPrice, ...source } = l.source;
      return { ...l, name, unitPriceCents: 45000, catalogItemId: "e2e-st-2", source: { ...source, key, name, priceCents: 45000 } };
    });
    for (const s of o.sections) { delete s.rules; if (s.keys) s.keys = s.keys.map((k) => (/system_removal/.test(k) ? key : k)); }
  }
  e.totalCents += 45000;
  const old = structuredClone(e);
  await h.seed(KEY, before);
  await h.go("/today");
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === id).doc.options[0].lines.filter((l) => l.source).every((l) => l.source.engineVersion !== "18"), [KEY, eid], { timeout: 8000 }).catch(() => h.expect(false, "С2: the draft is counted by the rule of now"));
  const now = await est(eid);
  h.expect(JSON.stringify(off(now).map((l) => [l.id, l.source.key, l.name, l.quantity, l.unitPriceCents])) === JSON.stringify([[made[0].id, "ea|work=system_removal", NAME, "1", 45000]]), `С2: the same line, no storey, its price: ${JSON.stringify(off(now))}`);
  h.expect(now.totalCents === e.totalCents, `С2: the sum is the same: ${e.totalCents} → ${now.totalCents}`);
  await h.go(`/estimate/${eid}`);
  const said = p.getByText(NAME).locator("visible=true").first();
  await said.waitFor({ timeout: 8000 });
  h.expect((await said.innerText()) === NAME, `С2: no storey on the screen: ${await said.innerText()}`);
  await said.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await h.shot("estimate");

  // С3: the client has the one of the version before
  const mail = await state();
  mail.db.estimates = mail.db.estimates.map((x) => (x.id === eid ? { ...x, status: "sent", doc: old.doc, totalCents: old.totalCents } : x));
  await h.seed(KEY, mail);
  await h.go("/today");
  await h.go(`/estimate/${eid}`);
  await said.waitFor({ timeout: 8000 });
  h.expect((await said.innerText()).replace(/\s/g, " ") === name.replace(/\s/g, " "), `С3: on the screen too: ${JSON.stringify(await said.innerText())}`);
  h.expect(JSON.stringify((await est(eid)).doc) === JSON.stringify(old.doc) && (await est(eid)).totalCents === old.totalCents, "С3: the sent one is as it was");

  // С4
  await h.go("/module/gutters/prices");
  await tid("gpr-miss-labor.system_removal").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid*="labor.system_removal.story"]').count()) === 0, "С4: no rows by the storey");
  await tid("gpr-missing-n-action").getByRole("button").click();
  const row = tid("gpr-test-labor.system_removal");
  await row.waitFor({ timeout: 8000 });
  h.expect(/Нет цены/.test(await row.innerText()) && !/\$0/.test(await row.innerText()), `С4: made with no price (${await row.innerText()})`);
  // (the store is written a moment after the screen)
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.catalog.some((c) => c.attributes?.work === "system_removal" && !c.attributes.story), KEY, { timeout: 8000 });
  const items = (await state()).db.catalog.filter((c) => c.attributes?.work === "system_removal");
  h.expect(items.filter((c) => c.attributes.story).map((c) => `${c.attributes.story} ${c.priceCents}`).join() === "1 37500,2 45000,3 52500,4 60000", "С4: the four of before and their prices stay");
  h.expect(items.filter((c) => !c.attributes.story).length === 1, `С4: one of no storey: ${JSON.stringify(items)}`);
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await h.shot("prices");
};
