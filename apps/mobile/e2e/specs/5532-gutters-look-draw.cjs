/**
 * e2e 5532 — «Смотреть» and drawing; only what is picked or held moves (#5521, the founder 30.12: «готовый чертеж открывать для просмотра, рисования, включать кнопкой»; «защиты
 * от случайных сдвигов, да, мне нравится»). Every view:
 * - a ready drawing opens in «Смотреть», no frame (#5546, the founder 30.12: «отключить все функции… просто свободно его двигать»): a drag from anywhere moves the drawing, a held
 *   part stays; a tap picks nothing, two open nothing, a length asks no number — one line says how to change; back to «Смотреть» — the pick is taken off, 🗑 is off;
 * - with «Gutter» a drag over a downspout nobody picked moves the drawing alone;
 * - the picked downspout goes with the finger at once, another one — after a hold; the toast says how far, «Вернуть» puts it back;
 * - a second finger during the move puts the part back where it was;
 * - «Gutter» turns drawing on — the frame round the canvas, a drag draws; «Смотреть» turns it off;
 * - a new empty drawing opens for drawing at once; one line says how, until the first gutter is there.
 */
const { settle } = require("../settle.cjs");
const { pickStory, enableGutters, pickTool, pressUndo, pastDoubleTap, canvasAt, skipLength, editing } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5532";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [36, 0], [36, 30], [0, 30]];
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.slice(0, 3).map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[i + 1].map((x) => x * 12) }, attrs: { story: 1 }, confidence: "drawn" })),
    ...[[0, 14], [2, 14]].map(([w, at], i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${w}`, atIn: at * 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" })),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 });
  await settle(p);

  const parts = () => p.evaluate(([k, m]) => { const e = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && !x.deletedAt); return { runs: e.filter((x) => x.kind === "run").length, ds: Object.fromEntries(e.filter((x) => x.kind === "downspout").map((x) => [x.id.slice(-2), x.geom.atIn])) }; }, [KEY, M]);
  const spot = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}-${M}-${id === "mark" ? "d0" : "w0"}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const markOf = async (d) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-${d}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const pressed = async (tool) => (await tid(`draw-tool-${tool}`).getByRole("button").getAttribute("aria-pressed")) === "true";
  const drag = async ([x, y], dx, dy, hold = 0) => {
    await canvasAt(p, x, y);
    await p.mouse.move(x, y); await p.mouse.down();
    if (hold) await p.waitForFunction(([ms, k]) => { const w = ((globalThis.__h5532 ??= {})[k] ??= performance.now()); return performance.now() - w > ms; }, [hold, `${x}:${y}:${dx}`], { timeout: 4000 });
    for (let i = 1; i <= 8; i++) await p.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
    await p.mouse.up(); await settle(p);
  };
  /** the drawing went with the finger (its first few px are the finger making up its mind: `DRAW_SLOP_PX`) */
  const went = (d, by) => d / by > 0.5 && d / by < 1.1;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // opens for looking
  h.expect((await pressed("view")) && !(await pressed("line")) && (await tid("draw-frame").count()) === 0, "a ready drawing opens in «Смотреть», no frame");
  const was = await parts();
  let at0 = await spot("run");
  await drag([at0[0] + 20, at0[1] - 60], -36, -45);
  let at1 = await spot("run");
  h.expect(went(at1[0] - at0[0], -36) && went(at1[1] - at0[1], -45), `a drag over the empty place moves the drawing (${at0.map(Math.round)} → ${at1.map(Math.round)})`);
  h.expect(same(await parts(), was) && (await tid("draw-selected").count()) === 0, "…and draws and picks nothing");
  // a part: a tap, two taps, a hold with a drag
  const quiet = async (what) => h.expect(same(await parts(), was) && !(await tid("draw-selected").count()) && !(await tid("quick-length").count()) && !(await tid("attr-panel").count()) && !(await p.locator('[aria-modal="true"]').locator("visible=true").count()), `for looking, ${what}: nothing is picked, opened or moved`);
  const lookHint = () => p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length && (e.textContent || "").trim() === "Просмотр. Чтобы менять, нажмите Gutter"), null, { timeout: 4000 }).catch(() => h.expect(false, "the line «Просмотр. Чтобы менять, нажмите Gutter»"));
  await p.mouse.click(...(await markOf("d0")));
  await lookHint();
  await h.shot("look-tap");
  await pastDoubleTap(p);
  await quiet("one tap");
  { const at = await markOf("d0"); await p.mouse.click(...at); await p.mouse.click(...at); await settle(p); }
  await quiet("two taps on a downspout");
  await pastDoubleTap(p);
  { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="lbl-len:${M}-w0"]`).first().boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2]; await canvasAt(p, ...at); await p.mouse.click(...at); await p.mouse.click(...at); await settle(p); }
  await quiet("two taps on a length");
  await pastDoubleTap(p);
  at0 = await markOf("d0");
  await drag(at0, 30, 40, 700);
  at1 = await markOf("d0");
  h.expect(went(at1[1] - at0[1], 40), `a held downspout is not taken: the drawing goes (${at0.map(Math.round)} → ${at1.map(Math.round)})`);
  await quiet("a hold and a drag");
  h.expect((await tid("draw-delete").getAttribute("aria-disabled")) === "true", "for looking, 🗑 is off");
  // drawing on
  await editing(p);
  // the mode is said in a word: over the cell for a moment
  // (the first tool put on over a drawing: the plate tells of the kinds instead, once — #5559)
  h.expect((await tid("plate-say").first().innerText()).trim() === "Нажмите ещё раз — виды", "the first tool put on: the plate tells of its kinds");
  await p.getByTestId("plate-say").waitFor({ state: "detached", timeout: 6000 });
  await pickTool(p, "ds");
  await pastDoubleTap(p);
  await pickTool(p, "line");
  h.expect((await tid("tooltip").first().innerText()).trim() === "Рисовать gutter", "«Рисовать gutter» over the pressed cell");
  h.expect((await tid("draw-frame-edge").count()) === (h.layout.theme === "light" ? 1 : 0), "the light theme: a dark edge inside the yellow frame");
  at0 = await markOf("d0");
  await drag(at0, 36, 45);
  at1 = await markOf("d0");
  h.expect(same(await parts(), was) && went(at1[1] - at0[1], 45), `a downspout nobody picked stays on its place, the drawing goes (${JSON.stringify((await parts()).ds)})`);
  h.expect(/коснитесь детали или подержите/.test(await tid("draw-hint").first().innerText()), "…and the hint says how to take it");
  await h.shot("look");

  // the picked one goes at once; «Вернуть»
  await p.mouse.click(...(await markOf("d0")));
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  await pastDoubleTap(p);
  await settle(p);
  // …and the finger ends over another gutter: what it moved stays picked, not what it ended over
  { const from = await markOf("d0"), b = await p.locator(`[data-testid="draw-svg"]:visible [id="run-${M}-w1"]`).first().boundingBox(); await drag(from, b.x + b.width / 2 - from[0], b.y + b.height * 0.4 - from[1]); }
  await tid("toast").first().waitFor({ timeout: 4000 });
  const moved = await parts();
  h.expect(moved.ds.d0 !== was.ds.d0 && moved.ds.d1 === was.ds.d1, `the picked downspout goes with the finger (${was.ds.d0} → ${moved.ds.d0})`);
  h.expect(/D1 сдвинут на \d/.test(await tid("toast").first().innerText()), `the toast says how far (${await tid("toast").first().innerText()})`);
  h.expect(/^(Downspout )?D1\b/.test((await tid("draw-selected").first().innerText()).trim()), `D1 is still the picked one (${(await tid("draw-selected").first().innerText()).trim()})`);
  await h.shot("moved");
  // something done on top of it: «Вернуть» of the move would take back half — it goes with its toast, «Назад» walks back
  await pickStory(p, 2);
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length && /сдвинут/.test(e.textContent)), null, { timeout: 3000 });
  await tid("draw-undo").getByRole("button").click();
  await p.waitForFunction(([k, id, v]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === id).geom.atIn === v, [KEY, `${M}-d0`, moved.ds.d0], { timeout: 5000 });
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length), null, { timeout: 9000 });
  await pastDoubleTap(p);
  await p.mouse.click(...(await markOf("d0")));
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  await pastDoubleTap(p);
  await settle(p);
  { const [x, y] = await markOf("d0"); await drag([x, y], -40, 0); }
  await tid("toast").first().waitFor({ timeout: 4000 });
  await pressUndo(p, "D1");
  await p.waitForFunction(([k, id, v]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === id).geom.atIn === v, [KEY, `${M}-d0`, moved.ds.d0], { timeout: 5000 });
  await settle(p);

  // held for half a second — any of them
  await drag(await markOf("d1"), -34, 0, 700);
  const held = await parts();
  h.expect(held.ds.d1 !== was.ds.d1 && held.ds.d0 === moved.ds.d0, `held first, another one goes too (${was.ds.d1} → ${held.ds.d1})`);
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length), null, { timeout: 9000 });

  // the second finger puts it back
  const cdp = await p.context().newCDPSession(p), [x, y] = await markOf("d1"), touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [{ x, y, id: 1 }]);
  for (let i = 1; i <= 8; i++) await touch("touchMove", [{ x: x + i * 5, y, id: 1 }]);
  await settle(p);
  const on = await markOf("d1");
  h.expect(Math.abs(on[0] - x) > 15, `it goes under the finger (${Math.round(x)} → ${Math.round(on[0])})`);
  await touch("touchStart", [{ x: x + 40, y, id: 1 }, { x: x - 40, y: y + 80, id: 2 }]);
  await touch("touchEnd", []);
  await cdp.detach();
  await settle(p);
  h.expect(Math.abs((await markOf("d1"))[0] - x) < 60, "…on the screen too");
  await p.waitForFunction(([k, id, v]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((q) => q.id === id).geom.atIn === v, [KEY, `${M}-d1`, held.ds.d1], { timeout: 5000 });
  h.expect(same(await parts(), held), `the second finger: back where it was (${JSON.stringify(held.ds)} → ${JSON.stringify((await parts()).ds)})`);

  // drawing on, drawing off
  await pastDoubleTap(p);
  await h.shot("draw");
  const w0 = await spot("run");
  await drag([w0[0] - 30, w0[1] - 70], 70, 0);
  await p.waitForFunction(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m && e.kind === "run" && !e.deletedAt).length === 4, [KEY, M], { timeout: 5000 });
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelector('[data-testid="draw-tool-view"] [aria-pressed="true"]'), null, { timeout: 6000 });
  await editing(p);
  await p.mouse.click(...(await markOf("d1")));
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  h.expect((await tid("draw-delete").getAttribute("aria-disabled")) !== "true", "a picked downspout: 🗑 is on");
  await pickTool(p, "view");
  await tid("draw-frame").waitFor({ state: "detached", timeout: 4000 });
  // the eye's first press on this canvas says what it is for, in the plate over the toolbar (#5559)
  h.expect((await tid("plate-say").first().innerText()).trim() === "Смотреть: листать чертёж, ничего не изменится", "the eye's first press says what it is for");
  await tid("plate-say").waitFor({ state: "detached", timeout: 6000 });
  await pickTool(p, "line");
  await pastDoubleTap(p);
  await pickTool(p, "view");
  if (h.layout.width >= 1280) h.expect((await tid("draw-tool-view").innerText()).trim() === "Смотреть" && (await tid("draw-tool-view").getByTestId("tooltip").count()) === 0, "a wide screen: «Смотреть» beside its eye");
  else h.expect((await tid("tooltip").first().innerText()).trim() === "Смотреть", "«Смотреть» over the pressed eye");
  h.expect((await parts()).runs === 4, "opened again — for looking; «Смотреть» takes the frame off");
  h.expect((await tid("draw-selected").count()) === 0 && (await tid("draw-delete").getAttribute("aria-disabled")) === "true", "…and the pick: nothing is picked, 🗑 is off");

  // a new one: draw at once
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-frame").waitFor({ timeout: 5000 });
  h.expect(await pressed("line"), "a new empty drawing opens for drawing");
  h.expect(/^Нарисуйте gutter — проведите (пальцем|мышью) по сетке$/.test((await tid("draw-hint").first().innerText()).trim()), "…and one line says how the first gutter is drawn");
  await h.shot("empty");
  const f = await tid("draw-surface").boundingBox(), fx = f.x + f.width * 0.2, fy = f.y + f.height * 0.25;
  await p.mouse.move(fx, fy); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(fx + (f.width * 0.4 * i) / 10, fy);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length && /Нарисуйте gutter/.test(e.textContent)), null, { timeout: 4000 });

  // a drawing nobody can change now (the trial is over): the same free look, and the line says why
  const shut = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  Object.assign(shut.db.company.modules.gutters, { trialEndsAt: new Date(Date.now() - 7 * 86_400_000).toISOString(), unlimited: false });
  delete shut.db.company.modules.gutters.paidUntil;
  await h.seed(KEY, shut);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 });
  await settle(p);
  const kept = await parts(), c0 = await markOf("d0");
  await p.mouse.click(...c0);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-hint"]')].some((e) => e.getClientRects().length && /^Просмотр\. Менять этот чертёж сейчас нельзя$/.test((e.textContent || "").trim())), null, { timeout: 4000 }).catch(() => h.expect(false, "closed: the line says it cannot be changed now"));
  await pastDoubleTap(p);
  await drag(c0, 30, 40, 700);
  h.expect(went((await markOf("d0"))[1] - c0[1], 40) && same(await parts(), kept) && !(await tid("draw-selected").count()), "closed: a held downspout stays, the drawing goes");
  await h.shot("closed");
};
