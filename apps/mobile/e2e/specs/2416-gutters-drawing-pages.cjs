/**
 * e2e 2416 — the founder 22.11 (#2416, docs/notes/review-v2/q10-gutters-menu/after/FOUNDER-2026-11-22-feedback.md): «15–20 отрезков
 * уложить на 1–2 страницы» — the measurement's one drawing («Документы → Чертёж», #2989) of a house of 20 gutters prints on at
 * most 2 pages, on Letter and on A4. Every view.
 * The measurement is put in before the app loads (h.seed: the whole stored state with it added); the printed HTML is caught from
 * the print frame (as e2e 222) and printed by the browser to a PDF whose pages are counted.
 */
const { docsFor, stands } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e2416";

/** a stepped house outline: 20 corners, 20 gutters joined end to end (inches) */
const OUTLINE = [[0, 0], [480, 0], [480, 120], [600, 120], [600, 0], [1080, 0], [1080, 360], [960, 360], [960, 480], [1080, 480], [1080, 720], [720, 720], [720, 600], [600, 600], [600, 720], [240, 720], [240, 600], [120, 600], [120, 360], [0, 360]];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules");
  await tid("module-gutters-enable").getByRole("button").click();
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

  // «Чертёж» → the printed frame's HTML (the print dialog is never opened)
  await docsFor(p, "view-pdf-client");
  const btn = tid("view-pdf-client").first().getByRole("button");
  await stands(btn);
  await p.evaluate(() => {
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
  const framed = () =>
    p
      .waitForFunction(() => {
        const f = [...document.querySelectorAll("iframe:not([data-seen])")].find((x) => x.contentDocument?.body?.innerHTML.includes("<svg"));
        if (f) window.__pdf = f.contentDocument.documentElement.outerHTML;
        return !!window.__pdf;
      }, null, { timeout: 8000 })
      .then(() => true, () => false);
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    await btn.click();
    ok = await framed();
  }
  h.expect(ok, "«Чертёж» printed a frame");
  const html = await p.evaluate(() => window.__pdf);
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
