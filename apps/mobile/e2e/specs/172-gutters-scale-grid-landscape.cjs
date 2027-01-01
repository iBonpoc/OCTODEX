/**
 * e2e 172 — длина рулеткой меняет линию, сетка, чистый лист в горизонтальном виде (просьба основателя 08.11;
 * docs/specs/33-gutters-canvas.md П20.13). Every view, then the same phone turned on its side (932 × 430).
 * - the canvas has a grid (minor and major lines);
 * - a gutter drawn, its length typed twice the drawn one → «Применить» → the line on the canvas is twice as long;
 * - turned on its side: no app menu, no side panel, no «Сохранено»/«Привязать» — the back button, the fit button,
 *   the toolbar and the drawing; a tap on a gutter opens its attributes in a sheet («Свойства»).
 * Finds things by testID / id; waits on what it checks.
 */
const { skipLength, canvasAt, openProps, doubleTapUntil, enableGutters } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs"); // the one that throws when a layer stays

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const runLine = () => svg().locator("line:not([id^=halo])").first().evaluate((l) => Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // the grid
  // its own screen-sized layer under the drawing (#1434)
  const grid = () => p.getByTestId("draw-grid").first();
  await waitFor(async () => ((await grid().locator("#grid-minor").getAttribute("d")) || "").length > 0, "a grid: minor lines");
  h.expect(((await grid().locator("#grid-major").getAttribute("d")) || "").length > 0, "a grid: major lines");

  // a gutter, its length typed twice the drawn one → the line is twice as long on the canvas
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const a0 = [b.x + b.width * 0.1, y];
  const a1 = [b.x + b.width * 0.3, y];
  await p.mouse.move(a0[0], a0[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a0[0] + ((a1[0] - a0[0]) * i) / 12, y);
  await p.mouse.up();
  await tid("quick-length").waitFor({ timeout: 5000 });
  const ftDrawn = Number(await tid("quick-length-ft").locator("input").inputValue());
  const px0 = await runLine();
  await tid("quick-length-ft").locator("input").fill(String(ftDrawn * 2));
  h.expect((await tid("quick-length-apply").innerText()).includes("Применить"), "the button says «Применить»");
  await tid("quick-length-apply").getByRole("button").click();
  await waitFor(async () => (await tid("quick-length").count()) === 0, "the sheet is gone");
  await waitFor(async () => {
    const px = await runLine();
    return px > px0 * 1.7 && px < px0 * 2.3;
  }, `the line is twice as long on the canvas (${px0} px before)`);
  await h.shot("scaled");

  // on its side: a clean sheet
  await sheetGone(p); // the length sheet is not only «count 0»: its layer is gone too — a tap or a measure after the resize must not meet it
  await p.setViewportSize({ width: 932, height: 430 });
  // the canvas has taken the new window: its box is the window's (at 390 nothing else in the layout changes, so nothing else tells)
  await waitFor(async () => { const r = await tid("draw-surface").boundingBox(); return !!r && Math.round(r.width) === 932 && Math.round(r.height) === 430; }, "on its side: the canvas fills the window");
  await waitFor(async () => (await tid("side-nav").count()) === 0, "on its side: no app menu");
  h.expect((await tid("draw-panel").count()) === 0, "on its side: no side panel");
  // wait on it (rule 19): the header row goes with the layout's next render, not with the menu
  await waitFor(async () => (await tid("draw-offline").count()) === 0 && (await tid("draw-to-lead").count()) === 1, "on its side: no banner; who it is for is said there too (#5523)");
  h.expect((await tid("draw-back").count()) === 1 && (await tid("draw-toolbar").count()) === 1, "back and the toolbar stay; «fit» is not in the header (#1273) — it is a button under the compass (#4750)");
  // «вписать»: a double tap on the empty place (the header has no button, a phone on its side has no «⋯»)
  const sb = await tid("draw-surface").boundingBox();
  const empty = [sb.x + sb.width * 0.9, sb.y + sb.height * 0.6];
  await canvasAt(p, empty[0], empty[1]);
  const pxBefore = await runLine();
  // the drawing is fitted: its line changes size (the whole drawing now fills the canvas) — waited on, the double tap tried again if the page took it as two single ones
  await doubleTapUntil(p, empty[0], empty[1], { fn: (before) => { const l = document.querySelector('[data-testid="draw-svg"] line:not([id^=halo])'); return !!l && Math.abs(Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value) - before) > 2; }, arg: pxBefore }, `the drawing was not fitted (${Math.round(pxBefore)} px before)`);
  await h.shot("landscape");
  // the attributes in a sheet, as upright
  await openProps(p, { force: true }); // on its side: a double tap on the picked gutter opens its sheet
  await tid("attr-panel").waitFor({ timeout: 5000 });
};
