/**
 * e2e 5159 — downspouts by the storey and one rule of 50 ft (#5149, audit 23.12; 40 ft before #5445). Every view. The drawing is put in before the app loads:
 * two storeys over one wall of 36′ (storey 1 has its downspout, storey 2 none) and a line of 60′ with both downspouts at one end.
 * - С4 (spec 33-gutters-ds-auto §7а): «Воде далеко до слива: 55′ (норма 50′), возможен перелив», its button-word «Оставить так»; a press → «Передвинуть downspout» → the finding is
 *   gone, still two downspouts, «Вернуть» on the toast;
 * - С1: storey 2: «Нет downspout» → «Поставить downspout» → it stands on storey 2's gutter, storey 1's is untouched.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e5149";
const [R1, R2, FAR] = [`${M}-r1`, `${M}-r2`, `${M}-r3`];
const on = ([k, r]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout" && e.geom?.runId === r).map((e) => e.geom.atIn).sort((a, b) => a - b).join();

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const until = (r, want) => p.waitForFunction(([k, id, w]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout" && e.geom?.runId === id).map((e) => e.geom.atIn).sort((a, b) => a - b).join() === w, [KEY, r, want], { timeout: 8000 });

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const el = (id, kind, geom, attrs = {}) => ({ id, measurementId: M, kind, geom, attrs, confidence: "drawn" });
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    el(R1, "run", { a: [0, 0], b: [432, 0] }, { story: 1 }),
    el(R2, "run", { a: [0, 0], b: [432, 0] }, { story: 2 }),
    el(FAR, "run", { a: [0, 300], b: [720, 300] }, { story: 1 }),
    el(`${M}-d1`, "downspout", { runId: R1, atIn: 396 }),
    el(`${M}-d2`, "downspout", { runId: FAR, atIn: 684 }),
    el(`${M}-d3`, "downspout", { runId: FAR, atIn: 660 }),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  const fix = async (hint, says, label, name) => {
    await tid("draw-checks").filter({ hasText: /Проверить \d+/ }).waitFor({ timeout: 8000 });
    await tid("draw-checks").click();
    const row = tid(`draw-check-${hint}`).first();
    await row.waitFor({ timeout: 5000 });
    const said = (await row.innerText()).replace(/\u00a0/g, " ");
    h.expect(said.includes(says), `«${says}» (${said})`);
    h.expect((await tid(`draw-check-ok-${hint}`).first().innerText()).trim() === "Оставить так", "the word of the decision");
    await h.shot(`${name}-sheet`);
    await row.click({ position: { x: 40, y: 12 } });
    await p.getByTestId("draw-checks-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
    await tid("attr-ds-load").waitFor({ timeout: 8000 });
    h.expect((await tid("attr-ds-load").innerText()).includes(label), `the row of its window «${label}»`);
    await h.shot(`${name}-plate`);
    await tid("attr-ds-load").click();
    await p.getByTestId("attr-ds-load").locator("visible=true").waitFor({ state: "detached", timeout: 8000 });
  };

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await fix(`far_ds:${FAR}:5`, "Воде далеко до слива: 55′ (норма 50′), возможен перелив", "Передвинуть downspout", "far");
  await until(FAR, "36,684").catch(async () => h.expect(false, `one moved to the other end (${await p.evaluate(on, [KEY, FAR])})`));
  h.expect(/Downspout передвинут/.test(await tid("toast-text").first().innerText()), "the toast says it");
  await h.shot("far-moved");
  await tid("toast").getByRole("button", { name: "Вернуть" }).first().click();
  await until(FAR, "660,684");
  h.expect(true, "«Вернуть»: both where they stood");

  await fix(`no_ds:${R2}`, "Нет downspout", "Поставить downspout", "story2");
  await p.waitForFunction(([k, r]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout" && e.geom?.runId === r).length === 1, [KEY, R2], { timeout: 8000 });
  h.expect((await p.evaluate(on, [KEY, R1])) === "396", "storey 1's downspout is not touched, none added to it");
  h.expect((await p.evaluate(on, [KEY, R2])) === "36", "storey 2 has its own, not over storey 1's mark");
  await h.shot("story2-put");
};
