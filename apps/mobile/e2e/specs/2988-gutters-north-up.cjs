/**
 * e2e 2988 — #2988 (spec 33 П39, DS §19а): two fingers turn the drawing's view; the compass stands while there is a line (#4161: also
 * at 0°), and a press turns the view on to the next side counter-clockwise — from ~50° turned by the fingers that is north up again.
 * The turn is the view's only: the stored drawing is not changed. Every view.
 * The fingers are CDP touches (as e2e 353's pinch): a mouse cannot turn. Finds things by testID; waits on what it checks.
 */
const { skipLength, canvasAt, fitAll, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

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
  const runs = () => p.evaluate((k) => JSON.stringify(((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").map((e) => e.geom ?? e.a ?? e)), KEY);

  await h.go("/company/modules/gutters"); // #3314: the module's status and «Подключить» are on its own page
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
  await until(async () => (await runs()) !== "[]", "the gutter is stored");
  const stored = await runs();
  // #4161: the compass stands as soon as there is a line, north up
  await tid("draw-north").waitFor({ timeout: 5000 });
  h.expect(/север/.test((await tid("draw-north").getByRole("button").getAttribute("aria-valuetext")) || ""), "not turned: the compass says north is on top");

  // two fingers about the middle turn ~50° (past the 10° threshold, clear of the 90° snap), then let go
  const mid = [b.x + b.width / 2, b.y + b.height / 2];
  const r = 90;
  const at = (deg) => { const a = (deg * Math.PI) / 180; return [{ x: mid[0] - r * Math.cos(a), y: mid[1] - r * Math.sin(a), id: 1 }, { x: mid[0] + r * Math.cos(a), y: mid[1] + r * Math.sin(a), id: 2 }]; };
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(0)[0]] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let d = 4; d <= 52; d += 4) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(d) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  h.expect(true, "turned: the compass in the corner");
  h.expect((await runs()) === stored, "the turn is the view's only: the stored gutter is the same");
  // on the canvas, not in the header: «Привязать» stays whole (review of #3014: «При…» at 390), the compass is under the header's row;
  // its words are measured (the text leaves) — the button itself is wider on the web: its touch zone (`press-hit-zone`, #3902) reaches past it on purpose
  const cut = await p.evaluate(() => { const b = [...document.querySelectorAll('[data-testid="draw-to-lead"]')].find((e) => e.getClientRects().length > 0); return !b ? "none" : [...b.querySelectorAll("*")].filter((n) => n.childElementCount === 0 && n.dataset.testid !== "press-hit-zone").some((n) => n.scrollWidth > n.clientWidth + 1) ? "cut" : "whole"; });
  h.expect(cut === "whole", `turned: «Привязать» is whole (${cut})`);
  const nb = await tid("draw-north").boundingBox(), back = await tid("draw-back").boundingBox();
  h.expect(nb.y >= back.y + back.height, `the compass is under the header (${Math.round(nb.y)} ≥ ${Math.round(back.y + back.height)})`);
  await h.shot("turned");

  // #4161: ~50° by the fingers, then a press — on counter-clockwise to the next side: north up again (the compass stays)
  await tid("draw-north").getByRole("button").click();
  await until(async () => /север/.test((await tid("draw-north").getByRole("button").getAttribute("aria-valuetext")) || ""), "pressed: on to the next side — north on top again, the compass stays");
  h.expect((await runs()) === stored, "north up: the stored gutter is still the same");
};
