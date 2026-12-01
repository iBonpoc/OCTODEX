/**
 * e2e 360 — «Рабочие чертежи» (основатель 13.11, #1349; docs/specs/33-gutters-shop-drawings.md). Every view.
 * «Просмотр замера» → «Документы»:
 * - «Рабочие чертежи» → the menu «Бумага» (one row, founder 13.11: «объединить в одну»): «11×17» — a page of 11 × 17
 *   sheets, the plan G-1 and the schedules G-2 — in the company's document language (en; never the app's — ru here, #2158); «Letter» — the same sheets reduced whole;
 * - «Заказ материалов»: the supplier's order, in English, on Letter.
 * The web prints from a hidden frame: the spec catches the frame's HTML instead of the print dialog. Finds things by
 * testID; waits on what it checks (no pauses).
 */
const { skipLength, openView, docsFor, showSection } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const waitRuns = (n) => p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === n, [KEY, n], { timeout: 8000 });
  /** the next frame printed: its HTML (the print dialog is not opened) */
  const catchPrint = () =>
    p.evaluate(() => {
      window.__pdf = null;
      for (const f of document.querySelectorAll("iframe")) f.dataset.seen = "1";
      if (window.__printHooked) return;
      window.__printHooked = true;
      const add = document.body.appendChild.bind(document.body);
      document.body.appendChild = (el) => {
        const r = add(el);
        if (el.tagName === "IFRAME") el.contentWindow.print = () => {};
        return r;
      };
    });
  const framed = (ms) =>
    p
      .waitForFunction(
        () => {
          const f = [...document.querySelectorAll("iframe:not([data-seen])")].find((x) => x.contentDocument?.body?.innerHTML.includes("<svg"));
          if (f) window.__pdf = f.contentDocument.documentElement.outerHTML;
          return !!window.__pdf;
        },
        null,
        { timeout: ms },
      )
      .then(() => true, () => false);
  /** press where the button stands (the review slides in: a press on a moving button is cancelled) and read the frame */
  let shot = false;
  const printVia = async (id, choice) => {
    await docsFor(p, id); // #2989: the crew's documents are in «⋯ → Документы бригады»
    const btn = tid(id).getByRole("button");
    await btn.scrollIntoViewIfNeeded();
    await catchPrint();
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      await btn.click();
      // the paper's menu: the choice prints, and the menu goes
      if (choice) {
        // a press on a button still moving is cancelled: no menu — press again
        const open = await tid(choice).waitFor({ timeout: 3000 }).then(() => true, () => false);
        if (!open) continue;
        if (!shot) { shot = true; await h.shot("view-shop-paper"); }
        await tid(choice).click();
        await p.getByTestId(choice).waitFor({ state: "hidden", timeout: 5000 });
      }
      ok = await framed(i < 2 ? 3000 : 8000);
    }
    h.expect(ok, `${id}: a printed frame`);
    return p.evaluate(() => window.__pdf);
  };

  await h.go("/company/modules/gutters");
  await tid("module-gutters-enable").getByRole("button").click();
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
  // #2989 (founder 27.11): the card's «Документы» — only «Чертёж» and «Заказ материалов»; the shop drawings are in «⋯ → Документы бригады»
  await showSection(p, "view-docs"); // #3028: on «Сметы»
  await tid("view-docs").waitFor({ timeout: 8000 });
  const cardDocs = await p.getByTestId("view-docs").locator('[data-testid^="view-doc-"]').evaluateAll((es) => es.map((e) => e.dataset.testid));
  h.expect(JSON.stringify(cardDocs) === JSON.stringify(["view-doc-client", "view-doc-shop-order"]), `the card: «Чертёж» and «Заказ материалов» only (${cardDocs})`);
  await docsFor(p, "view-doc-shop");
  await tid("view-doc-shop").waitFor({ timeout: 8000 });
  h.expect((await tid("view-doc-crew").count()) === 1, "«Документы бригады»: the cut and the shop drawings");

  // the drawings at their own size: the plan, then the schedules — in the company's language (en), not the app's (ru) — #2158
  const d = await printVia("view-pdf-shop", "view-shop-paper-ansiB");
  h.expect(d.includes("@page{size:11in 17in"), "11 × 17 pages");
  h.expect((d.match(/<svg/g) || []).length >= 2, "a plan sheet and a schedules sheet");
  h.expect(d.includes(">G-1<") && d.includes(">G-2<"), "sheets G-1 and G-2");
  h.expect(/GUTTER LAYOUT PLAN/i.test(d) && /GUTTER SCHEDULE/i.test(d), "the plan and the schedule, in the company's language (en)");
  h.expect(!/[А-Яа-яЁё]/.test(d.replace(/<style[\s\S]*?<\/style>/g, "")), "no Russian word on the crew's sheets (the app is in Russian)");
  h.expect(d.includes(">1-1<") && d.includes(">1-2<") && d.includes(">90°<"), "two segments and the corner's angle");
  h.expect(/NOT FOR PERMIT/i.test(d), "«not for permit»");
  h.expect(!/\$\s?\d/.test(d), "no prices on the drawings");
  const pts = [...d.matchAll(/font-size="([\d.]+)"/g)].map((m) => (Number(m[1]) / 96) * 72);
  h.expect(Math.min(...pts) >= 10.99, `no text below 11 pt (${Math.min(...pts).toFixed(2)})`);

  // the same sheets reduced to Letter
  const l = await printVia("view-pdf-shop", "view-shop-paper-letter");
  h.expect(l.includes("@page{size:8.5in 11in"), "Letter pages");
  h.expect(l.includes('height="11.000in"') && /GUTTER LAYOUT PLAN/i.test(l), "the whole sheet reduced to the page");

  // the supplier's order: English, on Letter
  h.expect(!/[А-Яа-яЁё]/.test(l.replace(/<style[\s\S]*?<\/style>/g, "")), "no Russian word on the Letter sheets either (the app is in Russian)");
  const o = await printVia("view-pdf-shop-order");
  h.expect(o.includes("MATERIAL ORDER") && o.includes("SUPPLIER") && o.includes(">MO-1<"), "the order, in English");
  h.expect(o.includes("@page{size:8.5in 11in"), "the order on Letter");
  h.expect(!/[А-Яа-яЁё]/.test(o.replace(/<style[\s\S]*?<\/style>/g, "")), "no Russian word in the supplier's order (en)");
  h.expect(!/\$\s?\d/.test(o), "no prices in the order");
  await h.shot("view-shop-docs");
};
