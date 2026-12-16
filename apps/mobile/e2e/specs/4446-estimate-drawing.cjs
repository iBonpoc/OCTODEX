/**
 * e2e 4446 — DS §12.2а (rule 34, #4435): an estimate made of a Gutters drawing has «Чертёж» in its row of actions, under the
 * title, at the left edge; the press opens the measurement's card (not the canvas). An estimate without lines of a drawing has
 * no such cell. #4450: an estimate of a drawing without a lead and a job still has «⌄ → Связано» with its «Чертёж». Every view. The measurement and the two estimates are put in before the app loads (h.seed); finds by testID.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4435m";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // the stored state: a measurement with one run, an estimate with its lines (DRAW) and a copy without them (PLAIN)
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = st.db.estimates.find((e) => e.status === "draft" && e.doc?.options?.length) || st.db.estimates.find((e) => e.doc?.options?.length);
  h.expect(!!base, "the demo has an estimate with a document");
  const now = new Date().toISOString();
  const g = st.db.moduleData?.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "ready", propertyId: base.propertyId, leadId: null, accuracy: "tape", updatedAt: now }];
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" }];
  st.db.moduleData = { ...(st.db.moduleData || {}), gutters: g };
  // a lead on the estimate: «⌄ → Связано» shows (the chain lead → drawing)
  const lead = st.db.leads.find((l) => l.customerId === base.customerId) || st.db.leads[0];
  const clone = (id, withSource, noLead) => ({
    ...JSON.parse(JSON.stringify(base)),
    id,
    leadId: noLead ? undefined : lead.id,
    number: undefined,
    status: "draft",
    doc: {
      ...base.doc,
      options: base.doc.options.map((o) => ({ ...o, lines: o.lines.map((l, i) => (withSource && i === 0 ? { ...l, source: { module: "gutters", measurementId: M, at: now } } : { ...l, source: undefined })) })),
    },
  });
  const DRAW = "e2e4435-draw";
  const PLAIN = "e2e4435-plain";
  const ALONE = "e2e4450-alone";
  st.db.estimates = [...st.db.estimates.filter((e) => ![DRAW, PLAIN, ALONE].includes(e.id)), clone(DRAW, true), clone(PLAIN, false), clone(ALONE, true, true)];
  await h.seed(KEY, st);

  // С1: the estimate of a drawing — «Чертёж» in the row under the title, at its left edge
  await h.go(`/estimate/${DRAW}`);
  const cell = tid("est-act-drawing");
  await cell.waitFor({ timeout: 8000 });
  h.expect(/Чертёж|Drawing/.test(await cell.innerText()), "the cell says «Чертёж»");
  const row = await tid("estimate-screen-actions").boundingBox();
  const box = await cell.boundingBox();
  h.expect(!!row && !!box, "the row and its cell are drawn");
  h.expect(box.x - row.x <= 8, `the one cell starts at the row's left edge (${Math.round(box.x - row.x)} px)`);
  await h.shot("drawing");

  // С1а (DS §12.2а п.7): the same drawing in «⌄ → Связано», right after the lead
  await tid("estimate-head-toggle").click();
  await tid("est-fold").waitFor({ timeout: 5000 });
  await tid("related-module-gutters-drawing").waitFor({ timeout: 5000 });
  const order = await tid("est-fold").evaluate((el) => [...el.querySelectorAll('[data-testid^="related-"]')].map((x) => x.dataset.testid).filter((x) => x !== "related-line"));
  h.expect(order.indexOf("related-lead") >= 0 && order.indexOf("related-module-gutters-drawing") === order.indexOf("related-lead") + 1, `«Чертёж» right after the lead (${order.join(", ")})`);

  // С2: the press opens the measurement's card, not the canvas
  await cell.scrollIntoViewIfNeeded();
  await cell.click();
  await p.waitForURL(new RegExp(`/module/gutters/view\\?m=${M}`), { timeout: 8000 });
  await tid("view-screen").waitFor({ timeout: 8000 });
  h.expect(!/\/draw/.test(p.url()), "the card, not the canvas");

  // С3: an estimate without lines of a drawing — no cell
  await h.go(`/estimate/${PLAIN}`);
  await tid("est-send").first().waitFor({ timeout: 8000 });
  h.expect((await tid("est-act-drawing").count()) === 0, "no «Чертёж» on an estimate not made of a drawing");

  // С4 (#4450): a drawing, no lead and no job — «⌄ → Связано» is drawn with its «Чертёж» (was hidden: the panel counted links only)
  await h.go(`/estimate/${ALONE}`);
  await tid("est-act-drawing").waitFor({ timeout: 8000 });
  await tid("estimate-head-toggle").click();
  await tid("est-fold").waitFor({ timeout: 5000 });
  await tid("related-module-gutters-drawing").waitFor({ timeout: 5000 });
  h.expect((await tid("related-lead").count()) === 0 && (await tid("related-job").count()) === 0, "no lead and no job in «Связано»");
  await h.shot("alone-fold");
};
