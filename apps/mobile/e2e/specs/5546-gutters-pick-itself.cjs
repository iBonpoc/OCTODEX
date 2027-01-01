/**
 * e2e 5546 — what is picked is what the hand works with (#5546; the review of 61f228f24). Every view:
 * - an end left without its End Cap is pulled as one with it: the gutter's length changes, no new gutter;
 * - the red outline comes once for a pick: the picked downspout moved — not a second time;
 * - an End Cap picked, then the gutter's length pressed: the gutter is the picked one, 🗑 takes the gutter;
 * - the picked gutter goes with the finger, one nobody picked does not: the drawing goes; on from an end nobody picked — a new gutter;
 * - the picked end brought to another gutter is a corner now: its gutter is the picked one and goes with the finger;
 * - a picked corner held still stays the picked one: 🗑 takes the corner apart, both gutters stay;
 * - the view moved by the wheel stays when a tool is pressed by the keyboard.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pastDoubleTap, canvasAt, pickTool, sheetGone } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5", M = "e2e5546p";

exports.run = async (h) => {
  const p = h.page;
  await p.emulateMedia({ reducedMotion: "no-preference" });
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const attrs = { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    { id: `${M}-w0`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" },
    { id: `${M}-w1`, measurementId: M, kind: "run", geom: { a: [0, 300], b: [360, 300] }, attrs: { story: 1 }, confidence: "drawn" },
    { id: `${M}-d0`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w0`, atIn: 100 }, attrs, confidence: "drawn" },
    { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w1`, atIn: 100 }, attrs, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const load = async () => {
    await h.seed(KEY, st);
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 });
    await settle(p);
    await pickTool(p, "line");
    await settle(p);
  };
  const middle = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  /** a place on a gutter, `k` of its length from its first end */
  const on = (id, k) => p.evaluate(([x, n]) => { const l = [...document.querySelectorAll(`[data-testid="draw-svg"] [id="run-${x}"]`)].find((e) => e.getClientRects().length), m = l.getScreenCTM(), v = (a) => l[a].baseVal.value; const q = new DOMPoint(v("x1") + (v("x2") - v("x1")) * n, v("y1") + (v("y2") - v("y1")) * n).matrixTransform(m); return [q.x, q.y]; }, [`${M}-${id}`, k]);
  const kept = () => p.evaluate(([k, m]) => { const e = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && !x.deletedAt); return { runs: e.filter((x) => x.kind === "run"), ds: e.filter((x) => x.kind === "downspout") }; }, [KEY, M]);
  const until = (f, what) => p.waitForFunction(([k, m, src]) => { const e = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && !x.deletedAt); return new Function("runs", "m", `return ${src}`)(e.filter((x) => x.kind === "run"), m); }, [KEY, M, f], { timeout: 5000 }).then(() => h.expect(true, what), async () => h.expect(false, `${what} (${JSON.stringify((await kept()).runs.map((r) => [r.id, r.geom.a, r.geom.b]))})`));
  const drag = async ([x, y], dx, dy) => {
    await canvasAt(p, x, y);
    await p.mouse.move(x, y); await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
    await p.mouse.up(); await settle(p);
  };
  const tap = async (at) => { await canvasAt(p, ...at); await p.mouse.click(...at); await pastDoubleTap(p); await settle(p); };

  // an end without its End Cap
  await load();
  await tap(await on("w0", 1));
  await tid("draw-delete").getByRole("button").click();
  await p.waitForFunction((x) => !document.querySelector(`[data-testid="draw-svg"] [id="bar-cap:${x}-w0:1"]`), M, { timeout: 4000 });
  await pastDoubleTap(p);
  await settle(p);
  await drag(await on("w0", 1), -50, 0);
  await until("runs.length === 2 && runs.find((r) => r.id === m + '-w0').geom.b[0] < 340", "a bare end is pulled: the gutter is shorter, no new one");
  // …and once more, across: it is still the picked one
  await drag(await on("w0", 1), 0, 40);
  await until("runs.length === 2 && Math.abs(runs.find((r) => r.id === m + '-w0').geom.b[1]) > 20", "…pulled again, across: the same gutter turned");

  // one outline for one pick
  await load();
  await p.evaluate(() => { window.__on = 0; let was = false; new MutationObserver(() => { const e = !!document.querySelector('[data-testid="draw-pick-flash"]'); if (e && !was) window.__on++; was = e; }).observe(document.body, { childList: true, subtree: true }); });
  await tap(await middle(`mark-${M}-d0`));
  await p.waitForFunction(() => window.__on === 1 && !document.querySelector('[data-testid="draw-pick-flash"]'), null, { timeout: 4000 });
  await drag(await middle(`mark-${M}-d0`), 40, 0);
  await tid("toast").first().waitFor({ timeout: 4000 });
  await pastDoubleTap(p);
  h.expect((await p.evaluate(() => window.__on)) === 1, `moved after it — the outline does not come again (${await p.evaluate(() => window.__on)})`);

  // the length is the gutter's
  await load();
  await tap(await on("w1", 0));
  await tap(await middle(`lbl-len:${M}-w1`));
  if (h.layout.width < 820) { await pressEscUntilClosed(p); await sheetGone(p); }
  await tid("draw-delete").getByRole("button").click();
  await until("runs.length === 1 && runs[0].id === m + '-w0'", "an End Cap picked, then the length: 🗑 takes the gutter");

  // the picked gutter goes, another one does not
  await load();
  // the whole drawing opens clear of the figures under the client's name (#5523)…
  const sum = await tid("draw-summary").boundingBox(), top = await on("w1", 0);
  h.expect(top[1] > sum.y + sum.height, `opened: the top gutter is under the figures, not behind them (${Math.round(top[1])} > ${Math.round(sum.y + sum.height)})`);
  // …so it is moved down here: up, and then the gutter up too, its end would go behind them by the hand
  const v0 = await on("w1", 0.6);
  await drag(v0, 0, 40);
  const v1 = await on("w1", 0.6);
  h.expect((await kept()).runs.length === 2 && v1[1] - v0[1] > 20, `over a gutter nobody picked: the drawing goes, no line (${v0} → ${v1})`);
  await until("runs.length === 2 && runs.every((r) => r.geom.a[1] === r.geom.b[1] && [0, 300].includes(r.geom.a[1]))", "…and nothing on it moved");
  await tap(await on("w1", 0.6));
  await drag(await on("w1", 0.6), 0, -30);
  await until("runs.length === 2 && runs.find((r) => r.id === m + '-w1').geom.a[1] > 310 && runs.find((r) => r.id === m + '-w0').geom.a[1] === 0", "the picked gutter goes with the finger");
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length), null, { timeout: 9000 });
  // on from an end nobody picked
  await tap(await on("w0", 0.6));
  await drag(await on("w1", 0), 0, 45);
  await until("runs.length === 3", "from an end nobody picked: a new gutter");

  // the picked end meets another gutter: a corner — its gutter is lit, and it goes
  await load();
  await tap(await on("w0", 1));
  { const a = await on("w0", 1), b = await on("w1", 1); await drag(a, b[0] - a[0], b[1] - a[1]); }
  await until("runs.length === 2 && Math.hypot(runs[0].geom.b[0] - runs[1].geom.b[0], runs[0].geom.b[1] - runs[1].geom.b[1]) < 1", "the picked end stands at the other gutter's end");
  await p.locator(`[data-testid="draw-svg"]:visible [id="halo-${M}-w0"]`).first().waitFor({ state: "attached", timeout: 4000 });
  await pastDoubleTap(p);
  await drag(await on("w0", 0.4), 0, 40);
  await until("runs.length === 2 && runs.find((r) => r.id === m + '-w0').geom.a[1] < -12", "…its gutter is the lit one: it goes with the finger");

  // a picked corner, held still
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length), null, { timeout: 9000 });
  const joint = p.locator('[data-testid="draw-svg"]:visible [id^="picked-c:"]').first();
  const c0 = await on("w0", 1);
  await tap(c0);
  await joint.waitFor({ state: "attached", timeout: 4000 });
  await canvasAt(p, ...c0);
  await p.mouse.move(...c0); await p.mouse.down();
  await p.locator('[data-testid="draw-svg"]:visible [id^="lift-c:"]').first().waitFor({ state: "attached", timeout: 4000 });
  await p.mouse.up();
  await settle(p);
  h.expect((await joint.count()) === 1, "held still, the corner is the picked one");
  await tid("draw-delete").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-svg"] [id^="c:"]'), null, { timeout: 4000 }).catch(() => h.expect(false, "🗑 takes the corner apart"));
  await settle(p, { quietMs: 500, maxMs: 4000 });
  h.expect((await kept()).runs.length === 2, `…and both gutters stay (${(await kept()).runs.length})`);

  // the view is the person's: the wheel, then the keyboard
  if (h.layout.width < 1280) return;
  await load();
  await pickTool(p, "view");
  await load0();
  async function load0() { await h.go(`/module/gutters/draw?m=${M}`); await tid("draw-surface").waitFor({ timeout: 8000 }); await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 }); await settle(p); }
  const c = await on("w1", 0.5);
  await p.mouse.move(c[0], c[1] - 60);
  for (let i = 0; i < 4; i++) await p.mouse.wheel(0, -240);
  await settle(p);
  const was = [await on("w0", 0), await on("w0", 1)];
  await tid("draw-tool-line").getByRole("button").focus();
  await p.keyboard.press("Enter");
  await tid("draw-frame").waitFor({ timeout: 4000 });
  await pastDoubleTap(p);
  await settle(p);
  const now = [await on("w0", 0), await on("w0", 1)];
  h.expect(Math.hypot(now[0][0] - was[0][0], now[1][0] - was[1][0]) < 3, `the view stays where the wheel left it (${JSON.stringify([was, now])})`);
};
