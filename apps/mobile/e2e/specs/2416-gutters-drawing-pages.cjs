/**
 * e2e 2416 — the founder 22.11 (#2416, docs/notes/review-v2/q10-gutters-menu/after/FOUNDER-2026-11-22-feedback.md): «15–20 отрезков
 * уложить на 1–2 страницы» — the measurement's one drawing («Документы → Чертёж», #2989) of a house of 20 gutters prints on at
 * most 2 pages, on Letter and on A4. Every view.
 * The measurement is put in before the app loads (h.seed: the whole stored state with it added); the document's HTML is read from
 * the document view (#4821, as e2e 222) and printed by the browser to a PDF whose pages are counted.
 */
const { docsFor, stands, enableGutters } = require("../gutters.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const KEY = "octo.db.v5";
const M = "e2e2416";

/** a stepped house outline: 20 corners, 20 gutters joined end to end (inches) */
const OUTLINE = [[0, 0], [480, 0], [480, 120], [600, 120], [600, 0], [1080, 0], [1080, 360], [960, 360], [960, 480], [1080, 480], [1080, 720], [720, 720], [720, 600], [600, 600], [600, 720], [240, 720], [240, 600], [120, 600], [120, 360], [0, 360]];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });

  // the stored state with a measurement of 20 gutters
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const now = new Date().toISOString();
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "ready", propertyId: null, leadId: null, accuracy: "tape", updatedAt: now }];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    ...OUTLINE.map((a, i) => ({ id: `${M}-r${i + 1}`, measurementId: M, kind: "run", geom: { a, b: OUTLINE[(i + 1) % OUTLINE.length] }, attrs: {}, confidence: "drawn" })),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").waitFor({ timeout: 8000 });

  // «Чертёж» → the document view's HTML (#4821: nothing prints by itself)
  await docsFor(p, "view-pdf-client");
  const btn = tid("view-pdf-client").first().getByRole("button");
  await stands(btn);
  await watchPrint(p);
  await btn.click();
  const html = await openedDoc(p, "<svg");
  h.expect((await printCount(p)) === 0, "«Чертёж» opens the document, nothing printed by itself");
  await closeDoc(p);
  // all 20 gutters are in it (the table of gutters numbers them)
  h.expect((html.match(/<tr><td>\d+<\/td>/g) || []).length >= 20, "the drawing lists the 20 gutters");

  // printed by the browser: at most 2 pages on Letter and on A4
  const paper = await p.context().newPage();
  await paper.setContent(html, { waitUntil: "load" });
  for (const format of ["Letter", "A4"]) {
    const pdf = (await paper.pdf({ format, printBackground: true })).toString("latin1");
    const pages = (pdf.match(/\/Type\s*\/Page(?!s)/g) || []).length;
    h.expect(pages >= 1 && pages <= 2, `20 gutters on ${format}: ${pages} page(s), at most 2 (founder 22.11)`);
  }
  await paper.close();
};
