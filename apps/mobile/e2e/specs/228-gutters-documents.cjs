/**
 * e2e 228 — карточка замера: шапка, «⋯», «Документы» (основатель 11.11: «открываешь карточку чертежа — внутри
 * документы: заказ для поставщика, чертёж для бригады, документ для клиента»; docs/specs/33-gutters-workflow.md
 * П25.3 Б, Г, PR-H2; «Отправить» и история — H3). Every view.
 * - the head says whom for and where (the client's name, the address), the state («Подписан» — the same word as on
 *   «Замеры») and how it was measured («Рулетка»);
 * - «Документы» (#2989, founder 27.11): with an estimate — «Прикреплено к смете …»: the estimate's row opens it, «Чертёж» — «Уходит клиенту со
 *   сметой … · EN»; «Для бригады» (the cut and the number of parts) is in «⋯ → Документы бригады»; the photos strip; #4331: on «Обзор»
 *   the drawing folded to one line and «Что на доме» (the gutters, the downspout, the corner) — no «Подробно» any more;
 * - 820 / 1280 on its own page: two columns (the documents right of the sheet); the 1280 panel of «Замеры» — one column;
 * - no «Рулетка / Примерно» and no «Точность замера» (#768, #1764); «Дублировать» → the copy's card, «Без сметы», «Отменить» —
 *   the copy is gone; a press on whom → «Отвязать (в черновики)» → «Без клиента», «Черновик»; «Удалить» under a signed
 *   estimate says why not; a draft is deleted and «Отменить» brings it back.
 * Finds things by testID; waits on what it checks.
 */
const { pressWhenStill, stands, pressUndo, docsFor, showSection, enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const desktop = h.layout.width >= 1280;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const g = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  const text = async (id) => (await tid(id).innerText()).replace(/\n/g, " | ");
  const mid = () => new URL(p.url()).searchParams.get("m");
  const menu = async (item) => {
    const it = p.getByRole("menuitem", { name: item, exact: true }).locator("visible=true");
    await it.waitFor({ timeout: 5000 });
    await it.click();
    // the menu leaves before its item acts (#743): wait until it is gone
    await it.waitFor({ state: "hidden", timeout: 5000 });
  };
  const view = async (m) => {
    await h.go(`/module/gutters/view?m=${encodeURIComponent(m)}`);
    await tid("view-screen").waitFor({ timeout: 8000 });
    await stands(tid("view-head"));
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");

  const d0 = await db();
  const client = d0.customers.find((c) => d0.properties.some((q) => q.customerId === c.id));
  const place = d0.properties.find((q) => q.customerId === client.id);
  await p.waitForTimeout(400); // nothing left for the store to write (it writes on leaving within 250 ms)
  const est = await p.evaluate(({ k, propertyId }) => {
    const st = JSON.parse(localStorage.getItem(k));
    const at = (min) => new Date(Date.now() - min * 60000).toISOString();
    const M = (id, x) => ({ id, label: null, status: "ready", propertyId, leadId: null, accuracy: "tape", ...x });
    const run = (id, m, a, b) => ({ id, measurementId: m, kind: "run", geom: { a, b }, attrs: {}, confidence: "drawn" });
    st.db.moduleData = st.db.moduleData || {};
    st.db.moduleData.gutters = {
      measurements: [M("e2e228-signed", { updatedAt: at(2) }), M("e2e228-free", { updatedAt: at(1) })],
      elements: [
        run("e2e228-r1", "e2e228-signed", [0, 0], [240, 0]),
        run("e2e228-r2", "e2e228-signed", [240, 0], [240, 120]),
        { id: "e2e228-d1", measurementId: "e2e228-signed", kind: "downspout", geom: { runId: "e2e228-r2", atIn: 100 }, attrs: {}, confidence: "drawn" },
        run("e2e228-r3", "e2e228-free", [0, 0], [180, 0]),
      ],
    };
    const base = st.db.estimates.find((e) => e.doc?.options?.[0]?.lines?.length);
    const e = JSON.parse(JSON.stringify(base));
    e.id = "e2e228-est";
    e.status = "approved";
    e.doc.options[0].lines[0].source = { module: "gutters", measurementId: "e2e228-signed", at: at(3) };
    st.db.estimates.push(e);
    localStorage.setItem(k, JSON.stringify(st));
    return { id: e.id, number: e.number || "" };
  }, { k: DB_KEY, propertyId: place.id });

  // the head and «Документы» of a signed measurement
  await view("e2e228-signed");
  // #2995: the object frame — the name is the screen's title, the address the header's line
  h.expect((await text("screen-title")).includes(client.name) && (await text("view-head-address")).includes(place.address), `whom for and where (${await text("screen-title")} / ${await text("view-head-address")})`);
  h.expect(/Подписан/.test(await text("view-head-status")), `the state (${await text("view-head-status")})`);
  h.expect((await tid("view-accuracy").count()) === 0, "no «Рулетка / Примерно» in the head (#768, #1764)"); // i18n-old: ok — checks the old words are gone
  await showSection(p, "view-docs"); // #3028: «Документы» on «Сметы»
  await tid("view-docs").waitFor({ timeout: 5000 });
  await h.shot("head");
  h.expect(/Прикреплено к смете/.test(await text("view-docs")), `«Прикреплено к смете …» (${await text("view-docs")})`);
  h.expect(/Чертёж/.test(await text("view-doc-client")) && /со сметой .* · EN/.test(await text("view-doc-client")), `«Чертёж»: goes with the estimate, in English (${await text("view-doc-client")})`);
  h.expect((await tid("view-doc-crew").count()) === 0, "no crew's document on the card (#2989)");
  await docsFor(p, "view-doc-crew");
  h.expect(/Для бригады/.test(await text("view-doc-crew")) && /деталей: \d+/.test(await text("view-doc-crew")), `the crew's: the cut, in «⋯ → Документы бригады» (${await text("view-doc-crew")})`);
  await docsFor(p, "view-docs");
  await showSection(p, "view-photos"); // #3028: the photos on «Фото»
  h.expect((await tid("view-photos").count()) === 1, "the photos");
  await showSection(p, "view-house"); // #4331: the drawing (folded) and «Что на доме» on «Обзор»
  await tid("view-house-gutter-0").waitFor({ timeout: 5000 });
  h.expect(/2 участка/.test(await text("view-house-gutter-0")) && (await tid("view-house-ds-0").count()) === 1 && (await tid("view-house-corners").count()) === 1, `#4331 «Что на доме»: the gutters, the downspout, the corner (${await text("view-house")})`);
  h.expect((await p.getByTestId("view-details").count()) === 0 && (await p.getByTestId("view-parts").count()) === 0, "#4331 no «Подробно», no parts list on the card");
  // #3028: on its own screen the documents are a section of their own («Сметы»); two columns are the 1280 panel's (below)
  h.expect((await tid("view-drawing-fold").count()) === 1, "the drawing on «Обзор», folded (#4331)");
  await h.shot("card");
  // #4865 (founder 19.12): the document rows open as a WHOLE row — a «›» at the end, no «Открыть» button inside
  await showSection(p, "view-doc-client");
  await tid("view-docs").scrollIntoViewIfNeeded();
  await h.shot("docs");
  for (const id of ["view-doc-client", "view-doc-shop-order"]) {
    if (id === "view-doc-client") h.expect((await tid(id).count()) === 1, "the drawing's document row is on the card");
    if (!(await tid(id).count())) continue;
    h.expect((await tid(id).getByRole("button", { name: "Открыть" }).count()) === 0, `${id}: no «Открыть» button`);
    const rowBox = await tid(id).getByRole("button").first().boundingBox();
    const whole = await tid(id).boundingBox();
    h.expect(rowBox && whole && rowBox.width >= whole.width - 2, `${id}: the press covers the whole row (${rowBox?.width} of ${whole?.width})`);
  }
  // the estimate's row: the estimate
  await showSection(p, "view-doc-estimate"); // #3028: on «Сметы»
  await pressWhenStill(tid("view-doc-estimate").getByRole("button"));
  await waitFor(() => new RegExp(`/estimate/${est.id}$`).test(new URL(p.url()).pathname), `the client's document is the estimate (${p.url()})`);

  // «Удалить» under a signed estimate: the item is there, the press says why not
  await view("e2e228-signed");
  await tid("view-more").getByRole("button").click();
  await menu("Удалить замер");
  await waitFor(async () => /подписанная смета/.test(await p.locator("body").innerText()), "a signed one is not deleted: it says why");
  h.expect((await g()).measurements.some((m) => m.id === "e2e228-signed"), "still there");

  // «⋯» has no «Точность замера» any more (#768, #1764)
  await view("e2e228-free");
  await tid("view-more").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Дублировать", exact: true }).waitFor({ timeout: 3000 });
  h.expect((await p.getByRole("menuitem", { name: "Точность замера", exact: true }).count()) === 0, "no «Точность замера» in «⋯»"); // i18n-old: ok — the old item must be gone
  await pressEscUntilClosed(p);
  await p.getByRole("menuitem", { name: "Дублировать", exact: true }).waitFor({ state: "detached", timeout: 3000 });

  // «Дублировать» → the copy's card; «Отменить» — gone
  await tid("view-more").getByRole("button").click();
  await menu("Дублировать");
  await waitFor(() => !!mid() && mid() !== "e2e228-free", "the copy's card opens");
  const copy = mid();
  await tid("view-screen").waitFor({ timeout: 8000 });
  await waitFor(async () => { const x = await g(); return x.measurements.some((m) => m.id === copy && m.propertyId === place.id && m.status === "draft") && x.elements.filter((e) => e.measurementId === copy).length === 1; }, "a draft copy: the same address, its own gutter");
  // #4677: the job's estimate is the original's — the copy's head says no «Без сметы из замера» (it argued with that estimate): no state word
  await waitFor(async () => (await tid("view-head-status").count()) === 0 || /^Без сметы$/.test((await text("view-head-status")).trim()), "the copy: no word that argues with the job's estimate");
  await h.shot("copy");
  await pressUndo(p);
  await waitFor(async () => !(await g()).measurements.some((m) => m.id === copy), "«Отменить»: the copy is gone");

  // «⋯ → Отвязать (в черновики)» (#2995: no menu of its own on the name)
  await view("e2e228-free");
  await tid("view-more").getByRole("button").click();
  await menu("Отвязать (в черновики)");
  await waitFor(async () => { const m = (await g()).measurements.find((x) => x.id === "e2e228-free"); return !!m && !m.propertyId && !m.leadId; }, "unlinked");
  // #4795: a draft with no address is titled «Черновик» — the chip does not say it twice; with an address the chip says it
  const said = async (id) => ((await tid(id).count()) ? (await text(id)).trim() : "");
  await waitFor(async () => { const title = await said("screen-title"), chip = await said("view-head-status"); return !!title && !title.includes(client.name) && (title.split("|").map((x) => x.trim()).filter(Boolean)[0] === "Черновик" ? chip === "" : /Черновик/.test(chip)); }, "the head: not the client's any more, «Черновик» once (#3028: a draft is named by its address; #4795)");

  // a draft is deleted; «Отменить» brings it back
  await tid("view-more").getByRole("button").click();
  await menu("Удалить замер");
  await waitFor(async () => !(await g()).measurements.some((m) => m.id === "e2e228-free"), "deleted");
  await waitFor(async () => (await tid("view-screen").count()) === 0, "the card is left");
  await pressUndo(p);
  await waitFor(async () => (await g()).measurements.some((m) => m.id === "e2e228-free"), "«Отменить»: it is back");

  // 1280: the same card in the panel of «Замеры» — one column
  if (desktop) {
    await h.go("/module/gutters/list");
    await tid("measurement-e2e228-signed").click();
    await tid("list-panel").getByTestId("view-docs").waitFor({ timeout: 8000 });
    const a = await tid("list-panel").getByTestId("view-drawing-fold").boundingBox();
    const d = await tid("list-panel").getByTestId("view-docs").boundingBox();
    // #4331: the drawing's line is under «Что на доме» now — one column: the same left edge, one above the other
    h.expect(Math.abs(d.x - a.x) < 2 && (d.y > a.y + a.height - 2 || a.y > d.y + d.height - 2), "the panel: one column (the documents and the drawing one under the other)");
    await h.shot("panel");
  }
};
