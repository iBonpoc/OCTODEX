/**
 * e2e 4821 — «Открыть PDF» on the web shows the document, it does not print (#4821; founder 19.12: «Во многих местах я пытаюсь открыть
 * документ он сразу хочет его печатать»; DS Б11 «Просмотр документа»).
 * С1. ДАНО смета с позициями. КОГДА «PDF». ТОГДА виден просмотр `doc-view` с документом сметы; `print` не вызван.
 * С2. ДАНО счёт i1. КОГДА «Открыть PDF». ТОГДА просмотр счёта; `print` не вызван; «Закрыть» убирает просмотр.
 * С3. ДАНО квитанция. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
 * С3б. ДАНО кредит-нота cn-demo-1. КОГДА «⋯ → PDF». ТОГДА просмотр; `print` не вызван.
 * С5. ДАНО просмотр сметы. ТОГДА лист — A4 (210 мм) и целое число страниц A4 по высоте; лист уже экрана — весь лист по ширине экрана, «Увеличить»
 *     (`doc-view-mode`) — настоящий размер; помещается (820, 1280) — лист в настоящем размере, кнопки нет; Esc закрывает просмотр.
 * С4. ДАНО просмотр счёта. КОГДА «Печать / PDF». ТОГДА print вызван ровно один раз — только по нажатию.
 * С7 (#4887). ДАНО просмотр сметы на 2 листа закрыт. КОГДА открыт короткий счёт. ТОГДА лист счёта — одна страница A4, не высота прежнего листа.
 * С6 (#4852 PR2–PR3, DS §19.2б). ДАНО просмотр сметы, счёта и квитанции. ТОГДА документ v7: шапка, один главный блок, кнопок нет; шрифт Inter
 *     встроен и загружен в документе.
 * С6б (#4914 шаг 2). ДАНО витрина «Окна». КОГДА «Просмотр документа». ТОГДА образец — тот же лист v7 (`sheetPage`): шапка демо-компании, один главный блок, Inter загружен, кнопок нет;
 *     `print` не вызван.
 * Finds things by testID; waits on what it checks.
 */
const { estAct } = require("../estimateMenu.cjs");
const { rcptAct } = require("../receiptMenu.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const DB_KEY = "octo.db.v5";

/** С6: the opened document is v7 (the header, one key block, no buttons) and Inter is in it and loaded */
async function v7Doc(p) {
  await p.waitForFunction(
    () => {
      const d = document.querySelector('[data-testid="doc-view-frame"]')?.contentDocument;
      return !!d && !!d.fonts && d.fonts.status === "loaded" && !!d.querySelector("header.top");
    },
    null,
    { timeout: 8000 },
  );
  return p.evaluate(() => {
    const d = document.querySelector('[data-testid="doc-view-frame"]').contentDocument;
    return {
      keys: d.querySelectorAll("section.key").length,
      buttons: d.querySelectorAll("button, [role=button]").length,
      inter: [...d.fonts].some((f) => f.family.replace(/"/g, "") === "Inter" && f.status === "loaded"),
      family: getComputedStyle(d.body).fontFamily,
    };
  });
}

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
  const ev = await v7Doc(p);
  h.expect(ev.keys === 1 && ev.buttons === 0 && ev.inter, `С6: the estimate is v7 with Inter (${JSON.stringify(ev)})`);
  h.expect((await printCount(p)) === 0, "С1: nothing printed by «PDF»");
  await h.shot("estimate");
  // С5: the sheet is A4 (founder 19.12: «Это должен быть четко А4 лист») in whole pages; «Увеличить» — actual size; Esc closes
  const frame = await p.evaluate(() => {
    const f = document.querySelector('[data-testid="doc-view-frame"]');
    return { w: f.offsetWidth, h: f.offsetHeight };
  });
  const A4 = { w: (210 * 96) / 25.4, h: (297 * 96) / 25.4 };
  h.expect(Math.abs(frame.w - A4.w) <= 1, `С5: the sheet is A4 wide (${frame.w})`);
  const pages = frame.h / A4.h;
  h.expect(pages >= 1 && Math.abs(pages - Math.round(pages)) < 0.01, `С5: the sheet is whole A4 pages (${frame.h} = ${pages.toFixed(2)} pages)`);
  const sheetW = async () => (await p.getByTestId("doc-view-sheet").locator("visible=true").first().boundingBox()).width;
  const mode = p.getByTestId("doc-view-mode").locator("visible=true");
  const fit = await sheetW();
  h.expect(fit <= h.layout.width, `С5: the whole sheet fits the screen (${fit})`);
  if (fit < A4.w - 2) {
    await mode.first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="doc-view-sheet"]').getBoundingClientRect().width > 790);
    h.expect(Math.abs((await sheetW()) - A4.w) <= 2, "С5: «Увеличить» — the sheet at its actual size");
  } else h.expect((await mode.count()) === 0, "С5: the sheet fits at its actual size — nothing to zoom");
  await pressEscUntilClosed(p);
  await p.getByTestId("doc-view").waitFor({ state: "detached", timeout: 4000 });

  // С2 + С4: the invoice
  await h.go("/invoice/i1");
  await watchPrint(p);
  await vis("invoice-pdf").click();
  const inv = await openedDoc(p);
  h.expect(/INV-|Invoice|Счёт/.test(inv), "С2: the invoice's document is in the view"); // i18n-old: ok — any language of the document
  // С7 (#4887): the invoice's sheet is as tall as its own content in whole pages — not the stretched frame of the estimate before
  const invSheet = await p.evaluate(() => {
    const f = document.querySelector('[data-testid="doc-view-frame"]');
    const d = f.contentDocument;
    return { h: f.offsetHeight, content: Math.ceil(d.body.getBoundingClientRect().height) };
  });
  const invPages = Math.max(1, Math.ceil(invSheet.content / A4.h - 1e-6));
  h.expect(Math.abs(invSheet.h - invPages * A4.h) <= 1, `С7: the invoice sheet is ${invPages} page(s) of its content (${JSON.stringify(invSheet)})`);
  const iv = await v7Doc(p);
  h.expect(iv.keys === 1 && iv.buttons === 0, `С6: the invoice is v7 — one key block, no buttons (${JSON.stringify(iv)})`);
  h.expect(iv.inter && /^"?Inter/.test(iv.family), `С6: Inter is embedded and loaded in the invoice (${JSON.stringify(iv)})`);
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
    if (route.startsWith("/receipt/")) {
      const rv = await v7Doc(p);
      h.expect(rv.keys === 1 && rv.buttons === 0 && rv.inter, `С6: the receipt is v7 with Inter (${JSON.stringify(rv)})`);
    }
    h.expect((await printCount(p)) === 0, `С3: nothing printed by «PDF» on ${route}`);
    await closeDoc(p);
  }

  // #4914 step 2: the showcase's sample is the same v7 page (`sheetPage`) — the old docPage is gone
  await h.go("/settings/design-system/windows");
  await watchPrint(p); // a new page load drops the earlier print watch
  await vis("showcase-doc-view").getByRole("button").first().click();
  await openedDoc(p);
  const sv = await v7Doc(p);
  h.expect(sv.keys === 1 && sv.buttons === 0 && sv.inter, `С6б: the showcase's sample is v7 — one key block, Inter (${JSON.stringify(sv)})`);
  h.expect((await printCount(p)) === 0, "С6б: nothing printed by the showcase's sample");
  await closeDoc(p);
};
