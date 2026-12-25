/**
 * e2e 5150 (#5149, the 3D trial, the founder 24.12: «Чертёж сделай пробную копию с 3д»). Every view.
 * A two-storey house with downspouts: «3D» beside the compass opens it in volume — each gutter and each downspout of the drawing, the note that the
 * roof is not from the drawing. A drag to the right turns it to the right (the side facing us goes with the finger), down — tilts it from above;
 * «Исходный вид» puts it back; the wheel zooms. «План» — the same drawing, not a byte changed. An L of two gutters — the note about its wall.
 * Two gutters across from each other (the founder: «а если дом с 2 гаттерсами двух уклонная крыша») — a gable roof, no note about an open line; the
 * demo's twelve houses are in the list by name, a link opens each in volume.
 * A straight gutter just drawn asks where its left End Cap is (the founder: «указывал где левая энд капа а где правая»): a tap on an end puts L there, R on
 * the other; the toast takes it back; an L of two does not ask.
 */
const { enableGutters, skipLength, pressUndo, pastDoubleTap } = require("../gutters.cjs");
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.moduleDemo = "on";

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
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const stored = (m) => p.evaluate(([k, id]) => JSON.stringify(JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === id)), [KEY, m]);
  const look = async () => tid("draw-3d-surface").first().evaluate((e) => ({ turn: +e.dataset.turn, tilt: +e.dataset.tilt, zoom: +e.dataset.zoom }));
  const count = (kind) => p.evaluate((k) => new Set([...document.querySelectorAll(`[id^="three-${k}:"]`)].map((e) => e.id)).size, kind);

  await h.go("/module/gutters/draw?m=e2e3d");
  await tid("draw-3d-toggle").first().waitFor({ timeout: 8000 });
  const before = await stored("e2e3d");
  h.expect((await tid("draw-3d-toggle").first().innerText()).trim() === "3D", "the button says «3D»");
  await tid("draw-3d-toggle").first().locator('[role="button"], button').first().click();
  await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
  h.expect((await count("gutter")) === 12 && (await count("ds")) === 7, `every gutter and downspout is there (${await count("gutter")}, ${await count("ds")})`);
  h.expect(/^Схема: крыша условная\./.test(await tid("draw-3d-note").first().innerText()), "the note: the roof is not from the drawing");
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
  h.expect(await said("^D2 · 10′ · 3 elbows$"), `a tap on the pipe (${await word()})`);
  await h.shot("pipe");
  await p.mouse.click((pipe.x + first.x) / 2, (pipe.y + first.y) / 2);
  h.expect(await said("^56′$"), `a tap on the wall (${await word()})`);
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
  await tid("draw-3d-reset").first().locator('[role="button"], button').first().click();
  const l2 = await look();
  h.expect(l2.turn === l0.turn && l2.tilt === l0.tilt && l2.zoom === 1, `«Исходный вид» (${JSON.stringify(l2)})`);
  h.expect(await waited(tid("draw-3d-reset").first().waitFor({ state: "detached", timeout: 3000 })), "put back — «Исходный вид» is gone");
  await tid("draw-help").first().click();
  h.expect(await waited(p.getByText("Крыша условная: она стоит там").first().waitFor({ timeout: 4000 })), "«?» tells about the 3D");
  await pressEscUntilClosed(p);

  await tid("draw-3d-toggle").first().locator('[role="button"], button').first().click();
  await tid("draw-north").first().waitFor({ timeout: 4000 });
  h.expect((await tid("draw-3d").count()) === 0, "«План» — back on the drawing");
  h.expect((await stored("e2e3d")) === before, "the drawing did not change");

  // a link straight into the volume
  await h.go("/module/gutters/draw?m=e2e3d&view=3d");
  h.expect(await waited(tid("draw-3d-surface").first().waitFor({ timeout: 8000 })), "«view=3d» opens the house at once");

  await h.go("/module/gutters/draw?m=e2e3dopen");
  await tid("draw-3d-toggle").first().locator('[role="button"], button').first().click();
  await tid("draw-3d-note").first().waitFor({ timeout: 5000 });
  const note = await tid("draw-3d-note").first().innerText();
  h.expect(/только стена/.test(note) && !/крыша/i.test(note), `an open line: its wall, no roof (${note})`);
  await h.shot("open");

  await h.go("/module/gutters/draw?m=e2e3dgable&view=3d");
  await tid("draw-3d-note").first().waitFor({ timeout: 8000 });
  h.expect((await tid("draw-3d-note").first().innerText()).trim() === "Схема: крыша условная. Пунктир — за домом.", `two gutters across from each other: a roof, nothing open (${await tid("draw-3d-note").first().innerText()})`);
  h.expect((await count("gutter")) === 2 && (await count("ds")) === 2, `its two gutters and two downspouts (${await count("gutter")}, ${await count("ds")})`);
  await h.shot("gable");

  await h.go("/module/gutters/list");
  const row = tid("measurement-gm-demo-h01").first();
  await row.waitFor({ timeout: 8000 });
  h.expect(/Двускатная, 2 gutters/.test(await row.innerText()), `the set of houses goes by name (${await row.innerText()})`);
  await h.go("/module/gutters/draw?m=gm-demo-h10&view=3d");
  await tid("draw-3d-surface").first().waitFor({ timeout: 8000 });
  h.expect((await count("gutter")) === 4 && !/стена/.test(await tid("draw-3d-note").first().innerText()), "a house and its garage: both under a roof");

  // where the left End Cap is
  g.measurements = [...g.measurements, { id: "e2e3dcap", label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const now = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  now.db.moduleData.gutters.measurements.push(g.measurements[g.measurements.length - 1]);
  await h.seed(KEY, now);
  await h.go("/module/gutters/draw?m=e2e3dcap");
  await tid("draw-surface").first().waitFor({ timeout: 8000 });
  const b = await tid("draw-surface").first().boundingBox(), y = b.y + b.height * 0.5, A = [b.x + b.width * 0.25, y], B = [b.x + b.width * 0.7, y];
  const stroke = async (from, to) => { await p.mouse.move(...from); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10); await p.mouse.up(); await skipLength(p); };
  const letters = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]')].map((e) => ({ s: e.textContent, x: e.getBoundingClientRect().x, sure: !e.querySelector("text").getAttribute("fill-opacity") || +e.querySelector("text").getAttribute("fill-opacity") === 1 })).sort((q, r) => q.x - r.x));
  const say = (l) => l.map((x) => x.s + (x.sure ? "" : "?")).join(" ");
  const until = (want) => waited(p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]')].map((e) => ({ s: e.textContent, x: e.getBoundingClientRect().x, o: e.querySelector("text").getAttribute("fill-opacity") })).sort((q, r) => q.x - r.x).map((e) => e.s + (!e.o || +e.o === 1 ? "" : "?")).join(" ") === w, want, { timeout: 5000 }));
  await stroke(A, B);
  h.expect(await waited(tid("draw-ask-cap").first().waitFor({ timeout: 5000 })), "a straight gutter: «Где левый End Cap?»");
  const guess = say(await letters());
  h.expect(/^[LR]\? [LR]\?$/.test(guess), `till the answer the letters are a guess (${guess})`);
  await h.shot("ask-cap");
  const [end, want] = guess.startsWith("L") ? [B, "R L"] : [A, "L R"];
  await pastDoubleTap(p); // the lift of the stroke is not the answer
  await p.mouse.click(...end);
  h.expect(await until(want), `a tap on an end puts L there (${say(await letters())}, want ${want})`);
  h.expect((await tid("draw-ask-cap").count()) === 0, "answered: the question is gone");
  await pressUndo(p, "Левый End Cap указан");
  h.expect(await until(guess), `«Вернуть» takes the answer back in one step (${say(await letters())})`);
  // a second gutter from the end of the first: round a corner the shape says the side — no question
  await stroke(B, [B[0], y + b.height * 0.15]);
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === "e2e3dcap" && !e.deletedAt).length === 2, KEY, { timeout: 5000 });
  h.expect((await tid("draw-ask-cap").count()) === 0, "round a corner: not asked");

  // four storeys side by side: from the 2nd up a downspout has two stripes of the colour of the gutter it comes from, on the plan and in 3D; the 1st has none
  await h.go("/module/gutters/draw?m=gm-demo-h15");
  await p.waitForSelector('[data-testid="draw-svg"] [id^="stripe-"]', { state: "attached", timeout: 10000 });
  const plan = await p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="stripe-"]')].map((e) => [e.id.replace(/^stripe-(.*)-(-?1)$/, "$1"), e.getAttribute("stroke")]));
  const count = (l) => l.reduce((m, [id, c]) => { (m[id] ??= []).push(c); return m; }, {});
  h.expect(Object.values(count(plan)).every((c) => c.length === 2 && c[0] === c[1]) && Object.keys(count(plan)).length === 6 && new Set(plan.map((x) => x[1])).size === 3, `the plan: 6 of 8 downspouts striped, in 3 colours (${JSON.stringify(count(plan))})`);
  await h.go("/module/gutters/draw?m=gm-demo-h15&view=3d");
  await p.waitForSelector('[id^="three-stripe:"]', { state: "attached", timeout: 10000 });
  const solid = await p.evaluate(() => [...document.querySelectorAll('[id^="three-stripe:"]')].map((e) => [e.id.slice(13), e.getAttribute("stroke")]));
  h.expect(solid.length >= 3 && solid.every(([id, c]) => count(plan)[id]?.[0] === c), `3D: the same stripes (${JSON.stringify(solid)})`);
};
