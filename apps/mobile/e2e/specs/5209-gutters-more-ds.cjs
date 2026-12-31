/**
 * e2e 5209 — a downspout the program adds to a line that was there is said (#5149, #5159). Every view.
 * A gutter drawn: its downspout comes with it, nothing is said; its length typed 60′: «Downspout стало 2 · Вернуть»; «Вернуть» — one again, the
 * typed 60′ stays.
 * Two lines made longer one after the other: one toast (#5478), the second takes the place of the first; its «Вернуть» takes back ITS line's only.
 * A signed estimate of version 15: «на нижнюю крышу с 1 этажа» is not asked — on the review and on the canvas; of version 16 it is.
 */
const { enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.autoDs = true; // about the downspouts the program puts

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the elements of this drawing: not the ones of the module's own example */
  let had = [];
  const ids = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).map((x) => x.id), KEY);
  const until = (ds, lengthIn) => p.waitForFunction(([k, n, L, old]) => {
    const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((x) => !x.deletedAt && !old.includes(x.id));
    return e.filter((x) => x.kind === "downspout").length === n && (L === null || e.some((x) => x.kind === "run" && x.geom?.lengthIn === L));
  }, [KEY, ds, lengthIn, had], { timeout: 8000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  had = await ids();
  /** a line drawn at this height of the canvas; its length window is open */
  const line = async (at) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at, x0 = b.x + b.width * 0.08, x1 = b.x + b.width * 0.4;
    await pickTool(p, "line");
    await p.mouse.move(x0, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y);
    await p.mouse.up();
  };
  const said = (n) => tid("toast-text").filter({ hasText: `Downspout стало ${n}` });
  const back = (n) => tid("toast").filter({ hasText: `Downspout стало ${n}` }).getByRole("button", { name: "Вернуть" });
  await line(0.42);
  await tid("quick-length").waitFor({ timeout: 5000 });
  await until(1, null).catch(() => h.expect(false, "one downspout with the line"));
  h.expect((await tid("toast-text").filter({ hasText: "Downspout стало" }).count()) === 0, "a line just drawn: nothing is said of its downspout");
  await tid("quick-length-ft").locator("input").fill("60");
  await tid("quick-length-apply").click();
  await until(2, 720).catch(() => h.expect(false, 'two downspouts at 60′'));
  await said(2).waitFor({ timeout: 5000 });
  h.expect((await said(2).count()) === 1, "one toast says the number");
  await h.shot("more-ds");

  // the second line within the first toast's 5 s: the page's clock is stepped by hand, so a slow machine does not end the toast
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 50));
  const step = async (ready, what) => { for (let i = 0; i < 12; i++) { if (await ready()) return; await p.clock.runFor(100); } h.expect(await ready(), what); };
  await line(0.6);
  await step(async () => (await tid("quick-length-ft").locator("input").count()) > 0, "the second line's length window");
  await tid("quick-length-ft").locator("input").fill("60");
  await tid("quick-length-apply").click();
  await step(async () => (await said(4).count()) === 1, "the second line: «Downspout стало 4»");
  // #5478: one toast on the screen — the second line's takes the place of the first
  await step(async () => (await said(2).count()) === 0, "the first line's toast gave way");
  await p.clock.runFor(400); // the new toast has come in
  await h.shot("more-ds-second");
  await back(4).click();
  await p.clock.resume();
  await until(3, 720);
  const perLine = await p.evaluate(([k, old]) => {
    const e = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => !x.deletedAt && !old.includes(x.id));
    return e.filter((x) => x.kind === "run").sort((a, b) => a.attrs.seq - b.attrs.seq).map((r) => [r.geom.lengthIn, e.filter((x) => x.kind === "downspout" && x.geom.runId === r.id).length].join(":")).join();
  }, [KEY, had]);
  h.expect(perLine === "720:2,720:1", `«Вернуть» of the second line: one on it again, 60′ stays, the first line keeps two (${perLine})`);

  // a signed estimate counts the drawing by ITS version
  const M = "e2e5159v";
  const withEstimate = async (version) => {
    await h.go("/today");
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const g = st.db.moduleData.gutters;
    g.measurements = [...g.measurements.filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    const el = (id, kind, geom, attrs = {}) => ({ id, measurementId: M, kind, geom, attrs, confidence: "drawn" });
    g.elements = [...g.elements.filter((x) => x.measurementId !== M), el(`${M}-r`, "run", { a: [0, 0], b: [240, 0] }, { story: 1 }), el(`${M}-d`, "downspout", { runId: `${M}-r`, atIn: 60 }, { bottom: { kind: "lower_roof" } })];
    const from = st.db.estimates.find((x) => x.doc && x.doc.options && x.doc.options.length);
    const e = JSON.parse(JSON.stringify(from));
    e.id = `${M}-e`;
    e.status = "approved";
    e.doc.options = [{ ...e.doc.options[0], lines: [{ id: `${M}-l`, name: "Downspout", group: "material", quantity: "10", unit: "ft", unitPriceCents: 850, source: { module: "gutters", measurementId: M, engineVersion: version, section: "downspout", key: "part=downspout", qty: "10" } }] }];
    st.db.estimates = [...st.db.estimates.filter((x) => x.id !== e.id), e];
    await h.seed(KEY, st);
  };
  for (const [version, asked] of [["16", true], ["15", false]]) {
    await withEstimate(version);
    await h.go(`/module/gutters/view?m=${M}`);
    await tid("view-now").first().waitFor({ timeout: 8000 });
    if (asked) await tid("view-checks").first().waitFor({ timeout: 8000 });
    h.expect((await tid("view-checks").count()) === (asked ? 1 : 0), `the review, version ${version}: «Проверка чертежа» ${asked ? "is" : "is not"} there`);
    await h.shot(`signed-v${version}`);
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-chips-block").first().waitFor({ timeout: 8000 });
    if (asked) await tid("draw-checks").filter({ hasText: /Проверить 1/ }).waitFor({ timeout: 8000 });
    h.expect((await tid("draw-checks").count()) === (asked ? 1 : 0), `the canvas, version ${version}: «Проверить» ${asked ? "is" : "is not"} there`);
  }
};
