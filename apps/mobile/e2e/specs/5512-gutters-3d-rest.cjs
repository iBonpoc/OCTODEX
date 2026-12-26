/**
 * e2e 5512 — what the drawing costs a phone while nobody touches it and while the house turns (#5478; the founder 26.12: «начал греться телефон,
 * когда я открываю 3D»). Every view. A house of eight walls with eight downspouts: at rest nothing on the page changes, on the plan and in 3D; a finger's
 * steps — five between two frames, as an iPhone sends them — are one picture; while it turns the paths are fewer, let go — each part is its own again;
 * the plan is not painted under the house.
 */
const { enableGutters } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const at = [[0, 0], [40, 0], [40, 6], [46, 6], [46, 26], [20, 26], [20, 30], [0, 30]].map(([x, y]) => [x * 12, y * 12]);
  g.measurements = [...g.measurements, { id: "e2e5512", label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements, ...at.flatMap((a, i) => [
    { id: `r${i}`, measurementId: "e2e5512", kind: "run", geom: { a, b: at[(i + 1) % 8] }, attrs: { story: 1 + (i % 2) }, confidence: "drawn" },
    { id: `d${i}`, measurementId: "e2e5512", kind: "downspout", geom: { runId: `r${i}`, atIn: 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" }])];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go("/module/gutters/draw?m=e2e5512");
  await tid("draw-3d-toggle").first().waitFor({ timeout: 10000 });
  await settle(p);

  /** what changed on the page in 120 frames of nobody's touch */
  const rest = () => p.evaluate(() => new Promise((done) => {
    let n = 0, left = 120;
    const o = new MutationObserver((l) => { n += l.length; });
    o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const step = () => (left-- ? requestAnimationFrame(step) : (o.disconnect(), done(n)));
    requestAnimationFrame(step);
  }));
  h.expect((await rest()) === 0, "the plan at rest: nothing is painted");
  await tid("draw-3d-toggle").first().getByRole("button").first().click();
  await tid("draw-3d-surface").first().waitFor({ timeout: 8000 });
  await settle(p);
  h.expect((await rest()) === 0, "3D at rest: nothing is painted");
  h.expect(!(await p.evaluate(() => document.querySelector('[data-testid="draw-svg"]').checkVisibility({ opacityProperty: true }))), "the plan is not painted under the house");

  const b = await tid("draw-3d-surface").first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  const paths = () => p.evaluate(() => document.querySelectorAll('[data-testid="draw-3d-surface"] path').length);
  const ids = () => p.evaluate(() => [...document.querySelectorAll('[id^="three-gutter:"], [id^="three-ds:"]')].map((e) => e.id).filter((v, i, l) => l.indexOf(v) === i).length);
  const before = await paths();
  h.expect((await ids()) === 16, `each gutter and downspout is there (${await ids()})`);
  // the steps go the way of the pointer that is really down: its number, and the element that holds it
  await p.evaluate(() => document.addEventListener("pointerdown", (e) => { window.__down = { id: e.pointerId, on: e.target }; }, { capture: true, once: true }));
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 30, y); // the turn has begun
  const turn = await p.evaluate(([x0, y0]) => new Promise((done) => {
    const el = document.querySelector('[data-testid="draw-3d-surface"]');
    const from = Number(el.dataset.turn);
    let pictures = 0, frames = 0, least = Infinity;
    const o = new MutationObserver((l) => { pictures += l.filter((m) => m.attributeName === "data-turn").length; });
    o.observe(el, { attributes: true });
    const step = () => {
      least = Math.min(least, el.querySelectorAll("path").length);
      if (frames++ === 20) { o.disconnect(); return done({ pictures, least, by: Number(el.dataset.turn) - from }); }
      for (let i = 1; i <= 5; i++) window.__down.on.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, composed: true, pointerId: window.__down.id, pointerType: "mouse", isPrimary: true, buttons: 1, button: -1, clientX: x0 + 30 + (frames - 1) * 5 + i, clientY: y0 }));
      setTimeout(() => requestAnimationFrame(step), 0);
    };
    requestAnimationFrame(step);
  }), [x, y]);
  h.expect(turn.by > 0.6, `the house went with the finger (${JSON.stringify(turn)})`);
  h.expect(turn.pictures <= 21, `100 steps in 20 frames — a picture a frame (${JSON.stringify(turn)})`);
  h.expect(turn.least < before * 0.85, `while it turns the paths are fewer (${before} → ${turn.least})`);
  await p.mouse.up();
  h.expect(await waited(p.waitForFunction(() => new Set([...document.querySelectorAll('[id^="three-gutter:"], [id^="three-ds:"]')].map((e) => e.id)).size === 16, null, { timeout: 4000 })), "let go — each part is its own again");
  await settle(p);
  h.expect((await rest()) === 0, "after a turn: nothing is painted");
  await h.shot("turned");
};
