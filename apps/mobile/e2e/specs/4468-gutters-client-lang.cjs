/**
 * e2e 4468 — смета клиенту на языке клиента (правило 7; #4468: «Anchor · пластиковый» в смете клиенту). Every view.
 * The app in Russian; «Цены и прайс» → «Создать позиции сразу» names the items in Russian (the app's language). A lead whose client
 * reads English → «Замер» → a run → «Готово»: the estimate's lines of the measurement are in English (no Cyrillic), each still on
 * its item (the item's price), and the total is the sum of the lines — only the names changed.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, openView, savedOnce, freeLead, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  const cyr = (s) => /[А-Яа-яЁё]/.test(s || "");
  const gutterItems = async () => ((await db()).catalog || []).filter((x) => x.attributes && (x.attributes.part || x.attributes.work));
  const ofM = (mid) => (l) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const lineCents = (l) => Math.floor(Number(l.quantity) * l.unitPriceCents + 0.5);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  // the items made from the price list: named in the app's language (Russian)
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  await tid("gpr-missing-n-action").getByRole("button").click();
  await waitFor(async () => (await gutterItems()).length > 10, "the missing items made");
  h.expect((await gutterItems()).some((x) => cyr(x.name)), "the items made are named in Russian (the app's language)");

  // a lead whose client reads English
  const d0 = await db();
  const lead = freeLead(d0);
  h.expect(!!lead, "the demo has a lead with no estimate");
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const en = (ps) => (Array.isArray(ps) ? ps.map((x) => ({ ...x, language: "en" })) : ps);
  st.db.leads = st.db.leads.map((l) => (l.id === lead.id ? { ...l, language: "en", people: en(l.people) } : l));
  st.db.customers = st.db.customers.map((c) => (c.id === lead.customerId ? { ...c, language: "en", people: en(c.people) } : c));
  // #5146: the end caps as a build before #5146 made a part the list has no row for — a sample, its made-up price written as the cost
  st.db.catalog = st.db.catalog.map((x) => (x.attributes?.part === "end_cap" ? { ...x, placeholder: true, costCents: 1500, vendorTaxBps: 0, markupBps: 0, priceCents: 1500 } : x));
  await h.seed(DB_KEY, st);

  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  const a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await waitFor(async () => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const est = async () => ((await db()).estimates || []).find((e) => (e.doc?.options ?? []).some((o) => o.lines.some(ofM(mid))));
  await waitFor(async () => !!(await est()), "«Готово»: the estimate came by itself");
  const e = await est();
  const lines = e.doc.options[0].lines.filter(ofM(mid));
  h.expect(lines.length > 0, "the measurement's lines are there");
  const ru = lines.filter((l) => cyr(l.name)).map((l) => l.name);
  h.expect(ru.length === 0, `every line is in the client's language — English (${JSON.stringify(ru)})`);
  // only the names: each line still on its item, at its price
  const cat = (await db()).catalog;
  const unbound = lines.filter((l) => !l.catalogItemId || !cat.some((x) => x.id === l.catalogItemId)).map((l) => l.name);
  h.expect(unbound.length === 0, `each line is on its item (${JSON.stringify(unbound)})`);
  h.expect(lines.every((l) => Number.isInteger(l.unitPriceCents) && l.unitPriceCents === l.source.priceCents), "each line's price is its item's (rule 8)");
  const set = e.doc.settings || {};
  const disc = set.discount || {};
  if (!(set.tax && set.tax.enabled) && !Number(disc.bps || disc.cents || disc.value || 0)) {
    const want = e.doc.options[0].lines.filter((l) => !l.optional).reduce((s, l) => s + lineCents(l), 0);
    h.expect(e.totalCents === want, `the total is the sum of the lines (${e.totalCents} vs ${want})`);
  }
  await h.shot("client-en");
  // #5146 (founder: «нет себестоимости… но написано только, что без цены»): a sample item has no cost — neither has its line, and the editor says so
  const sample = lines.filter((l) => cat.some((x) => x.id === l.catalogItemId && x.kind === "material" && x.placeholder));
  h.expect(sample.length > 0, "#5146: the drawing has a material the price list has no row for");
  h.expect(sample.every((l) => l.unitCostCents === undefined), `#5146: its line has no made-up cost (${JSON.stringify(sample.map((l) => [l.name, l.unitCostCents]))})`);
  await h.go(`/estimate/new?id=${encodeURIComponent(e.id)}`);
  await p.getByText(/[Нн]ет себестоимости/).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(true, "#5146: the editor says «Нет себестоимости»");
  await h.shot("no-cost");
};
