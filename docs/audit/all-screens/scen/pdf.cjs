// PDF с демо-документом: документ из окна просмотра рисуется на листе Letter (816 px) целиком.
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const { openedDoc, watchPrint } = require(path.join(E2E, "docView.cjs"));
const { estAct } = require(path.join(E2E, "estimateMenu.cjs"));
const { invAct } = require(path.join(E2E, "invoiceMenu.cjs"));
const { rcptAct } = require(path.join(E2E, "receiptMenu.cjs"));

const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const doc = (name, title, key, press, extra = {}) => ({
  name, title: `PDF · ${title}`, kind: "pdf", keys: [key], full: true, tall: false, ...extra,
  run: async (h) => {
    await press(h, async () => { await watchPrint(h.page); });
    const html = await openedDoc(h.page);
    await h.page.setViewportSize({ width: 816, height: 1056 });
    await h.page.setContent(html, { waitUntil: "load" });
    await h.page.emulateMedia({ media: "print" });
    await h.page.addStyleTag({ content: "body{padding:40px !important;background:#fff}" });
  },
});
const { docsFor } = require(path.join(E2E, "gutters.cjs"));
// замер примера из демо → «Просмотр замера» → нужный документ
const gutters = (id) => async (h, watch) => {
  await h.go("/module/gutters/list");
  const m = await h.page.waitForFunction(() => {
    const g = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.moduleData?.gutters;
    const list = g && (g.measurements || Object.values(g).find(Array.isArray));
    return list && list[0] && list[0].id;
  }, null, { timeout: 8000 }).then((x) => x.jsonValue());
  await h.go(`/module/gutters/view?m=${encodeURIComponent(m)}`);
  await docsFor(h.page, id);
  await h.page.waitForTimeout(800);
  await watch();
  await h.page.getByTestId(id).locator("visible=true").first().getByRole("button").click();
};

module.exports = [
  doc("pdf-estimate", "смета", "/estimate/e6 PDF", async (h, w) => { await h.go("/estimate/e6"); await w(); await estAct(h.page, "pdf"); }),
  doc("pdf-invoice", "счёт", "/invoice/i1 PDF", async (h, w) => { await h.go("/invoice/i1"); await w(); await vis(h, "invoice-pdf").click(); }),
  doc("pdf-receipt", "чек", "/receipt/pay3 PDF", async (h, w) => { await h.go("/receipt/pay3"); await w(); await rcptAct(h.page, "pdf"); }),
  doc("pdf-credit-note", "кредит-нота", "/credit-note/cn-demo-1 PDF", async (h, w) => {
    await h.go("/credit-note/cn-demo-1"); await w();
    if (!(await h.page.getByTestId("cn-act-pdf").locator("visible=true").count())) await h.page.locator('[data-testid$="-more"]').locator("visible=true").first().getByRole("button").first().click();
    await vis(h, "cn-act-pdf").click();
  }),
  doc("pdf-work-order", "наряд на работу", "/job/j1 PDF", async (h, w) => { await h.go("/job/j1"); await w(); await vis(h, "job-pdf").click(); }),
  doc("pdf-gutters-client", "Gutters, клиенту", "modules/gutters/view/ViewScreen.tsx:650", gutters("view-pdf-client"), { moduleDemo: "on" }),
  doc("pdf-gutters-crew", "Gutters, бригаде", "modules/gutters/view/ViewScreen.tsx:750", gutters("view-pdf-crew"), { moduleDemo: "on" }),
  doc("pdf-gutters-shop", "Gutters, заказ в цех", "modules/gutters/view/ViewScreen.tsx:655", gutters("view-pdf-shop-order"), { moduleDemo: "on" }),
];
