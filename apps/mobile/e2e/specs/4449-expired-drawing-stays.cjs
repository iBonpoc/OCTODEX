/**
 * e2e 4449 — founder 18.11 «не пропадать молча», О2: the Gutters trial ran out — an estimate made of a drawing keeps «Чертёж» in
 * its row, and the press opens the measurement's card for reading; the lead keeps «Чертёж» but not «Смета из замера» (it would
 * make one). Every view. The stored state is changed on a page where the app does not run (h.seed); finds by testID.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4442m";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.seed("e2e.4442.left", 1); // off the app: it has written its own copy as it left
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  // the trial ran out a week ago, no payment (as e2e 510)
  const row = st.db.company.modules.gutters;
  row.trialEndsAt = new Date(Date.now() - 7 * 86_400_000).toISOString();
  row.unlimited = false;
  delete row.paidUntil;
  // a measurement of a lead with one run, and an estimate with a line of it
  const base = st.db.estimates.find((e) => e.status === "draft" && e.doc?.options?.length) || st.db.estimates.find((e) => e.doc?.options?.length);
  const lead = st.db.leads.find((l) => l.customerId === base.customerId) || st.db.leads[0];
  const now = new Date().toISOString();
  const g = st.db.moduleData?.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "ready", propertyId: null, leadId: lead.id, accuracy: "tape", updatedAt: now }];
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" }];
  st.db.moduleData = { ...(st.db.moduleData || {}), gutters: g };
  const EST = "e2e4442-est";
  st.db.estimates = [
    ...st.db.estimates.filter((e) => e.id !== EST),
    {
      ...JSON.parse(JSON.stringify(base)),
      id: EST,
      status: "draft",
      doc: { ...base.doc, options: base.doc.options.map((o) => ({ ...o, lines: o.lines.map((l, i) => (i === 0 ? { ...l, source: { module: "gutters", measurementId: M, at: now } } : { ...l, source: undefined })) })) },
    },
  ];
  await h.seed(KEY, st);

  // С1: the estimate keeps «Чертёж»; the press opens the card for reading
  await h.go(`/estimate/${EST}`);
  // #4822 п.1: «Чертёж» — a row of «Связано» (the row of actions' «Связано» opens it)
  await tid("est-act-related").first().waitFor({ timeout: 8000 });
  await tid("est-act-related").first().click();
  const cell = tid("related-module-gutters-drawing");
  await cell.waitFor({ timeout: 8000 });
  await h.shot("estimate");
  await cell.click();
  await p.waitForURL(new RegExp(`/module/gutters/view\\?m=${M}`), { timeout: 8000 });
  await tid("view-screen").waitFor({ timeout: 8000 });
  h.expect((await tid("view-locked").count()) === 0, "the drawing opens — not «module off» instead of it");

  // С2: the lead keeps «Чертёж», «Смета из замера» is gone (it would make an estimate)
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").first().waitFor({ timeout: 8000 });
  h.expect(/Чертёж|Drawing/.test(await tid("module-gutters-measure").first().innerText()), "the lead: «Чертёж»");
  h.expect((await tid("module-gutters-estimate").count()) === 0, "no «Смета из замера» after the trial");
};
