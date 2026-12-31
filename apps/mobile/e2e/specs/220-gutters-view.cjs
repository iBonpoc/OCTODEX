/**
 * e2e 220 — «Просмотр замера» (основатель 09.11, #698 #699 #700 #707; docs/specs/33-gutters-canvas.md П20.25; #4331 founder 13.12). Every view.
 * - the canvas has no total and no estimate button under the drawing (#700); «Готово» at the top → the review;
 * - the review (#4331): the total first, above the drawing — «Смета по этому чертежу · по вашим ценам»; the demo list has no Gutters items, so
 *   no sum at all (it would mislead): «У позиций нет цены: N», «Сумма появится, когда у всех позиций будет цена.» and «Назначить цены»; no
 *   «$», no «Без цены» word; #3459/#4143 the warning under «Сейчас» «Без цены в смете: N» with «Открыть цены», one on the screen;
 * - the drawing folded to one line «Чертёж · gutters: 2 · … · downspouts: 1 · углы: 1»; opened — the sheet whole;
 * - «Что на доме» (#4331): the gutters «2 шт» with one length, the downspout «1 шт», the corners «1»; «Подробно» and its cards
 *   (along the wall / the face, the corner's cut, the parts) are gone — they are the crew's PDF;
 * - no «measure before cutting» note (#768, #1764); nobody linked → the one main action is «Привязать к клиенту или лиду» (#699);
 * - the drawing on the review is only to look at: a tap on it changes nothing in the store;
 * - «Править чертёж» → the canvas again, the drawing as it was;
 * - a technician opens the same review: the drawing and «Что на доме», no money — no total, no estimate action; «Цены ставит офис».
 * Finds things by testID; waits on what it checks.
 */
const { settle } = require("../settle.cjs");
const { skipLength, closeDsMenu, openView, backToCanvas, canEditDrawing, enableGutters, openDrawing, DS_MARK, pickTool } = require("../gutters.cjs");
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
    await pickTool(p, "line");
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
  await pickTool(p, "ds");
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
  // #4331: the total first — above the folded drawing; no price for the demo's Gutters lines → no sum, the count and «Назначить цены»
  const totalText = (await tid("view-total").innerText()).replace(/\u00a0/g, " ");
  h.expect(/Смета по этому чертежу · по вашим ценам/.test(totalText), `#4331 the total's caption: no estimate yet, by your prices (${totalText})`);
  h.expect(/Сумма появится, когда у всех позиций будет цена/.test(totalText) && !/\$/.test(totalText), `#4331 a line without a price: no sum, why (${totalText}); the count is the banner's (DS Б9)`);
  h.expect(!/\$/.test(totalText) && !/Без цены/.test(totalText), `#4331 no «$» and no «Без цены» word in the total (${totalText})`); // i18n-old: ok — the old word must be gone
  // #4373: while the banner offers «Создать позиции (N)» (the demo has no Gutters items), the total has no second way — one action at a time (DS §13.2)
  h.expect((await tid("view-total-noprice").count()) === 1 && (await tid("view-total-prices").count()) === 0 && /^Поставить цены \(\d+\)$/.test((await tid("view-noprice").getByRole("button").first().innerText()).trim()), "#4373, #4791: the banner sets the prices («Поставить цены (N)»); no «Назначить цены» next to it");
  const fold = tid("view-drawing-fold").first();
  // #4331: the total comes first — on a phone above the drawing; from 820 (two columns, #4925: the drawing tops the right one) to its left
  // (this spec opens the measurement as a page of its own: two columns from 820; the 1280 list panel is one column — not this spec)
  const totalBox = await tid("view-total").first().boundingBox();
  const foldBox = await fold.boundingBox();
  h.expect(h.layout.width < 820 ? totalBox.y < foldBox.y : totalBox.x < foldBox.x, "#4331 the total comes before the drawing");
  const foldText = (await fold.innerText()).replace(/\u00a0/g, " ");
  h.expect(/^Чертёж/.test(foldText.trim()), `#4331 the drawing folded to one line (${foldText})`);
  h.expect((await tid("view-svg").count()) === 0, "#4331 the drawing is folded at first");
  await openDrawing(p);
  h.expect((await p.getByTestId("view-svg").locator("visible=true").first().locator("line").count()) >= 2, "the drawing whole");
  // #4331: «Что на доме» — one length a row; «Подробно» and its cards are gone (the cut is the crew's PDF)
  await tid("view-house").waitFor({ timeout: 5000 });
  const row = async (id) => (await tid(id).innerText()).replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  h.expect(/2 участка/.test(await row("view-house-gutter-0")) && /\d+′/.test(await row("view-house-gutter-0")), `the gutters: how many and one length (${await row("view-house-gutter-0")})`);
  h.expect(/1 шт/.test(await row("view-house-ds-0")), `the downspout: «1 шт» (${await row("view-house-ds-0")})`);
  h.expect(/1 шт/.test(await row("view-house-corners")), `the corners: «1 шт» (#4500: the count once) (${await row("view-house-corners")})`);
  for (const id of ["view-details", "view-parts", "view-run-1", "view-ds-1"]) h.expect((await p.getByTestId(id).count()) === 0, `#4331 no ${id} any more`);
  h.expect((await p.locator('[data-testid^="view-corner-"]').count()) === 0, "#4331 no corner's card");
  h.expect(!/по стене|по лицевой|эт \d/.test(await tid("view-screen").innerText()), "no «по стене / по лицевой», no storey word on the screen"); // i18n-old: ok — the old words must be gone
  // #3459 / #4143 (variant B): the director is warned once, at the top right under «Сейчас» (before the sections), with «Открыть цены»
  const warn = tid("view-noprice").first();
  h.expect(/Без цены в смете: \d+/.test(await warn.innerText()), "#3459 the warning «Без цены в смете: N»");
  // #4171: the hint is true — an estimate with a line «нет цены» is never sent (П23.9), it does not «go out without them»
  h.expect(/Смету нельзя отправить, пока у них нет цены/.test(await warn.innerText()) && !/выйдет без них/.test(await warn.innerText()), `#4171 «Смету нельзя отправить, пока у них нет цены» (${await warn.innerText()})`); // i18n-old: ok (#4171: the old words must be gone)
  h.expect((await warn.getByRole("button").count()) >= 1, "#3459 «Открыть цены» for the director");
  h.expect((await tid("view-noprice").count()) === 1, "#4143 one warning on the screen (DS Б9), not a second one in the total's card");
  const nowBox = await tid("view-now").first().boundingBox();
  const warnBox = await warn.boundingBox();
  h.expect(!!nowBox && !!warnBox && warnBox.y > nowBox.y && (await tid("view-drawing-fold").first().boundingBox()).y > warnBox.y, "#4143 the warning is under «Сейчас», above the drawing");
  h.expect((await tid("view-test-prices").count()) === 0, "no «test prices» mark on the view (#1873, rule 9)"); // i18n-old: ok — the old mark must be gone
  // #768, #1764 (founder 16.11: «этой надписи не должно быть»): nothing about how it was measured
  h.expect((await tid("view-rough").count()) === 0 && !/промер|перемер|можно резать/.test(await tid("view-screen").innerText()), "no «measure before cutting» note");
  // nobody linked: one main action — link it
  h.expect((await tid("view-action-link").count()) === 1, "nobody linked → «Выбрать клиента» (#4364)");
  h.expect((await p.locator('[data-testid^="view-action-"]').locator("visible=true").count()) === 1, "one main action");
  h.expect((await tid("view-estimates").count()) === 0, "no estimates yet");
  await h.shot("view");

  // only to look at: a tap on the drawing changes nothing
  const before = JSON.stringify((await g()).elements.filter((e) => e.measurementId === m));
  // the drawing's middle in view: under it on 390 may be the tab bar (#4800 put «Концы и сливы» above the drawing — the tap went to «Клиенты»)
  await tid("view-svg").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await settle(p);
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
  await openDrawing(p);
  await tid("view-house-gutter-0").waitFor({ timeout: 5000 });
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
