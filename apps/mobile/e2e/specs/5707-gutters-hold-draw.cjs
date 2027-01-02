/**
 * e2e 5707 — a finger draws only after it stood still (the founder 02.01.2027: «если я провожу по экрану пальцем, быстро, то Gutters не рисуется… остановился, а потом начал, то оно
 * рисует»). Every view, with «Gutter» (the pencil) on:
 * - a finger that goes at once moves the drawing and draws nothing — over the empty place and from an end; one line says how to draw;
 * - a finger that stood: a ring round it, then a thin line while it is led, the ordinary one once it is let go;
 * - from an end nobody picked it draws on however long it stood (it was: half a second moved the corner); the end picked by a tap goes at once;
 * - a second finger takes the line away; a finger that stood and was lifted draws nothing;
 * - a mouse draws at once.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pickTool, canvasAt, skipLength, sheetGone, pastDoubleTap, heldFor } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5707";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements, { id: `${M}-w0`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" }];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 0, null, { timeout: 6000 });
  await pickTool(p, "line");
  await settle(p);

  const runs = () => p.evaluate(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && x.kind === "run" && !x.deletedAt).map((x) => x.geom), [KEY, M]);
  const shown = () => p.evaluate(() => new Set([...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"]')].filter((e) => e.getClientRects().length).map((e) => e.id)).size);
  const ends = () => p.evaluate((id) => { const l = [...document.querySelectorAll(`[data-testid="draw-svg"] [id="run-${id}"]`)].find((e) => e.getClientRects().length), m = l.getScreenCTM(); return [1, 2].map((n) => { const q = new DOMPoint(l[`x${n}`].baseVal.value, l[`y${n}`].baseVal.value).matrixTransform(m); return [q.x, q.y]; }); }, `${M}-w0`);
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  const way = async (a, d, n = 10) => { for (let i = 1; i <= n; i++) await send("touchMove", [a[0] + (d[0] * i) / n, a[1] + (d[1] * i) / n]); };
  const ring = () => tid("draw-ready").count();
  const near = (q, s, t = 3) => Math.hypot(q[0] - s[0], q[1] - s[1]) <= t;
  const went = (d, by) => d / by > 0.5 && d / by < 1.1;

  // at once: the drawing goes, nothing is drawn
  for (const [what, off, d] of [["the empty place", [0, 90], [-40, 50]], ["an end", [0, 0], [40, -50]]]) {
    const e = (await ends())[1], a = [e[0] + off[0], e[1] + off[1]];
    await canvasAt(p, ...a);
    await send("touchStart", a);
    await way(a, d);
    h.expect((await ring()) === 0 && (await tid("draw-ghost-len").count()) === 0, `${what}, at once: no ring, no line`);
    await send("touchEnd");
    await settle(p);
    const e1 = (await ends())[1];
    h.expect(went(e1[0] - e[0], d[0]) && went(e1[1] - e[1], d[1]), `${what}: the drawing went with the finger (${e.map(Math.round)} → ${e1.map(Math.round)})`);
    h.expect((await shown()) === 1, `С21, ${what}: nothing is drawn`);
    if (off[1]) { h.expect((await tid("draw-hint").innerText()).trim() === "Чтобы рисовать, задержите палец и ведите", "how to draw is said: " + (await tid("draw-hint").innerText())); await h.shot("at-once"); }
  }

  // slowly, without a stop: it is on its way, not standing — the drawing goes
  {
    const e = (await ends())[1], a = [e[0] - 60, e[1] + 110];
    await canvasAt(p, ...a);
    await send("touchStart", a);
    await send("touchMove", [a[0], a[1] + 8]);
    await heldFor(p, 400);
    h.expect((await ring()) === 0, "slowly: no ring on the way");
    await way([a[0], a[1] + 8], [0, 30]);
    h.expect((await tid("draw-ghost-len").count()) === 0, "slowly: no line");
    await send("touchMove", a);
    await send("touchEnd");
    await settle(p);
    h.expect((await shown()) === 1, "С22, slowly: nothing is drawn");
  }

  // stood and lifted: nothing
  const s0 = (await ends())[0], low = [s0[0] + 20, s0[1] + 80];
  await canvasAt(p, ...low);
  await send("touchStart", low);
  await tid("draw-ready").waitFor({ timeout: 2000 });
  const b = await tid("draw-ready").first().boundingBox();
  h.expect(near([b.x + b.width / 2, b.y + b.height / 2], low, 2), "the ring is round the finger");
  h.expect((await tid("draw-hint").count()) === 0, "how to draw is not said to one who does it");
  await h.shot("ready");
  await send("touchEnd");
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-ready"]'), null, { timeout: 2000 });
  h.expect((await shown()) === 1, "С22: lifted where it stood: nothing is drawn");
  await pastDoubleTap(p);

  // stood, went, a second finger: the line is taken away
  await send("touchStart", low);
  await tid("draw-ready").waitFor({ timeout: 2000 });
  await way(low, [70, 0]);
  await tid("draw-ghost-len").waitFor({ timeout: 2000 });
  const at = [low[0] + 70, low[1]];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1], id: 0 }, { x: at[0] - 60, y: at[1] + 60, id: 1 }] });
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-led"]'), null, { timeout: 2000 });
  await send("touchEnd");
  await settle(p);
  h.expect((await shown()) === 1, "С22: a second finger: no gutter");
  await pastDoubleTap(p);

  // from an end nobody picked, stood past the half a second: drawn on, the end stays
  await p.mouse.click(low[0], low[1]); // (nothing is picked)
  await pastDoubleTap(p);
  const e = (await ends())[1];
  await canvasAt(p, ...e);
  await send("touchStart", e);
  await heldFor(p, 750);
  h.expect((await ring()) === 1, "stood on an end: the ring, it is not picked up");
  await way(e, [0, 70]);
  const thin = await p.getByTestId("draw-led").last().evaluate((l) => Number(l.getAttribute("stroke-width")));
  await h.shot("led");
  await send("touchEnd");
  await skipLength(p);
  await sheetGone(p);
  await settle(p);
  await p.waitForFunction(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && x.kind === "run" && !x.deletedAt).length === 2, [KEY, M], { timeout: 6000 }).catch(() => h.expect(false, "a gutter on from the end"));
  const [r0, r1] = await runs();
  h.expect(r0.b.join() === "360,0" && [r1.a, r1.b].some((q) => q.join() === "360,0"), `С23: the old gutter stands, the new one begins at its end (${JSON.stringify([r0, r1])})`);
  const wide = await p.evaluate((id) => Number([...document.querySelectorAll(`[data-testid="draw-svg"] [id="run-${id}"]`)].find((l) => l.getClientRects().length).getAttribute("stroke-width")), `${M}-w0`);
  h.expect(thin < wide, `thinner while it is led (${thin} / ${wide})`);

  // the end picked by a tap goes at once
  await pastDoubleTap(p);
  const f = (await ends())[0];
  await p.mouse.click(...f);
  await pastDoubleTap(p);
  const f1 = (await ends())[0];
  await send("touchStart", f1);
  await way(f1, [40, 0]);
  await send("touchEnd");
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === id).geom.a[0] > 5, [KEY, `${M}-w0`], { timeout: 6000 }).catch(() => h.expect(false, "С23: the picked end went with the finger"));
  h.expect((await shown()) === 2, "…and drew nothing");
  await sheetGone(p);
  await pastDoubleTap(p);

  // a mouse draws at once
  const s = (await ends())[0], m = [s[0], s[1] + 120];
  await canvasAt(p, ...m);
  await p.mouse.move(...m);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(m[0] + i * 8, m[1]);
  h.expect((await tid("draw-ghost-len").count()) === 1, "a mouse: the line is there at once");
  await p.mouse.up();
  await skipLength(p);
  await settle(p);
  h.expect((await shown()) === 3, "a mouse drew one more");
};
