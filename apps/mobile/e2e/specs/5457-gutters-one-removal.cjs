/**
 * e2e 5457 — «Old gutter system removal» is one service a job (#5457, #5445; the founder 26.12: «в смете всегда ОДНА строка», «как одну позицию»). Every view.
 * A lead's measurement: the 1st storey's gutter is replaced (its old guard off too), the 2nd storey's only comes off. «Готово» → the estimate has ONE line of
 * the removal, 1 ea, of no storey, at the company's own single price; its old prices by the foot and by the storey give no line and stay in its list.
 * An estimate that already holds a second measurement (made before #5509: since then each has its own; storey 3 comes off), updated: still ONE line, where it
 * was, at its price; the first counted again — one. «Debris haul-away» is one line for both of them too. Then the removal is the person's own ordinary line at
 * $440 picked by an item of a storey: it is the removal — left as it is, nothing beside it, nothing asked. The drafts of version 18 — e2e 5524.
 * The measurement is put in before the app loads (h.seed). Finds things by testID and the store; waits on what it checks.
 */
const { freeLead, autoEstimateOf, openView, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e5457";
const M2 = "e2e5457b";
const OLD = ["tearoff", "tearoff_ds", "guard_remove"];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await state(), lead = freeLead(st.db);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []), { id: M, label: null, status: "draft", propertyId: lead.propertyId ?? null, leadId: lead.id, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const run = (id, y, attrs) => ({ id: `${M}-${id}`, measurementId: M, kind: "run", geom: { a: [0, y], b: [360, y] }, attrs, confidence: "drawn" });
  g.elements = [...(g.elements || []), run("r1", 0, { story: 1, tearOff: true, tearOffGuard: true }), run("r2", 240, { story: 2, install: false })];
  g.measurements.push({ ...g.measurements.at(-1), id: M2, updatedAt: "2026-01-01T00:00:00.000Z" });
  g.elements.push({ ...run("w1", 480, { story: 1 }), id: `${M2}-r1`, measurementId: M2 }, { ...run("w3", 720, { story: 3, install: false }), id: `${M2}-r3`, measurementId: M2 });
  st.db.moduleData.gutters = g;
  const labor = (id, name, unit, priceCents, attributes) => ({ id, kind: "labor", name, unit, priceCents, attributes });
  st.db.catalog = [...st.db.catalog,
    labor("e2e-old-ft", "Tear-off by the foot", "ft", 200, { work: "tearoff" }),
    labor("e2e-old-guard", "Old guard off", "ft", 100, { work: "guard_remove" }),
    labor("e2e-removal", "Old gutter system removal", "ea", 52000, { work: "system_removal" }),
    labor("e2e-removal-2", "Old gutter system removal", "ea", 45000, { work: "system_removal", story: "2" }),
    labor("e2e-removal-3", "Old gutter system removal", "ea", 60000, { work: "system_removal", story: "3" })];
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openView(p);
  const eid = await autoEstimateOf(p, M);
  const lines = (await state()).db.estimates.find((e) => e.id === eid).doc.options.flatMap((o) => o.lines);
  const of = (w) => lines.filter((l) => new RegExp(`work=${w}(\\||$)`).test(l.source?.key || ""));
  h.expect(JSON.stringify(of("system_removal").map((l) => [l.quantity, l.unit, l.unitPriceCents])) === '[["1","ea",52000]]', `one line of the removal: ${JSON.stringify(of("system_removal"))}`);
  h.expect(OLD.every((w) => of(w).length === 0), "nothing by the foot");
  h.expect(of("system_removal").every((l) => !/story/.test(l.source.key) && l.name === "Old gutter system removal"), "of no storey");
  await h.go(`/estimate/${eid}`);
  const said = p.getByText("Old gutter system removal").locator("visible=true").first();
  await said.waitFor({ timeout: 8000 });
  await said.scrollIntoViewIfNeeded();
  await h.shot("estimate");

  // the estimate holds the second measurement already (before #5509 it joined): a gutter line of it is there; then each of them is counted again
  const merged = await state();
  const opt = merged.db.estimates.find((e) => e.id === eid).doc.options[0];
  const gutter = opt.lines.find((l) => l.source?.measurementId === M && l.source.section === "gutter");
  opt.lines.push({ ...gutter, id: "e2e-merged", source: { ...gutter.source, measurementId: M2 } });
  await h.seed(KEY, merged);
  for (const [m, i] of [[M2, 0], [M, 1], [M2, 2]]) {
    if (i) {
      // its drawing changed: the measurement is a draft again
      const now = await state();
      now.db.moduleData.gutters.measurements.find((x) => x.id === m).status = "draft";
      await h.seed(KEY, now);
    }
    await h.go(`/module/gutters/view?m=${m}&estimate=1`);
    await tid("view-estimate-ask-action").waitFor({ timeout: 8000 });
    await tid("view-estimate-ask-action").getByRole("button").click();
    await p.waitForFunction(([k, id, mid]) => {
      const { estimates, moduleData } = JSON.parse(localStorage.getItem(k)).db;
      return moduleData.gutters.measurements.find((x) => x.id === mid).status === "ready" && estimates.find((x) => x.id === id).doc.options[0].lines.some((l) => l.source?.measurementId === mid);
    }, [KEY, eid, m], { timeout: 8000 }).catch(() => h.expect(false, `its lines are in the estimate (${m}, ${i})`));
    const lines2 = (await state()).db.estimates.filter((e) => e.id === eid || e.leadId === lead.id).flatMap((e) => e.doc.options.flatMap((o) => o.lines));
    const off = lines2.filter((l) => /work=system_removal/.test(l.source?.key || ""));
    h.expect(lines2.filter((l) => /work=haul/.test(l.source?.key || "")).length === 1, `one haul for the job (${i})`);
    h.expect(JSON.stringify(off.map((l) => [l.quantity, l.unitPriceCents, l.source.measurementId])) === JSON.stringify([["1", 52000, M]]), `one removal for the job, where it was (${i}): ${JSON.stringify(off)}`);
  }
  await h.go(`/estimate/${eid}`);
  await said.waitFor({ timeout: 8000 });
  await said.scrollIntoViewIfNeeded();
  await h.shot("estimate-two");

  // the person's own line of the service at $440, picked as the item of storey 2; the drawing takes storey 3 off
  const mine = await state();
  mine.db.moduleData.gutters.measurements.find((x) => x.id === M2).status = "draft";
  for (const o of mine.db.estimates.find((e) => e.id === eid).doc.options) {
    o.lines = o.lines.map((l) => (/work=system_removal/.test(l.source?.key || "") ? { id: "e2e-own", group: "labor", name: "Old gutter system removal", quantity: "1", unit: "ea", unitPriceCents: 44000, catalogItemId: "e2e-removal-2" } : l));
    for (const s of o.sections) if (s.keys) s.keys = s.keys.filter((k) => !/work=system_removal/.test(k));
  }
  await h.seed(KEY, mine);
  await h.go(`/module/gutters/view?m=${M2}&estimate=1`);
  await tid("view-estimate-ask-action").waitFor({ timeout: 8000 });
  await tid("view-estimate-ask-action").getByRole("button").click();
  await p.waitForFunction(([k, mid]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.measurements.find((x) => x.id === mid).status === "ready", [KEY, M2], { timeout: 8000 });
  const after = (await state()).db.estimates.find((e) => e.id === eid).doc.options[0].lines.filter((l) => l.id === "e2e-own" || /work=system_removal/.test(l.source?.key || ""));
  h.expect(JSON.stringify(after.map((l) => [l.id, l.quantity, l.unitPriceCents, !!l.source])) === '[["e2e-own","1",44000,false]]', `the own line is the removal: ${JSON.stringify(after)}`);
  await require("../estimateLine.cjs").open(h, eid);
  await tid("est-title-e2e-own").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("ue-line-mark-priceKept-e2e-own").count()) === 0, "nothing is asked");

  await h.go("/module/gutters/prices");
  await tid("gpr-found-labor.system_removal").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid*="labor.system_removal.story"]').count()) === 0, "no rows by the storey");
  h.expect((await p.locator('[data-testid*="labor.tearoff"], [data-testid*="labor.guard_remove"]').count()) === 0, "no rows by the foot");
  h.expect((await state()).db.catalog.filter((x) => /^e2e-old/.test(x.id)).length === 2, "the company's old items stay");
  h.expect((await state()).db.catalog.filter((x) => /^e2e-removal-/.test(x.id)).map((x) => x.priceCents).join() === "45000,60000", "…and the prices by the storey");
  await tid("gpr-found-labor.system_removal").scrollIntoViewIfNeeded();
  await h.shot("prices");
};
