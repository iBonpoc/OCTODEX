/**
 * e2e 514 — #2186 (founder 18.11: «когда я открываю чертеж, то обязательно на пустом экране должна быть инструкция, как
 * пользоваться чертежом»). Every view.
 * - an empty canvas: «Как рисовать» — four steps (a gutter, a downspout, the length, two fingers); the first stroke draws
 *   THROUGH it (the card takes no touch);
 * - after the first line the card is gone;
 * - «?» in the header shows the same steps any time;
 * - #2195 п.3: the browser of the runner has a mouse (a fine pointer): the steps say «мышью», no «пальцем» / «двумя пальцами»,
 *   and the 4th step says how the wheel moves and zooms the canvas («Ctrl/⌘ + колесо — приблизить», #4058; одной строкой — боком плашка не налезает на панель);
 * - #2195 п.5: a phone on its side (667×375): the card stands clear of the header and the toolbar;
 * - #2195 п.4: from 820 the steps stand in the side panel, the canvas is clean; after the first line the panel says how to pick.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, sheetGone, canvasAt, enableGutters } = require("../gutters.cjs");
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // the empty canvas says how
  await tid("draw-empty-help").waitFor({ timeout: 5000 });
  for (const s of ["line", "ds", "len", "zoom"]) h.expect((await tid(`draw-help-${s}`).count()) === 1, `the step «${s}» is there`);
  const card = await tid("draw-empty-help").innerText();
  const mouseWords = (txt) => /Как рисовать/.test(txt) && /downspout/i.test(txt) && /проведите мышью/.test(txt) && /Ctrl\/⌘\s\+\sколесо/.test(txt) && !/пальц/i.test(txt);
  h.expect(mouseWords(card), `the steps in words, for a mouse (${card.slice(0, 160)})`);
  await h.shot("empty");

  // #2195 п.5: a phone on its side — the card does not run over the header or the toolbar (then back to the view of the run)
  const vp0 = p.viewportSize();
  await p.setViewportSize({ width: 667, height: 375 });
  const clear = (a, b) => !a || !b || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  let boxes = {};
  const measure = async () => {
    const r = await tid("draw-surface").boundingBox();
    if (!r || Math.round(r.width) !== 667) return false;
    boxes = { card: await tid("draw-empty-help").boundingBox(), back: await tid("draw-back").boundingBox(), bar: await tid("draw-toolbar").boundingBox() };
    return !!boxes.card && clear(boxes.card, boxes.back) && clear(boxes.card, boxes.bar);
  };
  const t0 = Date.now();
  while (!(await measure()) && Date.now() - t0 < 5000) await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true))));
  h.expect(await measure(), `on its side the card is clear of the header and the toolbar (${JSON.stringify(boxes)})`);
  await h.shot("side");
  // back to the run's view on a fresh page: a resize back re-lays the screen (side nav, panel) for a while, and a stroke in the
  // middle of it misses (820/1280 under load) — the page loaded at its own size has nothing left to move
  await p.setViewportSize(vp0);
  await h.go("/module/gutters/draw");
  await tid("draw-empty-help").waitFor({ timeout: 8000 });

  // #2195 п.4: from 820 the steps stand in the side panel and the canvas is clean; on a phone — over the canvas
  const inPanel = (await tid("draw-panel").count()) > 0;
  if (inPanel) {
    h.expect((await tid("draw-panel").locator('[data-testid="draw-empty-help"]').count()) === 1, "820/1280: «Как рисовать» is in the side panel");
    h.expect((await tid("draw-empty").count()) === 0, "820/1280: nothing over the canvas");
    // the big text of the phone (DS §4.3, «Одна ДС» to #2195 п.4): the steps in the panel are whole — none cut by the panel's edge
    const p2 = await p.context().newPage();
    await p2.setViewportSize(p.viewportSize());
    await useFontScale(p2, 1.35);
    await p2.goto(p.url());
    const help2 = p2.getByTestId("draw-empty-help").locator("visible=true");
    await help2.waitFor({ timeout: 8000 });
    const pane = await p2.getByTestId("draw-panel").locator("visible=true").boundingBox();
    for (const s of ["line", "ds", "len", "zoom"]) {
      const r = await p2.getByTestId(`draw-help-${s}`).locator("visible=true").boundingBox();
      h.expect(!!r && r.x >= pane.x - 1 && r.x + r.width <= pane.x + pane.width + 1 && r.y + r.height <= pane.y + pane.height + 1, `big text: the step «${s}» is whole in the panel (${JSON.stringify(r)} in ${JSON.stringify(pane)})`);
    }
    await p2.close();
  }
  // the first stroke: on a phone right through the card's middle (it takes no touch), from 820 across the clean canvas; it draws, the card goes
  const sb = await tid("draw-surface").boundingBox(), pb = inPanel ? await tid("draw-panel").boundingBox() : null;
  const box = inPanel ? { x: sb.x, y: sb.y + sb.height * 0.3, width: pb.x - sb.x, height: sb.height * 0.4 } : await tid("draw-empty-help").boundingBox();
  const y = box.y + box.height / 2, x0 = box.x + box.width * 0.15, x1 = box.x + box.width * 0.85;
  await canvasAt(p, x0, y);
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 10, y);
  await p.mouse.up();
  await skipLength(p);
  await sheetGone(p);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] line:not([id^="halo"])').length >= 1, null, { timeout: 8000 })
    .catch(() => h.expect(false, "the stroke through the card drew a gutter"));
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-empty-help"]'), null, { timeout: 5000 })
    .catch(() => h.expect(false, "after the first line the card is gone"));

  // «?» shows the same steps. From 820 it stands a whole step off the name button: the two touch zones (44) never overlap (rule 3;
  // second design review); on a phone the header is for the client's name — it is the row «Как рисовать» of «⋯» (#3557)
  if (h.layout.width >= 820) {
    const name = (await tid("draw-to-lead").count()) ? await tid("draw-to-lead").boundingBox() : null;
    const q = await tid("draw-help").boundingBox();
    if (name && q) h.expect(q.x - (name.x + name.width) >= 12, `«?» is ≥ 12 px off «Привязать» (${Math.round(q.x - (name.x + name.width))})`);
    await tid("draw-help").click();
  } else {
    h.expect((await tid("draw-help").count()) === 0, "a phone: no «?» beside the name");
    await tid("draw-who").getByRole("button").click();
    await tid("draw-who-help").click();
  }
  const sheet = p.locator('[aria-modal="true"]').last();
  await sheet.waitFor({ timeout: 5000 });
  const said = await sheet.innerText();
  h.expect(mouseWords(said), `«?»: the same steps, for a mouse (${said.slice(0, 160)})`);
  await p.waitForFunction(() => !/пальц/i.test(document.body.innerText), null, { timeout: 5000 }).catch(() => h.expect(false, "no «пальцем» anywhere on the canvas for a mouse"));
  await h.shot("help");
};
