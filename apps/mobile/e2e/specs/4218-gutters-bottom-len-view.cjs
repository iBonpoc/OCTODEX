/**
 * e2e 4218 — the crew is told the bottom's length (#4218): three equal downspouts, two with Extension 4 ft and one with Extension 6 ft →
 * one row «D1–D3» saying «Downspout Extension: 4′ × 2 · 6′ × 1» (was «Downspout Extension × 3»; the name once — design-review). Since #4331
 * (founder 13.12) the overview's «Водостоки» list is gone — the row is checked in the crew's PDF («⋯ → Документы бригады»); the overview's
 * «Что на доме» has the three downspouts as one row «штук: 3». Every view.
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, openView, crewPdf } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4218";
const R1 = `${M}-r1`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const ds = (i, lengthIn) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: R1, atIn: 24 + i * 120 }, attrs: { bottom: { kind: "extension", lengthIn } }, confidence: "drawn" });
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: R1, measurementId: M, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" },
    ds(0, 48), ds(1, 48), ds(2, 72),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openView(p);
  // #4331: the overview — one row for the three downspouts
  await tid("view-house-ds-0").waitFor({ timeout: 5000 });
  h.expect(/штук: 3/.test(await tid("view-house-ds-0").innerText()) && (await tid("view-house-ds-1").count()) === 0, `«Что на доме»: the three downspouts, one row (${await tid("view-house-ds-0").innerText()})`);
  h.expect((await p.getByTestId("view-ds-1").count()) === 0, "#4331 no «Водостоки» list on the overview");
  // the crew's PDF: the row of the three with the bottoms by length
  const { text } = await crewPdf(p);
  const row = (text.split("\n").find((l) => /D1–D3/.test(l)) || "").replace(/\s+/g, " ");
  h.expect(/D1–D3/.test(row), `one row for the three (${row || text.slice(0, 300)})`);
  h.expect(/Extension: 4′ × 2 · 6′ × 1/.test(row), `the bottoms by length, the name once: «Downspout Extension: 4′ × 2 · 6′ × 1» (${row})`);
  h.expect(!/Extension × 3/.test(text), `not «Extension × 3» any more (${row})`);
  await h.shot("ds");
};
