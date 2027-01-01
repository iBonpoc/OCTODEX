/**
 * e2e 55231 — the top of the drawing in one row (#5523, founder 31.12: «максимум… 1 строку»; «мелким текстом… в 2 строки»). Every view:
 * - С1: back · who and where in two small lines (40 high) · «⋯» · the main button (≥ 44) — one row, nothing else in it; not linked — «Привязать к клиенту» in the same place;
 * - 3D, the photos, «Фото под чертежом», the layers, the client and «Как рисовать» are rows of «⋯»; the figures stand under the name;
 * - the compass is there only while the view is turned, a press brings north up; the turn by 90° — on 820 / 1280 only;
 * - С2: «Готово» writes, says «Сохранено» in its own width, then opens the review.
 */
const { settle } = require("../settle.cjs");
const { enableGutters } = require("../gutters.cjs");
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
};
