/**
 * e2e 4338 — the «Materials» appendix of the client's estimate and invoice (#4338, #4319 PR-7; founder 13.12: «полный список материалов должен
 * быть в смете, в эстимейте, в инвойсе»). Every view; by testID (rule 19). Test data.
 * - a measurement → «Готово» → the estimate made by itself carries the appendix as a page «Materials» (the client's language: en): groups, rows
 *   «name · details · qty», no dollar, no order-only part;
 * - the estimate PDF carries it after the lines (the web: the document view, #4821);
 * - the job's invoice PDF prints it at the end (the module's pages, the core asks for them);
 * - the settings: «in the invoice» on by default, «in the estimate» OFF (#4495, founder #4496 «А»: one list — the lines carry the details);
 *   the company that turns it on gets the page; «in the invoice» off — the invoice PDF has no appendix.
 * - #5571: the gutter's line hidden from the client with its price (31.12–01.01 it could be; such a line stays so) — the page and the invoice say «Other materials» with no number, never «Gutter».
 */
const { openSetPage, autoEstimateOf, skipLength, openView, enableGutters, freeLead, pickTool } = require("../gutters.cjs");
const { estAct } = require("../estimateMenu.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const KEY = "octo.db.v5";


exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, KEY);
  const use = async () => ((await db()).company?.modules?.gutters?.settings?.use) || {};
  const drawRun = async (at) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at;
    const a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
    await p.mouse.up();
    await skipLength(p);
  };
  // the web shows the document in the document view (#4821): its HTML with `needle`; nothing printed; the view closed again
  const docHtml = async (needle) => {
    const html = await openedDoc(p, needle);
    h.expect((await printCount(p)) === 0, "the PDF: nothing printed by itself");
    await closeDoc(p);
    return html;
  };

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  const lead = freeLead(await db().then((d) => d));
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  // #4495: «in the estimate» is off by default — this spec is about the page, so the company turns it on
  await openSetPage(h, "estimate");
  await tid("gset-use-appendixEstimate").waitFor({ timeout: 8000 });
  await tid("gset-use-appendixEstimate").scrollIntoViewIfNeeded();
  h.expect((await tid("gset-use-appendixEstimate").getByRole("switch").getAttribute("aria-checked")) === "false", "«in the estimate» off by default (#4495)");
  await tid("gset-use-appendixEstimate").getByRole("switch").click();
  await waitFor(async () => (await use()).appendixEstimate === true, "«in the estimate» on saved");

  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.4);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid);
  const pageOf = async () => (((await db()).estimates ?? []).find((e) => e.id === eid)?.doc?.pages ?? []).find((pg) => pg.id === `gutters:materials:${mid}`);
  await waitFor(async () => !!(await pageOf()), "the estimate carries the appendix as its page");
  const pg = await pageOf();
  h.expect(pg.title === "Materials", `in the client's language (${pg.title})`);
  h.expect(pg.rows.some((r) => r.length === 1) && pg.rows.some((r) => r.length === 3), "groups and rows «name · details · qty»");
  h.expect(!JSON.stringify(pg).includes("$"), "no money on the page");
  h.expect(!/order only/i.test(JSON.stringify(pg)), "no order-only part");

  // the demo's price list has no gutter parts: price every line so the check before the PDF does not hold it (as spec 223)
  await h.go("/today");
  const raw1 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw1.db.estimates = raw1.db.estimates.map((e) =>
    e.id !== eid ? e : { ...e, doc: { ...e.doc, options: e.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, unitPriceCents: l.unitPriceCents || 100, source: l.source ? { ...l.source, noPrice: false } : l.source })) })) } });
  await h.seed(KEY, raw1);
  await h.go(`/estimate/${eid}`);
  await watchPrint(p);
  await estAct(p, "pdf");
  // a module's word may ask first (the check before the PDF, C5): then «Всё равно»; else the PDF opens at once
  await p.waitForFunction(() => !!document.querySelector('[data-testid="doc-view"]') || !!document.querySelector('[data-testid="pdf-check-force"]'), null, { timeout: 8000 });
  if (await p.getByTestId("pdf-check-force").locator("visible=true").count()) await tid("pdf-check-force").getByRole("button").click();
  const estPdf = await docHtml("Materials");
  h.expect(/class="attach"/.test(estPdf) && /<tr class="grp">/.test(estPdf), "the estimate PDF: the appendix page with its group rows");

  // #5571: the gutter's line hidden from the client — its part is not named on the list
  const line = require("../estimateLine.cjs");
  const gutter = (await db()).estimates.find((e) => e.id === eid).doc.options[0].lines.find((l) => /part=gutter(\||$)/.test(l.source?.key ?? ""));
  const named = (rows) => rows.some((r) => r.length === 3 && r[0] === "Gutter");
  h.expect(named((await pageOf()).rows), "the gutter is on the list before");
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(kept.db.estimates.find((e) => e.id === eid).doc.options[0].lines.find((l) => l.id === gutter.id), { bundled: true });
  await h.seed("octo.db.v5", kept);
  await h.go(`/estimate/new?id=${eid}&line=${gutter.id}`);
  await line.ready(h);
  await tid(`est-hidden-${gutter.id}`).waitFor({ timeout: 5000 });
  // saved with another edit: hidden still
  await p.locator('[data-testid="ue-title"]').locator("input, textarea").locator("visible=true").first().fill("Gutters, kept");
  await line.editorMenu(h, "est-menu-client");
  const list = tid("est-client-view").getByTestId(`doc-page-gutters:materials:${mid}`);
  await list.getByTestId(`doc-page-gutters:materials:${mid}-toggle`).click();
  await list.getByText("Other materials", { exact: true }).waitFor({ timeout: 5000 });
  h.expect((await list.getByText("Gutter", { exact: true }).locator("visible=true").count()) <= 1, "the list on the screen: only the group is called «Gutter»");
  await list.scrollIntoViewIfNeeded();
  await require("../settle.cjs").settle(p);
  await h.shot("appendix-other");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  await tid("ue-save").first().click();
  await waitFor(async () => { const rows = (await pageOf())?.rows ?? []; return rows.length > 0 && !named(rows) && JSON.stringify(rows[rows.length - 1]) === JSON.stringify(["Other materials", "", ""]); }, "hidden: «Other materials» with no number in the estimate's list, no «Gutter»");

  // the job's invoice PDF: the job's estimate carries the measurement (the module's pages, asked by the core)
  await h.go("/today");
  const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const job = raw2.db.jobs.find((j) => j.customerId);
  job.estimateId = eid;
  const invoice = raw2.db.invoices.find((i) => i.totalCents > i.paidCents);
  invoice.jobId = job.id;
  invoice.customerId = job.customerId;
  await h.seed(KEY, raw2);
  const inv = invoice.id;
  const invoicePdf = async () => {
    await h.go(`/invoice/${inv}`);
    await tid("invoice-screen-more").waitFor({ timeout: 8000 });
    await watchPrint(p);
    await tid("invoice-pdf").click(); // #4093 п.б: the summary's round «PDF»
    return docHtml("Invoice");
  };
  const on = await invoicePdf();
  h.expect(/Materials/.test(on) && on.indexOf("Invoice total") > 0 && on.indexOf("Materials") > on.indexOf("Invoice total"), "the invoice PDF: the appendix at the end (after the work's «Invoice total», #4852 v7)");
  h.expect(!/order only/i.test(on), "the invoice appendix: no order-only part");
  h.expect(on.includes("<td>Other materials</td>") && !on.includes("<td>Gutter</td>"), "#5571: the invoice's list does not name the hidden line's part");

  // the settings: «in the invoice» on by default; off → no appendix
  await openSetPage(h, "estimate");
  await tid("gset-use-appendixInvoice").waitFor({ timeout: 8000 });
  await tid("gset-use-appendixInvoice").scrollIntoViewIfNeeded();
  h.expect((await tid("gset-use-appendixInvoice").getByRole("switch").getAttribute("aria-checked")) === "true", "«in the invoice» on by default");
  await h.shot("appendix-settings");
  await tid("gset-use-appendixInvoice").getByRole("switch").click();
  await waitFor(async () => (await use()).appendixInvoice === false, "«in the invoice» off saved");
  const off = await invoicePdf();
  h.expect(!/Materials/.test(off), "the invoice PDF: no appendix when it is off");
};
