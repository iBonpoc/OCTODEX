/**
 * e2e 360 — «Документы» замера (основатель 13.11, #1349; 27.11, #2989; 02.12, #3526: «старые подробные чертежи не надо… для бригады
 * не нужны»). Every view.
 * - the card's «Документы»: «Чертёж» and «Заказ материалов» only;
 * - «⋯ → Документы бригады»: the cut — the shop drawings G-1/G-2 are gone (no row, no paper menu);
 * - «Заказ материалов»: the supplier's order, in English, on Letter, no prices.
 * The web shows the document in the document view (#4821): the spec reads the view's HTML. Finds things by
 * testID; waits on what it checks (no pauses).
 */
const { skipLength, openView, docsFor, showSection, enableGutters, pickTool } = require("../gutters.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const waitRuns = (n) => p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === n, [KEY, n], { timeout: 8000 });
  /** press where the button stands (the review slides in: a press on a moving button is cancelled) and read the document view
   *  (#4821: nothing prints by itself); the view is closed again */
  const printVia = async (id) => {
    await docsFor(p, id); // #2989: the crew's documents are in «⋯ → Документы бригады»
    const btn = tid(id).getByRole("button");
    await btn.scrollIntoViewIfNeeded();
    await watchPrint(p);
    await btn.click();
    const html = await openedDoc(p, "<svg", 10000);
    h.expect((await printCount(p)) === 0, `${id}: nothing printed by itself`);
    await closeDoc(p);
    return html;
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.6;
  await stroke([x0, y], [x1, y]);
  await waitRuns(1);
  await stroke([x1, y], [x1, y + b.height * 0.2]);
  await waitRuns(2);
  await tid("draw-done").waitFor({ timeout: 8000 });
  await openView(p);
  // #2989 (founder 27.11): the card's «Документы» — only «Чертёж» and «Заказ материалов»; the crew's cut is in «⋯ → Документы бригады»
  await showSection(p, "view-docs"); // #3028: on «Сметы»
  await tid("view-docs").waitFor({ timeout: 8000 });
  const cardDocs = await p.getByTestId("view-docs").locator('[data-testid^="view-doc-"]').evaluateAll((es) => es.map((e) => e.dataset.testid));
  h.expect(JSON.stringify(cardDocs) === JSON.stringify(["view-doc-client", "view-doc-shop-order"]), `the card: «Чертёж» and «Заказ материалов» only (${cardDocs})`);
  await docsFor(p, "view-doc-crew");
  await tid("view-doc-crew").waitFor({ timeout: 8000 });
  h.expect((await tid("view-doc-shop").count()) === 0 && (await p.getByTestId("view-shop-paper-ansiB").count()) === 0, "«Документы бригады»: the cut only — no shop drawings (#3526)");
  await h.shot("crew-docs");

  // the supplier's order: English, on Letter
  const o = await printVia("view-pdf-shop-order");
  h.expect(o.includes("MATERIAL ORDER") && o.includes("SUPPLIER") && o.includes(">MO-1<"), "the order, in English");
  h.expect(o.includes("@page{size:8.5in 11in"), "the order on Letter");
  h.expect(!/[А-Яа-яЁё]/.test(o.replace(/<style[\s\S]*?<\/style>/g, "")), "no Russian word in the supplier's order (en)");
  h.expect(!/\$\s?\d/.test(o), "no prices in the order");
  await h.shot("view-shop-docs");
};
