/**
 * e2e 5538 — the loupe over a photo shows the point where the part will stand (#5546, founder 30.12.2026, with a picture: «по центру получается прицел, гаттерс… сбоку торчит.
 * Почему он не доходит прям до точки?»; «нужно решить, когда оно появляется»). Every view, with a finger.
 * - a new gutter, a free end taken 15 px off: the loupe is there, the gutter reaches its very middle, a thin line joins it to that point on the canvas; it is over the finger, whole, under the
 *   header, not on its buttons; the word of the angle lies on no word of the drawing;
 * - a downspout and a whole gutter carried: no loupe; a mouse has none.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { heldFor, enableGutters, canvasAt, pastDoubleTap, pickTool, sheetGone } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

exports.run = async (h) => {
  const { rule, p, tid, els, runs, waitFor, newCanvas, pickShot, where, stands, finger, enter } = photoKit(h);
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await newCanvas();
  await pickShot();
  await stands();
  await rule([50, 90], [190, 90]);
  await enter("30");
  await stands();

  const cdp = await p.context().newCDPSession(p);
  const send = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1 }] : [] });
  /** a finger: down (held till the thing is picked up), along the way, `during` before the lift */
  const hand = async (from, to, during, ring, stand = 0) => {
    await canvasAt(p, ...from);
    await send("touchStart", from);
    if (stand) await heldFor(p, stand);
    if (ring) await waitFor(ring, "held: it is picked up");
    for (let i = 1; i <= 12; i++) await send("touchMove", [from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12]);
    await settle(p);
    await during(to);
    await send("touchEnd");
  };
  const boxes = () => p.evaluate(() => {
    const of = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, r: b.right, b: b.bottom }; }, seen = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getClientRects().length);
    const loupe = seen("draw-loupe"), line = seen("draw-loupe-line"), sight = seen("draw-sight"), chip = seen("draw-swing-chip");
    const ends = loupe ? [...loupe.querySelectorAll("line")].flatMap((l) => [[1, 1], [2, 2]].map(([n]) => { const m = l.getScreenCTM(), q = new DOMPoint(l[`x${n}`].baseVal.value, l[`y${n}`].baseVal.value).matrixTransform(m); return [q.x, q.y]; })) : [];
    const l0 = line && [...line.querySelectorAll("line")][0], lm = l0 && l0.getScreenCTM(), pt = (n) => { const q = new DOMPoint(l0[`x${n}`].baseVal.value, l0[`y${n}`].baseVal.value).matrixTransform(lm); return [q.x, q.y]; };
    return {
      loupe: loupe && of(loupe), ends, line: l0 && [pt(1), pt(2)], sight: sight && of(sight), chip: chip && { ...of(chip), says: chip.textContent.trim() },
      words: [...document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-"]')].filter((e) => e.getClientRects().length).map((e) => ({ id: e.id, ...of(e) })),
      buttons: ["draw-who", "draw-done", "draw-to-lead", "draw-summary"].map(seen).filter(Boolean).map(of),
    };
  });
  const meets = (a, b) => a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5;
  /** the loupe is right, `at` — where the point stands on the canvas */
  const right = async (at, fingerAt, what) => {
    await tid("draw-loupe").waitFor({ timeout: 4000 });
    const s = await boxes(), c = [(s.loupe.x + s.loupe.r) / 2, (s.loupe.y + s.loupe.b) / 2], R = (s.loupe.r - s.loupe.x) / 2;
    h.expect(s.ends.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) <= 1), `${what}: the gutter reaches the very middle of the loupe (${JSON.stringify(c)}; ${JSON.stringify(s.ends)})`);
    h.expect(Math.hypot((s.sight.x + s.sight.r) / 2 - c[0], (s.sight.y + s.sight.b) / 2 - c[1]) <= 1 && s.sight.r - s.sight.x < 34, `${what}: the thin sight is in the middle`);
    // the line points at the point: from the loupe's middle through its two ends
    const [a, b] = s.line, L = Math.hypot(at[0] - c[0], at[1] - c[1]), off = Math.abs((at[0] - c[0]) * (a[1] - c[1]) - (at[1] - c[1]) * (a[0] - c[0])) / L;
    h.expect(off <= 1.5 && Math.abs(Math.hypot(a[0] - at[0], a[1] - at[1]) - 22) <= 1.5, `${what}: a line from the point to the loupe (${off}; ${JSON.stringify([a, b, at])})`);
    h.expect(Math.hypot(c[0] - fingerAt[0], c[1] - fingerAt[1]) > R + 20, `${what}: the finger is not on it`);
    h.expect(s.loupe.x >= 0 && s.loupe.r <= h.layout.width && s.buttons.every((x) => !meets(s.loupe, x)), `${what}: whole, on no button (${JSON.stringify([s.loupe, s.buttons])})`);
    if (s.chip) h.expect(s.words.every((w) => !meets(s.chip, w)) && !meets(s.chip, s.loupe), `${what}: «${s.chip.says}» lies on no word (${JSON.stringify([s.chip, s.words])})`);
    return s;
  };
  /** both ends of a gutter as it is drawn, on the screen */
  const ends = (id) => p.evaluate((x) => { const l = [...document.querySelectorAll(`[data-testid="draw-svg"] [id="run-${x}"]`)].find((e) => e.getClientRects().length), m = l.getScreenCTM(); return [1, 2].map((n) => { const q = new DOMPoint(l[`x${n}`].baseVal.value, l[`y${n}`].baseVal.value).matrixTransform(m); return [q.x, q.y]; }); }, id);
  const closeWindow = async () => { if (h.layout.width < 820 && (await p.locator('[aria-modal="true"]').count())) { await pressEscUntilClosed(p); await sheetGone(p); } await pastDoubleTap(p); await stands(); };

  // a new gutter: 6 px off level — held level, and says so
  const A = await where(50, 200), B = await where(190, 200);
  await hand(A, [B[0], B[1] + 4], async (f) => {
    const s = await right([f[0], A[1]], f, "a new gutter");
    h.expect(s.chip && s.chip.says === "0°", "held level: it says so — " + JSON.stringify(s.chip));
    await h.shot("new");
  }, undefined, 350);
  await waitFor(async () => (await runs()).length === 1, "a gutter");
  h.expect((await p.getByTestId("draw-loupe").count()) === 0, "let go: no loupe");
  await closeWindow();

  /** under the pencil an end is moved once it is picked: a hold draws on from it (#5707) */
  const pickEnd = async (q) => { await p.mouse.click(...q); await pastDoubleTap(p); await settle(p); };
  // its free end, taken 15 px off and moved: the loupe is of the END, not of the finger
  const G = (await runs())[0].id, e0 = (await ends(G))[1], from = [e0[0] - 5, e0[1] + 14];
  await pickEnd(e0);
  await hand(from, [from[0] - 30, from[1] - 60], async (f) => {
    const e1 = (await ends(G))[1];
    h.expect(Math.hypot(e1[0] - f[0], e1[1] - f[1]) > 10, `the finger is off the end: ${e1} / ${f}`);
    await right(e1, f, "an end");
    await h.shot("end");
  });
  await closeWindow();

  // …up under the header: beside the finger, on no button
  const e2 = (await ends(G))[1];
  await pickEnd(e2);
  await hand(e2, [e2[0] - 10, h.layout.width < 820 ? 140 : 130], async (f) => { await right((await ends(G))[1], f, "by the top"); await h.shot("top"); });
  await closeWindow();

  // a whole gutter carried, a downspout carried: no point is put — no loupe
  const [a3, b3] = await ends(G), mid = [a3[0] + (b3[0] - a3[0]) * 0.35, a3[1] + (b3[1] - a3[1]) * 0.35], was = JSON.stringify((await runs())[0].geom);
  await canvasAt(p, ...mid);
  await send("touchStart", mid);
  await pastDoubleTap(p);
  await waitFor(async () => { await settle(p, { quietMs: 700, maxMs: 900 }); return true; }, "held");
  for (let i = 1; i <= 10; i++) await send("touchMove", [mid[0] + i, mid[1] + 6 * i]);
  await settle(p);
  h.expect((await p.getByTestId("draw-loupe").count()) === 0, "a whole gutter in the hand: no loupe");
  await h.shot("whole");
  await send("touchEnd");
  await waitFor(async () => JSON.stringify((await runs())[0].geom) !== was, "the gutter was carried");
  await closeWindow();
  await pickTool(p, "ds");
  const [a4, b4] = await ends(G);
  await p.mouse.click((a4[0] + b4[0]) / 2, (a4[1] + b4[1]) / 2);
  await waitFor(async () => (await els()).some((e) => e.kind === "downspout"), "a downspout is put");
  if (h.layout.width < 820) await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await closeWindow();
  const ds = (await els()).find((e) => e.kind === "downspout");
  const m = await p.locator(`[data-testid="draw-svg"]:visible [id="mark-${ds.id}"]`).first().evaluate((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await hand(m, [m[0] - 30, m[1] - 10], async () => { h.expect((await p.getByTestId("draw-loupe").count()) === 0, "a downspout in the hand: its flag, no loupe"); await h.shot("downspout"); }, () => p.evaluate(() => !!document.querySelector('[data-testid="draw-ds-flag"]')));
};
