/**
 * e2e 220 — «Просмотр замера» (основатель 09.11, #698 #699 #700 #707; docs/specs/33-gutters-canvas.md П20.25). Every view.
 * - the canvas has no total and no estimate button under the drawing (#700); «Готово» at the top → the review;
 * - the review: the drawing whole; under «Подробно» (П25.3 Б7) the gutters by number (along the wall / along the face, storey, size), the corner
 *   with its cut, the downspout, the parts; the total — the estimate's from the same parts (#4133: no item → not in the sum; #4143: none priced → «Без цены»); #3459/#4143 the warning (under «Сейчас») «Без цены в смете: N» with «Открыть цены»; «Замер примерный — перед резкой
 *   промерьте» (the drawing is rough);
 * - nobody linked → the one main action is «Привязать к клиенту или лиду» (#699);
 * - the drawing on the review is only to look at: a tap on it changes nothing in the store;
 * - «Править чертёж» → the canvas again, the drawing as it was;
 * - a technician opens the same review: the drawing and the list, no money — no total, no estimate action.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, closeDsMenu, openView, backToCanvas, pressWhenStill, canEditDrawing, enableGutters, DS_MARK } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const g = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters ?? { measurements: [], elements: [] }, DB_KEY);
  const runsCount = () => p.getByTestId("draw-svg").first().locator("line:not([id^=halo])").count();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-done").count()) === 0, "nothing drawn: no «Готово»");

  // an L (a corner) and a downspout
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.6;
  await stroke([x0, y], [x1, y]);
  await waitFor(async () => (await runsCount()) === 1, "one run");
  await stroke([x1 + 4, y + 3], [x1 + 4, y + b.height * 0.2]);
  await waitFor(async () => (await runsCount()) === 2, "two runs — a corner");
  await tid("draw-tool-ds").getByRole("button").click();
  await p.mouse.click((x0 + x1) / 2, y + 3);
  await closeDsMenu(p);
  await waitFor(async () => (await p.getByTestId("draw-svg").first().locator(DS_MARK).count()) >= 1, "a downspout");
  h.expect((await tid("draw-money").count()) === 0 && (await tid("draw-total").count()) === 0 && (await p.locator('[data-testid^="draw-estimate-"]').locator("visible=true").count()) === 0, "no total and no estimate button under the drawing (#700)");
  await tid("draw-done").waitFor({ timeout: 8000 });
  const mid = () => new URL(p.url()).searchParams.get("m");

  // «Готово» → the review
  await openView(p);
  const m = mid();
  h.expect(!!m, "the review names the measurement");
  await tid("view-svg").waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("view-svg").locator("visible=true").first().locator("line").count()) >= 2, "the drawing whole");
  // what it is made of is folded under «Подробно» (spec 33 П25.3 Б7)
  h.expect((await tid("view-parts").count()) === 0, "the parts are folded");
  await pressWhenStill(tid("view-details").getByRole("button"));
  await tid("view-parts").waitFor({ timeout: 5000 });
  for (const id of ["view-run-1", "view-run-2", "view-ds-1", "view-parts"]) h.expect((await tid(id).count()) === 1, `the review has ${id}`);
  h.expect(/по стене .* по лицевой/.test(await tid("view-run-1").innerText()), "a gutter: along the wall and along the face");
  // one storey: «эт N» tells nothing and is not written (#1275, #1766)
  h.expect(!/эт \d/.test(await tid("view-run-1").innerText()), "a gutter of a one-storey drawing: no storey word");
  h.expect((await p.locator('[data-testid^="view-corner-"]').locator("visible=true").count()) === 1, "the corner with its cut");
  h.expect(/Угол .*°/.test(await p.locator('[data-testid^="view-corner-"]').locator("visible=true").first().innerText()), "the corner: kind and angle");
  // #4133: the total is the estimate's — the demo list has no Gutters items. #4143: then the card says «Без цены», never $0.00 («free»)
  const totalText = await tid("view-total").innerText();
  h.expect(/Без цены/.test(totalText) && !/\$/.test(totalText), `#4143 no price at all: «Без цены», not $0.00 (${totalText})`);
  // #3459 / #4143 (variant B): the director is warned once, at the top right under «Сейчас» (before the sections), with «Открыть цены»
  const warn = tid("view-noprice").first();
  h.expect(/Без цены в смете: \d+/.test(await warn.innerText()), "#3459 the warning «Без цены в смете: N»");
  // #4171: the hint is true — an estimate with a line «нет цены» is never sent (П23.9), it does not «go out without them»
  h.expect(/Смету нельзя отправить, пока у них нет цены/.test(await warn.innerText()) && !/выйдет без них/.test(await warn.innerText()), `#4171 «Смету нельзя отправить, пока у них нет цены» (${await warn.innerText()})`); // i18n-old: ok (#4171: the old words must be gone)
  h.expect((await warn.getByRole("button").count()) >= 1, "#3459 «Открыть цены» for the director");
  h.expect((await tid("view-noprice").count()) === 1, "#4143 one warning on the screen (DS Б9), not a second one in the total's card");
  const nowBox = await tid("view-now").first().boundingBox();
  const warnBox = await warn.boundingBox();
  h.expect(!!nowBox && !!warnBox && warnBox.y > nowBox.y && (await tid("view-drawing").first().boundingBox()).y > warnBox.y, "#4143 the warning is under «Сейчас», above the drawing");
  h.expect((await tid("view-test-prices").count()) === 0, "no «test prices» mark on the view (#1873, rule 9)"); // i18n-old: ok — the old mark must be gone
  // #768, #1764 (founder 16.11: «этой надписи не должно быть»): nothing about how it was measured
  h.expect((await tid("view-rough").count()) === 0 && !/промер|перемер|можно резать/.test(await tid("view-screen").innerText()), "no «measure before cutting» note");
  // nobody linked: one main action — link it
  h.expect((await tid("view-action-link").count()) === 1, "nobody linked → «Привязать к клиенту или лиду»");
  h.expect((await p.locator('[data-testid^="view-action-"]').locator("visible=true").count()) === 1, "one main action");
  h.expect((await tid("view-estimates").count()) === 0, "no estimates yet");
  await h.shot("view");

  // only to look at: a tap on the drawing changes nothing
  const before = JSON.stringify((await g()).elements.filter((e) => e.measurementId === m));
  const sv = await tid("view-svg").boundingBox();
  await p.mouse.click(sv.x + sv.width / 2, sv.y + sv.height / 2);
  await p.mouse.move(sv.x + sv.width * 0.3, sv.y + sv.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(sv.x + sv.width * 0.6, sv.y + sv.height * 0.6, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(500);
  // on a failure say WHICH element and field moved (#806: red 5 times on CI at 390 dark, never locally)
  const afterEls = (await g()).elements.filter((e) => e.measurementId === m);
  const beforeEls = JSON.parse(before);
  const moved = JSON.stringify(afterEls) === before ? "" : afterEls.length !== beforeEls.length ? `element count ${beforeEls.length} -> ${afterEls.length}` : afterEls.flatMap((e, i) => Object.keys(e).filter((k) => JSON.stringify(e[k]) !== JSON.stringify(beforeEls[i][k])).map((k) => `${e.kind}.${k}: ${JSON.stringify(beforeEls[i][k])} -> ${JSON.stringify(e[k])}`)).join("; ");
  h.expect(JSON.stringify(afterEls) === before, `the review's drawing changes nothing (${moved})`);

  // «Править чертёж» → the canvas, the drawing as it was
  await backToCanvas(p);
  await waitFor(async () => (await runsCount()) === 2, "back on the canvas: the two runs");

  // a technician: the same review, no money
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go(`/module/gutters/view?m=${encodeURIComponent(m)}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await pressWhenStill(tid("view-details").getByRole("button"));
  await tid("view-run-1").waitFor({ timeout: 5000 });
  h.expect((await tid("view-total").count()) === 0 && (await tid("view-test-prices").count()) === 0, "a technician sees no total");
  // #3459: the technician is told the office sets the prices — no «Цены» (he cannot change them); one banner at a time (DS Б9);
  // #4171: and that the estimate can not be sent until then (never «it goes out without them»)
  h.expect((await tid("view-checks").count()) === 0, "the check is real: no checks banner in its place");
  await tid("view-noprice").waitFor({ timeout: 5000 });
  h.expect(/пока офис не поставит цены/.test(await tid("view-noprice").innerText()), `#3459/#4171 a technician: «Смету не отправить, пока офис не поставит цены» (${await tid("view-noprice").innerText()})`);
  h.expect((await tid("view-noprice").getByRole("button").count()) === 0, "#3459 a technician: no «Открыть цены»");
  await h.shot("tech-noprice");
  h.expect((await p.locator('[data-testid^="view-action-"]').locator("visible=true").count()) === 0, "a technician: no estimate action");
  h.expect(await canEditDrawing(p), "a technician can go back to the drawing (#2995: «⋯ → Править чертёж»)");
  await h.shot("view-tech");
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));
};
