/**
 * e2e 5295 — С1–С5 of docs/specs/33 §П50: the house in volume (#5149, DS §19а; the founder 24.12: «С цветами, да, мне нравится… Меня все устраивает», «Не видно даунспоты на 3д»). «3D» beside
 * the compass opens it, «План» is back; as many gutters and downspouts as on the plan; a drag turns it, the wheel zooms, a tap says the length and the rest
 * steps back; nothing of the drawing changes; an open line has no made-up roof, two gutters across from each other — a gable roof; four storeys — the
 * colours and stripes of the plan. On 820/1280 the column says what to press, an open window is back with the plan.
 */
const { enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const ft = (l) => l.map(([x, y]) => [x * 12, y * 12]);
  const low = ft([[0, 0], [56, 0], [56, 26], [64, 34], [64, 52], [30, 52], [30, 40], [0, 40]]), up = ft([[8, 8], [44, 8], [44, 32], [8, 32]]);
  const add = (m, rings, ds, close) => {
    g.measurements = [...g.measurements, { id: m, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    g.elements = [...g.elements,
      ...rings.flatMap((r, s) => r.slice(0, close ? r.length : -1).map((a, i) => ({ id: `${m}-${s}-${i}`, measurementId: m, kind: "run", geom: { a, b: r[(i + 1) % r.length] }, attrs: { story: s + 1 }, confidence: "drawn" }))),
      ...ds.map(([run, at, kind], i) => ({ id: `${m}-d${i}`, measurementId: m, kind: "downspout", geom: { runId: `${m}-${run}`, atIn: at }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind } }, confidence: "drawn" }))];
  };
  add("e2e3d", [low, up], [["0-0", 24, "none"], ["0-0", 648, "none"], ["0-7", 24, "none"], ["0-4", 24, "none"], ["1-0", 60, "lower_roof"], ["1-0", 400, "lower_roof"], ["1-2", 60, "none"]], true);
  add("e2e3dopen", [low.slice(0, 3)], [["0-0", 24, "none"]], false);
  add("e2e3dgable", [ft([[0, 0], [40, 0]])], [["0-0", 24, "none"], ["0-1", 24, "none"]], false);
  g.elements = [...g.elements, { ...g.elements.find((e) => e.id === "e2e3dgable-0-0"), id: "e2e3dgable-0-1", geom: { a: [480, 336], b: [0, 336] } }];
  // four storeys side by side, a downspout on each
  const row4 = [4, 3, 2, 1].map((story, i) => [story, ft([[i * 18, 0], [i * 18 + 12, 0]])]);
  g.measurements = [...g.measurements, { ...g.measurements[0], id: "e2e3dfour", label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements, ...row4.flatMap(([story, [a, b]], i) => [
    { ...g.elements.find((e) => e.id === "e2e3d-0-0"), id: `e2e3dfour-0-${i}`, measurementId: "e2e3dfour", geom: { a, b }, attrs: { story } },
    { ...g.elements.find((e) => e.id === "e2e3d-d0"), id: `e2e3dfour-d${i}`, measurementId: "e2e3dfour", geom: { runId: `e2e3dfour-0-${i}`, atIn: 72 } }])];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const stored = (m) => p.evaluate(([k, id]) => JSON.stringify(JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === id)), [KEY, m]);
  const look = async () => tid("draw-3d-surface").first().evaluate((e) => ({ turn: +e.dataset.turn, tilt: +e.dataset.tilt, zoom: +e.dataset.zoom }));
  const press = (id) => tid(id).first().locator('[role="button"], button').first().click();
  const open3 = async (m) => { await h.go(`/module/gutters/draw?m=${m}`); await tid("draw-3d-toggle").first().waitFor({ timeout: 8000 }); await press("draw-3d-toggle"); await tid("draw-3d-surface").first().waitFor({ timeout: 5000 }); };
  const count = (kind) => p.evaluate((k) => new Set([...document.querySelectorAll(`[id^="three-${k}:"]`)].map((e) => e.id)).size, kind);

  await h.go("/module/gutters/draw?m=e2e3d");
  await tid("draw-3d-toggle").first().waitFor({ timeout: 8000 });
  const before = await stored("e2e3d");
  h.expect((await tid("draw-3d-toggle").first().innerText()).trim() === "3D", "the button says «3D»");
  await press("draw-3d-toggle");
  await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
  h.expect((await count("gutter")) === 12 && (await count("ds")) === 7, `every gutter and downspout is there (${await count("gutter")}, ${await count("ds")})`);
  h.expect(/^Крыша условная\./.test(await tid("draw-3d-note").first().innerText()), "the note: the roof is not from the drawing");
  await h.shot("house");

  const box = await tid("draw-3d-surface").first().boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  h.expect((await tid("draw-3d-reset").count()) === 0, "nothing to put back yet — no «Исходный вид»");
  // a tap on a pipe says its number and length, on a wall — the wall's length
  const word = () => p.evaluate(() => document.getElementById("three-word")?.textContent ?? "");
  const said = (re) => waited(p.waitForFunction((s) => new RegExp(s).test(document.getElementById("three-word")?.textContent ?? ""), re, { timeout: 3000 }));
  const mid = (i) => p.evaluate((id) => { const r = [...document.querySelectorAll(`[id="three-ds:${id}"]`)].pop().getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i);
  const pipe = await mid("e2e3d-d1"), first = await mid("e2e3d-d0"); // two pipes on one wall: between them — the wall
  await p.mouse.click(pipe.x, pipe.y);
  h.expect(await said("^D2 · 10′$"), `a tap on the pipe (${await word()})`);
  const ink = await p.evaluate(() => Object.fromEntries(["e2e3d-d1", "e2e3d-d0"].map((i) => [i, [...document.querySelectorAll(`[id="three-ds:${i}"]`)].pop().getAttribute("stroke")])));
  h.expect(ink["e2e3d-d1"] !== ink["e2e3d-d0"], `what is tapped is bright, the rest steps back (${JSON.stringify(ink)})`);
  await h.shot("pipe");
  await p.mouse.click((pipe.x + first.x) / 2, (pipe.y + first.y) / 2);
  h.expect(await said("^№.1 · 56′$"), `a tap on the wall (${await word()})`);
  await p.mouse.click(box.x + 8, box.y + 8);
  h.expect(await waited(p.waitForFunction(() => !document.getElementById("three-word"), null, { timeout: 3000 })), "a tap on the ground — no word");
  const drag = async (dx, dy) => { await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(cx + (dx * i) / 8, cy + (dy * i) / 8); await p.mouse.up(); };
  const l0 = await look();
  /** where the downspout nearest to us stands on the screen */
  const at = (id) => p.evaluate((i) => { const r = [...document.querySelectorAll(`[id="three-ds:${i}"]`)].pop()?.getBoundingClientRect(); return r ? r.x + r.width / 2 : null; }, id);
  const x0 = await at("e2e3d-d1");
  await drag(60, 0);
  const l1 = await look();
  h.expect(l1.turn > l0.turn && Math.abs(l1.tilt - l0.tilt) < 0.01, `a drag to the right turns it (${JSON.stringify([l0, l1])})`);
  h.expect((await at("e2e3d-d1")) > x0, `the side facing us went to the right with the finger (${x0} → ${await at("e2e3d-d1")})`);
  h.expect((await word()) === "", `a turn is not a tap (${await word()})`);
  await drag(0, 60);
  h.expect((await look()).tilt > l1.tilt, "a drag down — more from above");
  await p.mouse.move(cx, cy);
  await p.mouse.wheel(0, -100);
  h.expect(await waited(p.waitForFunction(() => +document.querySelector('[data-testid="draw-3d-surface"]').dataset.zoom > 1.05, null, { timeout: 3000 })), "the wheel zooms in");
  await h.shot("turned");
  await press("draw-3d-reset");
  const l2 = await look();
  h.expect(l2.turn === l0.turn && l2.tilt === l0.tilt && l2.zoom === 1, `«Исходный вид» (${JSON.stringify(l2)})`);
  h.expect(await waited(tid("draw-3d-reset").first().waitFor({ state: "detached", timeout: 3000 })), "put back — «Исходный вид» is gone");
  await tid("draw-help").first().click();
  h.expect(await waited(p.getByText("Крыша условная: она стоит там").first().waitFor({ timeout: 4000 })), "«?» tells about the 3D");
  await pressEscUntilClosed(p);

  if (h.layout.width > 390) h.expect(/Нажмите на gutter или downspout/.test(await tid("draw-panel-3d").first().innerText()), "the column says what to press");
  h.expect(await p.evaluate(() => !!document.querySelector("[inert] [data-testid=draw-toolbar], [inert] [data-testid=draw-summary]")), "the tools of the plan are out of reach");
  await press("draw-3d-toggle");
  await tid("draw-north").first().waitFor({ timeout: 4000 });
  h.expect((await tid("draw-3d").count()) === 0, "«План» — back on the drawing");
  h.expect((await stored("e2e3d")) === before, "the drawing did not change");

  await open3("e2e3dopen");
  await tid("draw-3d-note").first().waitFor({ timeout: 5000 });
  const note = await tid("draw-3d-note").first().innerText();
  h.expect(/только стена/.test(note) && !/крыша/i.test(note), `an open line: its wall, no roof (${note})`);
  await h.shot("open");

  await open3("e2e3dgable");
  await tid("draw-3d-note").first().waitFor({ timeout: 8000 });
  h.expect(/^Крыша условная\. Пунктир — за домом\. Поверните (пальцем|мышью)$/.test((await tid("draw-3d-note").first().innerText()).trim()), `two gutters across from each other: a roof, nothing open (${await tid("draw-3d-note").first().innerText()})`);
  h.expect((await count("gutter")) === 2 && (await count("ds")) === 2, `its two gutters and two downspouts (${await count("gutter")}, ${await count("ds")})`);
  await h.shot("gable");

  // four storeys side by side: from the 2nd up a downspout has two stripes of the colour of the gutter it comes from, on the plan and in 3D; the 1st has none
  await h.go("/module/gutters/draw?m=e2e3dfour");
  await p.waitForSelector('[data-testid="draw-svg"] [id^="stripe-"]', { state: "attached", timeout: 10000 });
  const plan = await p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="stripe-"]')].map((e) => [e.id.replace(/^stripe-(.*?)-(-?1)$/, "$1"), e.getAttribute("stroke")]));
  const byDs = (l) => l.reduce((m, [id, c]) => { (m[id] ??= []).push(c); return m; }, {});
  h.expect(Object.values(byDs(plan)).every((c) => c.length === 2 && c[0] === c[1]) && Object.keys(byDs(plan)).length === 3 && new Set(plan.map((x) => x[1])).size === 3, `the plan: 3 of 4 downspouts striped, in 3 colours (${JSON.stringify(byDs(plan))})`);
  await press("draw-3d-toggle");
  await p.waitForSelector('[id^="three-stripe:"]', { state: "attached", timeout: 10000 });
  const solid = await p.evaluate(() => [...document.querySelectorAll('[id^="three-stripe:"]')].map((e) => [e.id.slice(13), e.getAttribute("stroke")]));
  h.expect(new Set(solid.map((x) => x[0])).size === 3 && solid.every(([id, c]) => byDs(plan)[id]?.[0] === c), `3D: the same stripes (${JSON.stringify(solid)})`);
};
