/**
 * e2e 4821 — «Открыть PDF» on the web shows the document, it does not print (#4821; founder 19.12: «Во многих местах я пытаюсь открыть
 * документ он сразу хочет его печатать»; DS Б11 «Просмотр документа»).
 * С1. ДАНО смета с позициями. КОГДА «PDF». ТОГДА виден просмотр `doc-view` с документом сметы; `print` не вызван.
 * С2. ДАНО счёт i1. КОГДА «Открыть PDF». ТОГДА просмотр счёта; `print` не вызван; «Закрыть» убирает просмотр.
 * С3. ДАНО квитанция. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
 * С3б. ДАНО кредит-нота cn-demo-1. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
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
  await closeDoc(p);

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
