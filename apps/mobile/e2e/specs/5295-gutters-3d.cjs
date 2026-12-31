/**
 * e2e 5295 — С1–С5 of docs/specs/33 §П50: the house in volume (#5149, DS §19а; the founder 24.12: «С цветами, да, мне нравится… Меня все устраивает», «Не видно даунспоты на 3д»). «3D» beside
 * the compass opens it, «План» is back; as many gutters and downspouts as on the plan; a drag turns it, the wheel zooms, a tap says the length and the rest
 * steps back; nothing of the drawing changes; an open line has no made-up roof, two gutters across from each other — a gable roof; four storeys — the
 * colours and stripes of the plan. On 820/1280 the column says what to press, an open window is back with the plan
 * with what was typed; the plan's toolbar at any edge and its banner are out of reach in 3D; the arrows of the keyboard turn the house (#5399).
 */
const { enableGutters, editing } = require("../gutters.cjs");
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.autoDs = true; // «Не хватает downspout» is said only with the company's own rule on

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
  // a long gutter with one downspout put by itself: «Не хватает downspout» on the plan
  g.measurements = [...g.measurements, { ...g.measurements[0], id: "e2e3dshort", label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const [r0, d0] = ["e2e3d-0-0", "e2e3d-d0"].map((id) => g.elements.find((e) => e.id === id));
  g.elements = [...g.elements, { ...r0, id: "e2e3dshort-0-0", measurementId: "e2e3dshort", geom: { a: [0, 0], b: [1440, 0] }, attrs: { story: 1, dsAuto: true } }, { ...d0, id: "e2e3dshort-d0", measurementId: "e2e3dshort", geom: { runId: "e2e3dshort-0-0", atIn: 24 } }];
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
  h.expect(/^Крыша условная, пунктир — за домом\./.test(await tid("draw-3d-note").first().innerText()), "the note: the roof is not from the drawing");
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
  // (on a phone the header is the client's name's: «?» is a row of «⋯», #3557)
  if (h.layout.width === 390) { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name: "Дом в 3D", exact: true }).click(); }
  else await tid("draw-help").first().click();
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
  h.expect(/^Крыша условная, пунктир — за домом\.\s+Поверните дом, нажмите на деталь\.$/.test((await tid("draw-3d-note").first().innerText()).trim()), `two gutters across from each other: a roof, nothing open (${await tid("draw-3d-note").first().innerText()})`);
  h.expect((await count("gutter")) === 2 && (await count("ds")) === 2, `its two gutters and two downspouts (${await count("gutter")}, ${await count("ds")})`);
  await h.shot("gable");

  // four storeys side by side: from the 2nd up a downspout has two stripes of the colour of the gutter it comes from in 3D (on the plan it is its gutter's own line that says it, #5521); the 1st has none
  await h.go("/module/gutters/draw?m=e2e3dfour");
  await p.waitForSelector('[data-testid="draw-svg"] [id^="run-"]', { state: "attached", timeout: 10000 });
  const plan = await p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"]')].map((e) => [e.id.slice(4), e.getAttribute("stroke")]));
  const ofRun = Object.fromEntries(plan);
  h.expect(new Set(Object.values(ofRun)).size === 4 && Object.keys(ofRun).length === 4, `the plan: four storeys — four colours of the gutters (${plan})`);
  await press("draw-3d-toggle");
  await p.waitForSelector('[id^="three-stripe:"]', { state: "attached", timeout: 10000 });
  const solid = await p.evaluate(() => [...document.querySelectorAll('[id^="three-stripe:"]')].map((e) => [e.id.slice(13), e.getAttribute("stroke")]));
  h.expect(new Set(solid.map((x) => x[0])).size === 3 && solid.every(([id, c]) => ofRun[id.replace(/-d(\d)/, "-0-$1").replace(/:.*$/, "")] === c), `3D: 3 of 4 downspouts, each striped in the colour of its OWN gutter on the plan (${JSON.stringify(solid)})`);

  // #5399: the plan is left and come back to as it was: the scale, the place, what is picked; the banner of the plan is not in the volume
  const planNow = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] path')].map((e) => e.getAttribute("d")).join("|"));
  /** out of a finger's, the keys' and the eye's reach */
  const away = (id) => p.evaluate((i) => { const e = document.querySelector(`[data-testid="${i}"]`); if (!e) return true; const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e.closest("[inert]") && !e.contains(at) && !e.checkVisibility({ opacityProperty: true }); }, id);
  await h.go("/module/gutters/draw?m=e2e3dshort");
  await tid("draw-ds-short").first().waitFor({ timeout: 10000 });
  await p.waitForSelector('[data-testid="draw-svg"] [id^="mark-"]', { state: "attached", timeout: 8000 });
  await settle(p);
  const plan0 = await planNow();
  await press("draw-3d-toggle");
  await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
  h.expect(await away("draw-ds-short"), "3D: no «Не хватает downspout»");
  h.expect(await p.evaluate(() => !!document.querySelector('[data-testid="draw-svg"]').closest('[aria-hidden="true"]')), "3D: the plan under it is not read out");
  await h.shot("no-banner");
  await press("draw-3d-toggle");
  await tid("draw-ds-short").first().waitFor({ timeout: 4000 });
  await settle(p);
  h.expect((await planNow()) === plan0, "«План»: the same scale and place, the banner is back");

  // a downspout the program added, picked in 3D, then «Вернуть»: it is gone — nothing is picked, the rest is bright again
  const pipes = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[id^="three-ds:"]')].map((e) => [e.id.slice(9), e.getAttribute("stroke")])));
  await h.go("/module/gutters/draw");
  await tid("draw-surface").first().waitFor({ timeout: 8000 });
  await settle(p);
  const sf0 = await tid("draw-surface").first().boundingBox(), y0 = sf0.y + sf0.height * 0.42;
  await p.mouse.move(sf0.x + sf0.width * 0.1, y0);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(sf0.x + sf0.width * (0.1 + (0.3 * i) / 12), y0);
  await p.mouse.up();
  await tid("quick-length").first().waitFor({ timeout: 5000 });
  const marks = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"]')].map((e) => e.id.slice(5)));
  const [one] = await marks();
  await tid("quick-length-ft").locator("input").fill("60"); // longer — the program puts one more, with «Вернуть»
  // all of it within the toast's 5 s: the page's clock is stepped by hand, so neither a slow machine ends the toast nor a fast one presses
  // «Вернуть» before it takes a press (`toastArmMs`, CHECKS §9 №211). Stopped before the toast is there, with room for a slow machine
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 5000));
  const step = async (ready, what) => { for (let i = 0; i < 20; i++) { if (await ready()) return; await p.clock.runFor(50); } h.expect(await ready(), what); };
  await tid("quick-length-apply").first().click();
  const toast = tid("toast").filter({ hasText: "Downspout стало" }).first();
  await step(async () => (await toast.count()) > 0, "«Downspout стало 2 · Вернуть»");
  await press("draw-3d-toggle");
  await step(async () => Object.keys(await pipes()).length > 1, "3D: both downspouts are there");
  const bright = await pipes(), added = Object.keys(bright).find((id) => id !== one), spot = await mid(added);
  await p.mouse.click(spot.x, spot.y);
  await step(async () => /^D\d/.test(await word()), "the added downspout is picked");
  const undo = toast.getByTestId("toast-undo");
  await step(async () => (await undo.getAttribute("aria-busy")) !== "true", "«Вернуть» takes a press");
  await undo.click();
  await p.clock.resume();
  h.expect(await waited(p.waitForFunction(([id, c]) => { const l = [...document.querySelectorAll('[id^="three-ds:"]')]; return l.length > 0 && l.every((e) => e.id === `three-ds:${id}` && e.getAttribute("stroke") === c); }, [one, bright[one]], { timeout: 4000 })), `«Вернуть»: what was picked is gone, the rest is bright (${JSON.stringify([bright, await pipes()])})`);
  await press("draw-3d-toggle");

  // «3D» pressed while a new downspout still blinks: its window does not open over the volume (from 820 it is the column)
  if (h.layout.width === 390) {
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await h.go("/module/gutters/draw?m=e2e3dopen");
    await p.waitForSelector('[data-testid="draw-svg"] [id^="mark-"]', { state: "attached", timeout: 8000 });
    await settle(p);
    await press("draw-tool-ds");
    await settle(p); // (the tool's hint takes its place: the drawing may fit itself anew)
    const line = await p.evaluate(() => { const r = document.querySelector('[data-testid="draw-svg"] [id="run-e2e3dopen-0-0"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    // pressed by the page itself on the frame the mark is there: the blink is shorter than a test's own click
    await p.evaluate(() => { const n = () => document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"]').length, n0 = n(), go = () => (n() > n0 ? document.querySelector('[data-testid="draw-3d-toggle"] [role="button"], [data-testid="draw-3d-toggle"] button').click() : requestAnimationFrame(go)); requestAnimationFrame(go); });
    await p.mouse.click(line.x, line.y);
    await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
    h.expect(!(await waited(p.locator('[aria-modal="true"]').first().waitFor({ timeout: 2500 }))), "3D: the window of the new downspout does not open over it");
    await p.emulateMedia({ reducedMotion: "reduce" });
  }

  // the same with a downspout picked, zoomed in; from 820 — with a number typed and not taken yet
  await h.go("/module/gutters/draw?m=e2e3d");
  await p.waitForSelector('[data-testid="draw-svg"] [id^="mark-"]', { state: "attached", timeout: 8000 });
  await settle(p);
  const sb = await tid("draw-surface").first().boundingBox();
  // the mark nearest to the middle: the header and the plates lie over the edges
  const m1 = await p.evaluate(([x, y]) => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"]')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0], [sb.x + sb.width / 2, sb.y + sb.height / 2]);
  h.expect(!!m1, "the mark of the downspout is on the plan");
  await editing(p); // a drawing opened is for looking (#5546)
  await p.mouse.click(m1.x, m1.y);
  await settle(p);
  const on = () => tid("draw-delete").first().evaluate((e) => !e.querySelector('[aria-disabled="true"]') && e.getAttribute("aria-disabled") !== "true");
  // (one tap is told from two only when the time of the second is over)
  h.expect(await waited(p.waitForFunction(() => document.querySelector('[data-testid="draw-delete"]')?.getAttribute("aria-disabled") !== "true", null, { timeout: 4000 })), "the downspout is picked");
  await settle(p);
  // (zoomed after the tap: a tap right after a zoom is the fingers lifting)
  await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await p.keyboard.down("Control"); await p.mouse.wheel(0, -30); await p.keyboard.up("Control");
  await settle(p);
  const own = () => tid("attr-ds-length").first().locator("input");
  if (h.layout.width > 390) {
    if (!(await tid("attr-ds-length").count())) await tid("attr-more-toggle").first().click();
    await own().fill("999");
  }
  const plan1 = await planNow(), typed = h.layout.width > 390;
  await press("draw-3d-toggle");
  await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
  if (typed) h.expect((await tid("attr-ds-length").count()) === 0, "3D: the window of the plan is not seen");
  await press("draw-3d-toggle");
  await tid("draw-north").first().waitFor({ timeout: 4000 });
  await settle(p);
  h.expect((await planNow()) === plan1 && plan1.length > 0, "«План»: the zoom and what is picked are as they were");
  h.expect(await on(), "still picked");
  if (typed) h.expect((await own().inputValue()) === "999", `the unfinished number is there (${await own().inputValue().catch(() => "none")})`);

  // the toolbar stuck to any edge is not there in 3D: no press of it changes the drawing; the arrows turn the house
  for (const place of ["top", "left", "right"]) {
    // (the app keeps this word as it is, not as JSON; before the app starts — the last one said is the one in force)
    await p.addInitScript((v) => localStorage.setItem("octo.mod.gutters.toolbar.v1", v), place);
    await h.go("/module/gutters/draw?m=e2e3d");
    await tid("draw-toolbar").first().waitFor({ timeout: 8000 });
    await p.waitForSelector('[data-testid="draw-svg"] [id^="mark-"]', { state: "attached", timeout: 8000 });
    await settle(p);
    const tb = await tid("draw-toolbar").first().boundingBox(), sf = await tid("draw-surface").first().boundingBox();
    h.expect(place === "top" ? tb.y < sf.y + sf.height / 2 && tb.width > tb.height : tb.height > tb.width || h.layout.width === 390, `the toolbar stands ${place} (${JSON.stringify(tb)})`);
    // something to take away and to put back: a picked downspout, and a step of «Назад»
    const was = await stored("e2e3d");
    await press("draw-3d-toggle");
    await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
    for (const id of ["draw-tool-line", "draw-tool-ds", "draw-story", "draw-undo", "draw-redo", "draw-delete"]) h.expect(await away(id), `${place}: «${id}» is out of reach in 3D`);
    if (place === "top") {
      await h.shot("toolbar-top");
      const a = await look();
      await tid("draw-3d-surface").first().focus();
      await p.keyboard.press("ArrowRight");
      const b = await look();
      await p.keyboard.press("ArrowUp");
      const c = await look();
      h.expect(b.turn > a.turn && b.tilt === a.tilt && c.tilt < b.tilt, `the arrows turn the house (${JSON.stringify([a, b, c])})`);
    }
    h.expect((await stored("e2e3d")) === was, `${place}: the drawing is as it was`);
    await press("draw-3d-toggle");
    await tid("draw-north").first().waitFor({ timeout: 4000 });
    h.expect(!(await away("draw-tool-line")), `${place}: the tools are back with the plan`);
  }
};
