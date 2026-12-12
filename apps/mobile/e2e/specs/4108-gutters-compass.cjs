/**
 * e2e 4108 — #4101 (founder 10.12: «там должна быть не стрелочка такая, типа как указатель, там должен быть компас. Такой, как в картах»;
 * spec 33 П39, DS §18.1, §19а): «Север вверх» on a turned drawing is a compass — the `compass` icon, not the `navigate` arrow — and its
 * needle turns with the view: the same angle as the canvas's turned layer, so it points to the drawing's north. #4161: it stands while
 * there is a line (0° too); a press turns the view on to the next side counter-clockwise — from ~50° that is north up; it stays. Every view. The fingers are CDP touches (as e2e 2988): a mouse cannot turn. Finds things by testID; waits on what it checks.
 * Scenarios of spec 33 П39 «Компас»: С1 (turned — the compass, its needle at the view's angle), С2 (pressed — on to the next side, 0° here; it stays).
 */
const { skipLength, canvasAt, fitAll, enableGutters } = require("../gutters.cjs");

// #3995 (B′): the needle with no circle — the round button is the circle (it read as an «eye» turned east or west)
const COMPASS = "M2.5 12h2M19.5 12h2M12 2.75";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const until = async (ok, what) => {
    for (let i = 0; i < 200; i++) {
      if (await ok()) return h.expect(true, what);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    h.expect(false, what);
  };
  /** the angle (degrees) of a transform */
  const ang = (t) => { if (!t || t === "none") return 0; const m = new DOMMatrix(t); return (Math.atan2(m.b, m.a) * 180) / Math.PI; };
  /** the canvas's turned layer (CanvasView `turnable`: the grid and the drawing turn together) */
  const layerDeg = () => p.evaluate((f) => { const e = [...document.querySelectorAll('[data-testid="draw-canvas"] > div')].find((x) => x.getClientRects().length > 0); return e ? new Function("return " + f)()(getComputedStyle(e).transform) : null; }, ang.toString());
  /** the compass's needle: the turned box round its icon inside the button (`IconButton iconTurn`) — the first turned one in it */
  const needleDeg = () => p.evaluate((f) => {
    const btn = [...document.querySelectorAll('[data-testid="draw-north"]')].find((x) => x.getClientRects().length > 0);
    if (!btn) return null;
    const turned = [...btn.querySelectorAll("div")].find((e) => { const t = getComputedStyle(e).transform; return t && t !== "none" && !/^matrix\(1, 0, 0, 1,/.test(t); });
    return turned ? new Function("return " + f)()(getComputedStyle(turned).transform) : 0;
  }, ang.toString());

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // one gutter
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await canvasAt(p, b.x + b.width * 0.3, y);
  await p.mouse.move(b.x + b.width * 0.3, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.3 + (0.4 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await fitAll(p);
  // #4161: the compass stands as soon as there is a line
  await tid("draw-north").waitFor({ timeout: 5000 });
  h.expect(true, "a line drawn: the compass stands, not turned");

  // two fingers about the middle turn ~50° (past the 10° threshold, clear of the 90° snap), then let go
  const mid = [b.x + b.width / 2, b.y + b.height / 2];
  const r = 90;
  const at = (d) => { const a = (d * Math.PI) / 180; return [{ x: mid[0] - r * Math.cos(a), y: mid[1] - r * Math.sin(a), id: 1 }, { x: mid[0] + r * Math.cos(a), y: mid[1] + r * Math.sin(a), id: 2 }]; };
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(0)[0]] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let d = 4; d <= 52; d += 4) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(d) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  await tid("draw-north").waitFor({ timeout: 5000 });
  // С1: the compass's picture, not the old arrow
  const paths = await tid("draw-north").first().evaluate((el) => [...el.querySelectorAll("path")].map((x) => x.getAttribute("d") || ""));
  h.expect(paths.some((d) => d.startsWith(COMPASS)), `С1 the button draws the compass (${paths.join(" | ").slice(0, 160)})`);
  // С1: its needle at the view's angle (the layer stands still once the fingers lift)
  let lay = null, nd = null;
  await until(async () => {
    lay = await layerDeg();
    nd = await needleDeg();
    return lay !== null && nd !== null && Math.abs(lay) > 10 && Math.abs(nd - lay) < 0.5;
  }, "С1 the needle turned with the view");
  h.expect(true, `С1 the view ${lay?.toFixed(1)}°, the needle ${nd?.toFixed(1)}° — it points to the drawing's north`);
  await h.shot("compass");

  // С2: pressed — on to the next side counter-clockwise: from ~50° that is north up; the compass stays (#4161)
  await tid("draw-north").getByRole("button").click();
  await until(async () => Math.abs((await layerDeg()) ?? 99) < 0.5, "С2 pressed: the view is at 0° (the next side), the compass stays");
  h.expect((await tid("draw-north").count()) === 1, "С2: the compass stays");
};
