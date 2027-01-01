/**
 * e2e 55231 — the top of the drawing in one row (#5523, founder 31.12: «максимум… 1 строку»; «мелким текстом… в 2 строки»). Every view:
 * - С1: back · who and where in two small lines (40 high) · «⋯» · the main button (≥ 44) — one row, nothing else in it; not linked — «Привязать к клиенту» in the same place;
 * - 3D, the photos, «Фото под чертежом», the layers, the client and «Как рисовать» are rows of «⋯»; the figures stand under the name;
 * - the compass is there only while the view is turned, a press brings north up; the turn by 90° — on 820 / 1280 only;
 * - С2: «Готово» writes, says «Сохранено» in its own width, then opens the review.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, skipLength } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e55231", N = "e2e55231n";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const wide = h.layout.width >= 744;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const prop = st.db.properties.find((x) => (x.address || "").trim() && st.db.customers.some((c) => c.id === x.customerId && (c.name || "").trim()));
  const who = st.db.customers.find((c) => c.id === prop.customerId).name.trim();
  const now = new Date().toISOString();
  for (const [id, propertyId] of [[M, prop.id], [N, null]]) {
    g.measurements = [...g.measurements, { id, label: null, status: "draft", propertyId, leadId: null, accuracy: "tape", updatedAt: now }];
    g.elements = [...g.elements, ...[[[0, 0], [360, 0]], [[360, 0], [360, 240]]].map(([a, b], i) => ({ id: `${id}-w${i}`, measurementId: id, kind: "run", geom: { a, b }, attrs: { story: 1 }, confidence: "drawn" }))];
  }
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const open = async (id) => {
    await h.go(`/module/gutters/draw?m=${id}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await tid("draw-summary").waitFor({ timeout: 6000 });
    await settle(p);
  };
  const box = async (loc) => loc.first().boundingBox();
  const mid = (b) => b.y + b.height / 2;
  const main = () => p.locator('[data-testid="draw-done"], [data-testid^="draw-estimate-"]').locator("visible=true").getByRole("button");

  // linked: who and where
  await open(M);
  const name = tid("draw-place").getByRole("button");
  const text = await name.innerText();
  h.expect(text.includes(who) && text.includes(prop.address.trim()), `the name and the address are both there («${text.replace(/\n/g, " / ")}»)`);
  const parts = { back: await box(tid("draw-back")), name: await box(name), more: await box(tid("draw-who")), main: await box(main()) };
  const ys = Object.values(parts).map(mid);
  h.expect(Math.max(...ys) - Math.min(...ys) < 3, "С1 back, the name, «⋯» and the main button stand in one row");
  h.expect(Math.abs(parts.name.height - 40) <= 1, `the name is as high as a button of the header (${parts.name.height})`);
  h.expect(parts.main.height >= 44, `the main button is ≥ 44 (${parts.main.height})`);
  h.expect(parts.name.x + parts.name.width <= parts.more.x + 1, "the name does not run into «⋯»");
  for (const id of ["draw-photos-btn", "draw-3d-toggle", "draw-help", "draw-north"]) h.expect(!(await tid(id).count()), `no ${id} over the drawing`);
  const sum = await box(tid("draw-summary"));
  h.expect(sum.y >= parts.name.y + parts.name.height && Math.abs(sum.x - parts.back.x) < 20, "the figures stand under the name, at the left");
  await h.shot("head");

  // «⋯»
  await tid("draw-who").getByRole("button").click();
  const menu = p.getByRole("menu").locator("visible=true").first();
  await menu.waitFor({ timeout: 4000 });
  const rows = (await menu.getByRole("menuitem").allInnerTexts()).map((x) => x.trim());
  for (const w of ["Обвести по фото", "Показать в 3D", "Слои…", "Сменить клиента…", "Как рисовать", "Удалить замер", ...(wide ? [] : ["Фото объекта"])]) h.expect(rows.some((x) => x.startsWith(w)), `«⋯» has «${w}» (${rows.join(" | ")})`);
  h.expect(rows.at(-1) === "Удалить замер", "the deletion is the last row");
  h.expect((await tid("menu-foot").innerText()).includes("сохраняется сам"), "«⋯» says the drawing saves itself");
  const icons = await menu.getByRole("menuitem").evaluateAll((rs) => rs.every((r) => { const i = r.querySelector("svg"), w = [...r.querySelectorAll("*")].find((e) => !e.childElementCount && e.textContent); return i && w && i.getBoundingClientRect().right <= w.getBoundingClientRect().left; }));
  h.expect(icons, "every icon of the menu stands left of its word");
  await h.shot("menu");
  await p.getByRole("menuitem", { name: "Показать в 3D" }).click();
  await tid("draw-3d-toggle").getByRole("button").click(); // «План» — the way back stands on the volume
  await tid("draw-surface").waitFor({ timeout: 5000 });

  // the turn and the compass
  h.expect((await tid("draw-turn").count()) === (wide ? 1 : 0), "the turn by 90° — on a wide screen only");
  {
    const fl = (await tid("draw-float").count()) ? await box(tid("draw-float")) : null;
    const hit = fl && await p.evaluate((f) => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"]')].map((e) => e.getBoundingClientRect()).some((r) => r.width + r.height > 0 && r.left < f.x + f.width && r.right > f.x && r.top < f.y + f.height && r.bottom > f.y), fl);
    h.expect(!hit, "no round button lies on the drawing");
  }
  if (wide) {
    await tid("draw-turn").getByRole("button").click();
    await tid("draw-north").getByRole("button").click();
    await p.getByTestId("draw-north").waitFor({ state: "detached", timeout: 5000 });
    h.expect(true, "the compass comes with the turn, a press brings north up and it goes");
  }

  // not linked: the link stands in the same place; «Готово»
  await open(N);
  const link = tid("draw-to-lead").getByRole("button");
  const lb = await box(link);
  h.expect(Math.abs(lb.x - parts.name.x) < 2 && Math.abs(lb.height - parts.name.height) <= 1, "«Привязать к клиенту» stands where the name does");
  h.expect(/Привязать\s+к клиенту/.test(await link.innerText()), "the link is said in two lines");
  const done = tid("draw-done").getByRole("button");
  const w0 = (await box(done)).width;
  await done.click();
  await tid("btn-saved").waitFor({ timeout: 3000 });
  h.expect(/Сохранено/.test(await tid("btn-saved").innerText()), "С2 the pressed button says «Сохранено»");
  h.expect(Math.abs((await box(done)).width - w0) < 1, "its width does not change");
  await tid("view-screen").waitFor({ timeout: 8000 });

  // a long name and address: each line with its own «…», the page no wider than the screen (also 375)
  const long = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const q = long.db.properties.find((x) => x.id === prop.id);
  Object.assign(q, { address: "12345 Long Canyon Ranch Road", city: "Rancho Cucamonga" });
  long.db.customers.find((c) => c.id === q.customerId).name = "Christopher Montgomery-Williams Construction & Roofing Services";
  await h.go("/today");
  await h.seed(KEY, long);
  await open(M);
  for (const w of h.layout.width === 390 ? [390, 375] : [h.layout.width]) {
    await p.setViewportSize({ width: w, height: p.viewportSize().height });
    await settle(p);
    const nb = await box(tid("draw-place").getByRole("button")), mb = await box(tid("draw-who")), pg = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    h.expect(nb.x + nb.width <= mb.x + 1 && pg[0] <= pg[1], `${w}: a long name gives way to «⋯», the page is not wider than the screen (${Math.round(nb.x + nb.width)} ≤ ${Math.round(mb.x)}, ${pg})`);
    h.expect(Math.abs(nb.height - 40) <= 1, `${w}: …and stays in two lines of one button (${nb.height})`);
  }
  await h.shot("long-name");
  await p.setViewportSize({ width: h.layout.width, height: p.viewportSize().height });

  // the phone refuses the record: no «Сохранено», no way on, it is said; room made — the same button works (№1)
  const est = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.estimates.filter((e) => !e.deletedAt).length, KEY);
  const n0 = await est();
  const step = () => p.locator('[data-testid^="draw-estimate-"]').locator("visible=true").first().getByRole("button");
  await p.evaluate((k) => { const real = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (key, v) { if (key === k) throw new DOMException("full", "QuotaExceededError"); return real.call(this, key, v); }; }, KEY);
  await tid("draw-tool-line").getByRole("button").click(); // something to write: a gutter more
  const sf = await p.getByTestId("draw-canvas").locator("visible=true").first().boundingBox();
  await p.mouse.move(sf.x + sf.width * 0.3, sf.y + sf.height * 0.3);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(sf.x + sf.width * (0.3 + 0.02 * i), sf.y + sf.height * 0.3);
  await p.mouse.up();
  await skipLength(p);
  await step().click();
  await tid("toast").filter({ hasText: "не записал" }).first().waitFor({ timeout: 6000 });
  h.expect((await p.getByTestId("btn-saved").count()) === 0 && (await tid("draw-surface").count()) === 1, "refused by the phone: no «Сохранено», the drawing stays");
  await p.evaluate(() => window.__room());

  // «Смета» twice and «⋯» at once: one estimate, no menu over it (№2, №7)
  await step().click();
  await tid("btn-saved").waitFor({ timeout: 5000 });
  await step().click({ force: true }).catch((e) => { if (!/Timeout|not enabled/.test(String(e))) throw e; });
  await tid("draw-who").getByRole("button").click();
  await p.waitForURL(/\/estimate\//, { timeout: 10000 });
  await settle(p);
  h.expect((await est()) === n0 + 1, `one estimate (${n0} → ${await est()})`);
  h.expect((await p.getByRole("menu").locator("visible=true").count()) === 0, "no menu of the drawing over the estimate");

  // «‹» while «Сохранено» stands: back wins, nothing opens over (№7)
  await open(N);
  await tid("draw-done").getByRole("button").click();
  await tid("btn-saved").waitFor({ timeout: 5000 });
  await tid("draw-back").getByRole("button").click();
  await p.waitForFunction(() => !/\/gutters\/draw/.test(location.pathname), null, { timeout: 6000 });
  const url = p.url();
  await p.waitForFunction(([t0, n]) => Date.now() - t0 > n, [Date.now(), 1200], { polling: 50, timeout: 4000 }); // longer than the mark stands
  h.expect(p.url() === url && (await tid("view-screen").count()) === 0, "«‹» wins: the review does not open over it");

  // «‹» pressed while «Готово» still writes (both in one turn of the page: the write cannot have ended): remembered, the way out is back
  await open(N);
  await p.evaluate(() => {
    const press = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].filter((e) => e.getClientRects().length).pop().querySelector('button, [role="button"]').click();
    press("draw-done");
    press("draw-back");
  });
  await p.waitForFunction(() => !/\/gutters\/draw/.test(location.pathname), null, { timeout: 6000 });
  h.expect((await tid("view-screen").count()) === 0 && !/gutters\/view/.test(p.url()), "«‹» during the write: back, not the review");

  // refused and said → written since → refused again: said again, the drawing is not left behind in silence
  await open(M);
  const full = () => p.evaluate((k) => { const real = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = real; }; Storage.prototype.setItem = function (key, v) { if (key === k) throw new DOMException("full", "QuotaExceededError"); return real.call(this, key, v); }; }, KEY);
  const kept = () => p.evaluate(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m).length, [KEY, M]);
  const more = async (y) => {
    const s = await p.getByTestId("draw-canvas").locator("visible=true").first().boundingBox();
    await p.mouse.move(s.x + s.width * 0.3, s.y + s.height * y);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(s.x + s.width * (0.3 + 0.02 * i), s.y + s.height * y);
    await p.mouse.up();
    await skipLength(p);
  };
  const said = tid("toast").filter({ hasText: "выйти без записи" });
  await tid("draw-tool-line").getByRole("button").click();
  const k0 = await kept();
  await full();
  await more(0.42);
  await tid("draw-back").getByRole("button").click();
  await said.first().waitFor({ timeout: 6000 });
  await p.evaluate(() => window.__room());
  await said.first().waitFor({ state: "detached", timeout: 9000 });
  await more(0.5);
  await p.waitForFunction(([k, m, n]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m).length >= n, [KEY, M, k0 + 2], { timeout: 6000 });
  await full();
  await more(0.58);
  await tid("draw-back").getByRole("button").click();
  await said.first().waitFor({ timeout: 6000 });
  h.expect((await tid("draw-surface").count()) === 1, "refused again after a write that landed: said again, still on the drawing");
  await p.evaluate(() => window.__room());
};
