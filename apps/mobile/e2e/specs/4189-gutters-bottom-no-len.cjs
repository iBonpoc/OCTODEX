/**
 * e2e 4189 — a Drain with no length (a drawing before #4193) in an estimate of version 16, which counts a drain by the foot: it has no drain at
 * all (spec 79 §5.6, С17, С20). #5457: with no such estimate a drain has no feet — nothing is said, no length is asked (the last block). #4191: a Flex
 * extension is one piece (founder 12.12) — with no length it is in the estimate, nothing said (the last block).
 * - «Проверка чертежа»: the group «Смета» (was «Цены») — «Drain без длины» · «Downspout D1 · Gutter № 1» · «В смете — нет»,
 *   no «Оставить так»; counted by «Проверить N»;
 * - a press: the sheet closes, the downspout is picked and its window opens with the field «Длина Drain, ft»; 6 typed and
 *   «Сохранить» → 72″ in the store, the hint gone, «Проверить» one less;
 * - the measurement's review before the estimate: «Проверка чертежа: 1» says it.
 * Every view. The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { enableGutters, winSave } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e4189";
const R1 = `${M}-r1`;
const D1 = `${M}-d1`;
const HINT = `ds_bottom_no_len:${D1}:drain`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const count = async () => Number(((await tid("draw-checks").first().innerText()).match(/Проверить (\d+)/) || [])[1]);

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  // a downspout of a drawing made before #4193: Drain at its foot, no length
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: R1, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: {}, confidence: "drawn" },
    { id: D1, measurementId: M, kind: "downspout", geom: { runId: R1, atIn: 0 }, attrs: { bottom: { kind: "drain" } }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  // the estimate a version before 17 wrote: its rules count this drawing
  const signed = JSON.parse(JSON.stringify(st.db.estimates.find((x) => x.doc?.options?.length)));
  signed.id = `${M}-e`;
  signed.status = "approved";
  signed.doc.options = [{ ...signed.doc.options[0], lines: [{ id: `${M}-l`, name: "Downspout", group: "material", quantity: "10", unit: "ft", unitPriceCents: 850, source: { module: "gutters", measurementId: M, engineVersion: "16", section: "downspouts" } }] }];
  st.db.estimates = [...st.db.estimates, signed];
  await h.seed(KEY, st);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: /Проверить \d+/ }).waitFor({ timeout: 8000 });
  const before = await count();

  // С17: the group «Смета» — the finding, the downspout and its gutter, what the estimate has; no «Оставить так»
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  const said = (await row.innerText()).replace(/\u00a0/g, " ");
  h.expect(/Drain без длины/.test(said), `С17: the finding names the bottom (${said})`);
  h.expect(/Downspout D1 · Gutter № 1/.test(said), `С17: the downspout and its gutter (${said})`);
  h.expect(/В смете — нет/.test(said), `С17: what the estimate has (${said})`);
  h.expect((await tid(`draw-check-ok-${HINT}`).count()) === 0 && !/Оставить так/.test(said), "С17: no «Оставить так» on it");
  h.expect((await tid("draw-check-prices").filter({ has: p.getByTestId(`draw-check-${HINT}`) }).count()) === 1, "С17: in the group «Смета»");
  h.expect(/Смета/.test(await tid("draw-checks-sheet").innerText()), "С17: the group is «Смета»");
  await h.shot("sheet");

  // С20: a press → the downspout's window on the length's field; 6 ft → the hint gone
  await row.click({ position: { x: 40, y: 12 } });
  // the checks' sheet is gone (the downspout's window opens after it — another sheet, so not `sheetGone`)
  await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await tid("attr-bottom-len").waitFor({ timeout: 8000 });
  h.expect((await tid("attr-bottom-len").locator("input").inputValue()) === "", "С20: the field is empty — nothing filled in silently");
  await h.shot("window");
  await tid("attr-bottom-len").locator("input").fill("6");
  await winSave(p);
  await p.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === id && e.attrs?.bottom?.kind === "drain" && e.attrs.bottom.lengthIn === 72), [KEY, D1], { timeout: 8000 });
  if (before > 1) await tid("draw-checks").filter({ hasText: `Проверить ${before - 1}` }).waitFor({ timeout: 8000 });
  else await tid("draw-checks").waitFor({ state: "detached", timeout: 8000 });

  // the review before the estimate: the hint said there while it is (put back with no length)
  const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st2.db.moduleData.gutters.elements = st2.db.moduleData.gutters.elements.map((e) => (e.id === D1 ? { ...e, attrs: { ...e.attrs, bottom: { kind: "drain" } } } : e));
  await h.seed(KEY, st2);
  await h.go(`/module/gutters/view?m=${M}`);
  const banner = tid("view-checks").filter({ hasText: "Проверка чертежа: 1" }).first();
  await banner.waitFor({ timeout: 8000 });
  h.expect(/Drain без длины/.test(await banner.innerText()), "the review says the finding");
  await h.shot("view");

  // #4191: a Flex extension with no length is one piece in the estimate — no «без длины» hint
  const st3 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st3.db.moduleData.gutters.elements = st3.db.moduleData.gutters.elements.map((e) => (e.id === D1 ? { ...e, attrs: { ...e.attrs, bottom: { kind: "flex" } } } : e));
  await h.seed(KEY, st3);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  // nothing to check (#4790: the canvas says nothing of prices): no «Проверить» on the plate; the sheet, opened by its address, says it is all right
  await p.getByTestId("draw-checks").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  await h.go(`/module/gutters/draw?m=${M}&checks=1`);
  await tid("draw-checks-sheet").waitFor({ timeout: 8000 });
  await tid("draw-check-none").waitFor({ timeout: 5000 });
  h.expect((await p.locator('[data-testid^="draw-check-ds_bottom_no_len:"]').count()) === 0, "#4191: a flex extension with no length — no hint");
  h.expect(!/без длины/.test(await tid("draw-checks-sheet").innerText()), "#4191: no «без длины» words");
  await h.shot("flex");

  // #5457: no estimate of an older version — a drain with no length is right: no finding, no field of its length in the window
  const st4 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st4.db.estimates = st4.db.estimates.filter((x) => x.id !== `${M}-e`);
  st4.db.moduleData.gutters.elements = st4.db.moduleData.gutters.elements.map((e) => (e.id === D1 ? { ...e, attrs: { ...e.attrs, bottom: { kind: "drain" } } } : e));
  await h.seed(KEY, st4);
  await h.go(`/module/gutters/draw?m=${M}&checks=1`);
  await tid("draw-checks-sheet").waitFor({ timeout: 8000 });
  await tid("draw-check-none").waitFor({ timeout: 5000 });
  h.expect((await p.locator('[data-testid^="draw-check-ds_bottom_no_len:"]').count()) === 0, "#5457: a drain with no length — nothing is said");
  await h.shot("drain-now");
};
