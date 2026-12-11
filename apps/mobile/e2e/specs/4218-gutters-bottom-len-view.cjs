/**
 * e2e 4218 — the measurement's review «Водостоки» tells the bottom's length (#4218): three equal downspouts, two with Extension 4 ft and
 * one with Extension 6 ft → one row «D1–D3» saying «Downspout Extension: 4′ × 2 · 6′ × 1» (was «Downspout Extension × 3»; the name once — design-review). Every view.
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, openView, pressWhenStill } = require("../gutters.cjs");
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
  await tid("view-svg").waitFor({ timeout: 5000 });
  await pressWhenStill(tid("view-details").getByRole("button"));
  await tid("view-ds-1").waitFor({ timeout: 5000 });
  const row = (await tid("view-ds-1").innerText()).replace(/[\s\u00a0]+/g, " ");
  h.expect(/D1–D3/.test(row), `one row for the three (${row})`);
  h.expect(/Extension: 4′ × 2 · 6′ × 1/.test(row), `the bottoms by length, the name once: «Downspout Extension: 4′ × 2 · 6′ × 1» (${row})`);
  h.expect(!/Extension × 3/.test(row), `not «Extension × 3» any more (${row})`);
  // the row to the middle: under the tab bar it would be covered
  await tid("view-ds-1").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await h.shot("ds");
};
