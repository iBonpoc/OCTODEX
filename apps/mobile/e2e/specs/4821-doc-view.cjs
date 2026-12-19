/**
 * e2e 4821 — «Открыть PDF» on the web shows the document, it does not print (#4821; founder 19.12: «Во многих местах я пытаюсь открыть
 * документ он сразу хочет его печатать»; DS Б11 «Просмотр документа»).
 * С1. ДАНО смета с позициями. КОГДА «PDF». ТОГДА виден просмотр `doc-view` с документом сметы; `print` не вызван.
 * С2. ДАНО счёт i1. КОГДА «Открыть PDF». ТОГДА просмотр счёта; `print` не вызван; «Закрыть» убирает просмотр.
 * С3. ДАНО квитанция. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
 * С3б. ДАНО кредит-нота cn-demo-1. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
 * С5. ДАНО просмотр сметы на телефоне (390). ТОГДА документ читается по ширине экрана (лист не уже экрана); «Лист целиком»
 *     (`doc-view-mode`) — весь лист Letter, уменьшенный; Esc закрывает просмотр. То же на 820; на 1280 переключателя нет.
 * С4. ДАНО просмотр счёта. КОГДА «Печать / PDF». ТОГДА print вызван ровно один раз — только по нажатию.
 * Finds things by testID; waits on what it checks.
 */
const { estAct } = require("../estimateMenu.cjs");
const { rcptAct } = require("../receiptMenu.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  /** the record's «⋯» (DS Object template) → the item */
  const moreAct = async (id) => {
    await vis("cn-screen-more").getByRole("button").first().click();
    await vis(id).click();
  };
  await h.go("/today");
  const ids = await p.evaluate((k) => {
    const db = JSON.parse(localStorage.getItem(k)).db;
    const est = db.estimates.find((e) => e.doc && e.customerId && e.status !== "draft" && e.doc.options?.[0]?.lines?.length);
    return { est: est?.id };
  }, DB_KEY);
  h.expect(!!ids.est, "a sent estimate with lines in the demo");

  // С1: the estimate
  await h.go(`/estimate/${ids.est}`);
  await watchPrint(p);
  await estAct(p, "pdf");
  const est = await openedDoc(p);
  h.expect(/EST-/.test(est), "С1: the estimate's document is in the view");
  h.expect((await printCount(p)) === 0, "С1: nothing printed by «PDF»");
  await h.shot("estimate");
  // С5: a phone reads at the screen's width; «Лист целиком» — the whole sheet; Esc closes
  const sheetW = async () => (await p.getByTestId("doc-view-sheet").locator("visible=true").first().boundingBox()).width;
  const mode = p.getByTestId("doc-view-mode").locator("visible=true");
  if (h.layout.width < 1280) {
    // the frame's own width: the text laid out at the screen's width, or the paper's (8.5 in) drawn smaller
    const frameW = () => p.evaluate(() => document.querySelector('[data-testid="doc-view-frame"]').offsetWidth);
    const read = await frameW();
    h.expect(read <= h.layout.width && (await sheetW()) >= h.layout.width - 40, `С5: the text at the screen's width (${read})`);
    await mode.first().click();
    await openedDoc(p);
    const whole = await frameW();
    h.expect(whole === 816, `С5: «Лист целиком» is the whole Letter sheet (${whole})`);
  } else h.expect((await mode.count()) === 0, "С5: no switch at 1280 — the sheet itself");
  await p.keyboard.press("Escape");
  await p.getByTestId("doc-view").waitFor({ state: "detached", timeout: 4000 });

  // С2 + С4: the invoice
  await h.go("/invoice/i1");
  await watchPrint(p);
  await vis("invoice-pdf").click();
  const inv = await openedDoc(p);
  h.expect(/INV-|Invoice|Счёт/.test(inv), "С2: the invoice's document is in the view"); // i18n-old: ok — any language of the document
  h.expect((await printCount(p)) === 0, "С2: nothing printed by «Открыть PDF»");
  await h.shot("invoice");
  await p.getByTestId("doc-view-print").locator("visible=true").first().click();
  await p.waitForFunction(() => window.__prints === 1, null, { timeout: 3000 });
  h.expect((await printCount(p)) === 1, "С4: «Печать / PDF» prints once");
  await closeDoc(p);
  h.expect((await p.getByTestId("doc-view").count()) === 0, "С2: «Закрыть» removes the view");

  // С3: a receipt, a credit note — «⋯ → PDF»
  for (const [route, act] of [["/receipt/pay5", () => rcptAct(p, "pdf")], ["/credit-note/cn-demo-1", () => moreAct("cn-act-pdf")]]) {
    await h.go(route);
    await watchPrint(p);
    await act();
    await openedDoc(p);
    h.expect((await printCount(p)) === 0, `С3: nothing printed by «PDF» on ${route}`);
    await closeDoc(p);
  }
};
