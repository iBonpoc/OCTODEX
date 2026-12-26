/**
 * e2e 166 — C5 for the estimate PDF (docs/specs/33-gutters-estimate.md П23.10). Every view.
 * The PDF of an unsigned estimate goes to the client by hand: the same check as «Отправить клиенту» (П23.9).
 * - a draft with a «нет цены» line: «PDF» opens the check «Нельзя отправить», no «Всё равно скачать PDF», no PDF is made;
 *   «Изменить смету» is the way out;
 * - a draft with only a test price: «Проверьте перед отправкой» → «Всё равно скачать PDF» → the PDF, without module words;
 * - a sent (not signed) one with only a sample price: the PDF at once — the price reminder is said once, before the first
 *   send (#1873, the audit 16.11), a sent estimate has had it;
 * - a signed estimate: the PDF at once (a copy of what was signed, no check).
 * The core reads only the source flags — the estimates are seeded, no module needed. By testID; waits on what it checks.
 */
const { estMore, estAct, estHas } = require("../estimateMenu.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the document view comes within `ms` (#4821: the PDF opens in the view, nothing prints by itself) */
  const docShown = (ms) =>
    p.waitForFunction(() => !!document.querySelector('[data-testid="doc-view"]'), null, { timeout: ms }).then(() => true, () => false);
  const pressPdf = () => estAct(p, "pdf");

  await h.go("/today");
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const src = (x) => ({ module: "gutters", key: `k.${Math.random()}`, ...x });
    const line = (lid, name, x) => ({ id: lid, group: "material", name, quantity: "10", unit: "ft", unitPriceCents: 500, ...x });
    const make = (id, number, status, lines, extra = {}) => {
      const doc = JSON.parse(JSON.stringify(base.doc));
      doc.options = [{ ...doc.options[0], lines }];
      s.db.estimates.push({ ...base, id, number, status, token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, doc, ...extra });
    };
    const tp = () => line("l-tp", "Gutter 5in K", { unitPriceCents: 700, source: src({ testPrice: true, priceCents: 700 }) });
    make("e-e2e-166a", "EST-1661", "draft", [line("l-own", "Own line", {}), line("l-np", "Downspout 3x4", { unitPriceCents: 0, source: src({ noPrice: true }) }), tp()]);
    make("e-e2e-166b", "EST-1662", "draft", [line("l-own", "Own line", {}), line("l-g", "Gutter 5in K", { source: src({ gone: true }) })]);
    make("e-e2e-166e", "EST-1665", "draft", [line("l-own", "Own line", {}), tp()]);
    make("e-e2e-166d", "EST-1664", "sent", [line("l-own", "Own line", {}), tp()], { token: "e2e166sent0000000000000000000000", sentAt: new Date().toISOString() });
    const opt = base.doc.options[0].id;
    make("e-e2e-166c", "EST-1663", "approved", [line("l-own", "Own line", {}), tp()], { approval: { optionId: opt, addonIds: [], signerName: "Test Client", at: new Date().toISOString(), channel: "on_site" } });
    localStorage.setItem(k, JSON.stringify(s));
  }, DB_KEY);

  // «нет цены»: no PDF, only «Изменить смету»
  await h.go("/estimate/e-e2e-166a");
  await watchPrint(p);
  await pressPdf();
  await tid("pdf-check-blocked").waitFor({ timeout: 8000 });
  h.expect(/Downspout 3x4/.test(await tid("pdf-check-noPrice").innerText()), "the «нет цены» line by name");
  h.expect((await tid("pdf-check-force").count()) === 0, "no «Всё равно скачать PDF» while a line has no price");
  h.expect((await tid("pdf-check-edit").count()) === 1, "«Изменить смету» is the way out");
  // a PDF would open the document view right after the press — nothing must come within 1 s
  h.expect(!(await docShown(1000)), "no PDF with a «нет цены» line");
  h.expect((await printCount(p)) === 0, "nothing printed with a «нет цены» line");
  await h.shot("blocked");
  await tid("pdf-check-edit").getByRole("button").click();
  await p.waitForURL(/\/estimate\/new\?id=e-e2e-166a/, { timeout: 8000 });

  // #5428: a line still on an example price — as an empty one: no «Всё равно»
  await h.go("/estimate/e-e2e-166e");
  await watchPrint(p);
  await pressPdf();
  await tid("pdf-check-blocked").waitFor({ timeout: 8000 });
  h.expect((await tid("pdf-check-testPrice").count()) === 1 && (await tid("pdf-check-force").count()) === 0, "an example price: listed, no «Всё равно»");
  h.expect((await tid("pdf-check-edit").count()) === 1, "a line on no item: the way out is the editor");

  // only a line not in the measurement: confirm → the PDF
  await h.go("/estimate/e-e2e-166b");
  await watchPrint(p);
  await pressPdf();
  await tid("pdf-check-review").waitFor({ timeout: 8000 });
  h.expect((await tid("pdf-check-gone").count()) === 1, "the line not in the measurement is listed");
  h.expect((await p.getByTestId("doc-view").count()) === 0, "no PDF before the confirmation");
  await h.shot("review");
  await tid("pdf-check-force").getByRole("button").click();
  const pdf = await openedDoc(p, "Gutter 5in K");
  h.expect(/Gutter 5in K/.test(pdf), "the PDF has the estimate");
  h.expect(!/Тестовая цена|Test price|Precio de prueba|Из замера|From measurement/.test(pdf), "no module marks in the PDF"); // i18n-old: ok — the old words must be absent
  h.expect((await tid("pdf-check").count()) === 0, "the check closed with the PDF");
  h.expect((await printCount(p)) === 0, "nothing printed by itself");
  await closeDoc(p);

  // sent, not signed: the same check
  await h.go("/estimate/e-e2e-166d");
  await watchPrint(p);
  await pressPdf();
  await openedDoc(p);
  h.expect((await tid("pdf-check").count()) === 0, "a sent estimate with only a sample price: no reminder again (#1873)");
  await closeDoc(p);

  // signed: a copy of what was signed, no check
  await h.go("/estimate/e-e2e-166c");
  await watchPrint(p);
  await pressPdf();
  await openedDoc(p);
  h.expect((await tid("pdf-check").count()) === 0, "a signed estimate's PDF has no check");
  h.expect((await printCount(p)) === 0, "nothing printed by itself");
  await closeDoc(p);
};
