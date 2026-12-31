/**
 * e2e 1330 — #1330 (spec 33 П48, С1): a gutter never lies along another one after a gesture (the material would be counted twice).
 * Two gutters on one line with a gap; the left one's free end is taken by a long press and pulled far into the right one → the end stops
 * short of it (the last good frame stays), a toast says why; the drawing has no stretch counted twice. Every view.
 * PR-2 (С8, founder 17.12 #4584 «А»): an OLD drawing with two gutters along each other — the measurement card and the canvas say
 * «Gutter лежит вдоль другого — материал посчитан дважды»; the hint has no «Оставить так»; its press picks the gutter on the canvas.
 * Finds things by testID / ids and the stored drawing; waits on what it checks.
 */
const { skipLength, enableGutters, pickTool } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => e.geom), KEY);
  const stroke = async (a, z) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, a[1] + ((z[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  // two gutters on one line, a gap between them
  await stroke([b.x + b.width * 0.08, y], [b.x + b.width * 0.35, y]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length >= 1, KEY, { timeout: 8000 });
  await stroke([b.x + b.width * 0.6, y], [b.x + b.width * 0.92, y]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length >= 2, KEY, { timeout: 8000 });
  const before = await runs();
  h.expect(before.length === 2, `two gutters stored (${before.length})`);
  const lEnd0 = Math.max(...before.map((g) => Math.max(g.a[0], g.b[0])).sort((x, z) => x - z).slice(0, 1));
  // nothing picked: a tap on the free air
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.15);
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-svg"] [id^="halo"]'), null, { timeout: 5000 });

  // the left gutter's right end (its cap): a long press, then a pull far into the right gutter
  const svg = () => p.getByTestId("draw-svg").first();
  const caps = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  caps.sort((a, c) => a[0] - c[0]);
  const at = caps[1]; // left gutter: caps[0] its left end, caps[1] its right end
  const to = b.x + b.width * 0.8;
  await p.mouse.move(at[0], at[1]);
  await p.mouse.down();
  const t0 = await p.evaluate(() => performance.now());
  await p.waitForFunction((t) => performance.now() - t > 650, t0); // held: a long press (500 ms) takes it
  for (let i = 1; i <= 10; i++) await p.mouse.move(at[0] + ((to - at[0]) * i) / 10, at[1]);
  // the toast says why while the finger is still down (its words: the toast has no testID of its own)
  await p.getByText(/лёг бы вдоль другого/).first().waitFor({ timeout: 5000 });
  await p.mouse.up();
  await skipLength(p);

  // the stored drawing: two gutters, none along the other (the common stretch would be counted twice)
  const after = await runs();
  h.expect(after.length === 2, `still two gutters (${after.length})`);
  const [L, R] = [...after].sort((g1, g2) => Math.min(g1.a[0], g1.b[0]) - Math.min(g2.a[0], g2.b[0]));
  const lEnd = Math.max(L.a[0], L.b[0]), rStart = Math.min(R.a[0], R.b[0]);
  h.expect(lEnd <= rStart + 2, `the left gutter stops short of the right one (${lEnd} ≤ ${rStart})`);
  h.expect(lEnd > lEnd0 + 12, `…but it was pulled: the last good frame stays, not the start (${lEnd0} → ${lEnd})`);
  await h.shot("no-overlap");

  // С8: an old drawing (put in before the app loads) — A and B lie along each other for 10 ft; each has its downspout
  const M = "e2e1330";
  const A = `${M}-a`, B = `${M}-b`;
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = st.db.moduleData.gutters;
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: A, measurementId: M, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" },
    { id: B, measurementId: M, kind: "run", geom: { a: [360, 0], b: [720, 0] }, attrs: {}, confidence: "drawn" },
    { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: A, atIn: 0 }, attrs: {}, confidence: "drawn" },
    { id: `${M}-d2`, measurementId: M, kind: "downspout", geom: { runId: B, atIn: 360 }, attrs: {}, confidence: "drawn" },
  ];
  await h.seed(KEY, st);
  const TITLE = /Gutter лежит вдоль другого — материал посчитан дважды/;
  // the measurement card: the warn banner names it
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-checks").filter({ hasText: TITLE }).first().waitFor({ timeout: 8000 });
  // the canvas: «Проверить», the row — where (both gutters, the common 10′) and what to do; no «Оставить так»
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить/ }).first().waitFor({ timeout: 8000 });
  await tid("draw-checks").first().click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-along_run:${A}:${B}`).first();
  await row.waitFor({ timeout: 5000 });
  const text = await row.innerText();
  h.expect(TITLE.test(text) && /Gutter 1 и gutter 2 · общий кусок 10′/.test(text) && /Удалите лишний или оттяните конец/.test(text), `С8: the finding, where and what to do (${text})`);
  h.expect((await tid(`draw-check-ok-along_run:${A}:${B}`).count()) === 0, "С8: no «Оставить так» — counted twice is never right");
  await h.shot("along-hint");
  await row.click({ position: { x: 40, y: 12 } });
  await sheetGone(p);
  await tid("draw-selected").waitFor({ timeout: 5000 });
  h.expect(/Gutter/.test(await tid("draw-selected").first().innerText()), "С8: the press picks the gutter on the canvas");
};
