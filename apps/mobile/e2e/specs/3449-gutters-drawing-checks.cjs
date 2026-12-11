/**
 * e2e 3449 — spec 79 (#3449, the look — «Дизайн-система» №4): the drawing's checks. Every view.
 * - С1: two gutters of 30 ft, a downspout on the first only → in the summary plate «Проверить: 1» (warn icon and word, one plate of
 *   two rows), nothing popped up;
 * - the row opens «Проверка чертежа»; a press on «Gutter 2 · 30′» closes it and picks that gutter;
 * - С5: «Всё верно» (#4163: the row's word step on every view; a native phone also a swipe) → in «Отмечено верным»; «Вернуть» on the toast brings it
 *   back; kept again — after a reload it stays kept (the drawing carries it), «Показать снова» brings it back;
 * - the measurement's review: «Проверка чертежа: 1», the finding, «Показать» → the canvas with the sheet open.
 * - #3459 PR2b (spec 79 §5.4): the demo's price list has no Gutters items, so «Проверить» counts one more — the price item: С8 its
 *   group «Цены» (no «Всё верно»), a press opens the module's prices and «Назад» comes back to the same drawing; С9 the technician
 *   has no price item.
 * - #4149: the finding's title is never cut (it wraps whole).
 * - С12, С13 (#4177): a corner of two kinds — its hint first, both kinds, both gutters, what the estimate counts; a press picks the gutter.
 * - #4163: the line over the list says what a press on a row does; «Всё верно» is the row's word step (under the words on 390, at the
 *   right end from 820) — no «›» beside it.
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { undo } = require("../estimateLine.cjs");
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e3449";
const R1 = `${M}-r1`;
const R2 = `${M}-r2`;
const HINT = `no_ds:${R2}`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  // the module's own page (#3314; #3837 — it went to the old list /company/modules): the helper presses «Подключить» there
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: R1, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: {}, confidence: "drawn" },
    { id: R2, measurementId: M, kind: "run", geom: { a: [0, 240], b: [360, 240] }, attrs: {}, confidence: "drawn" },
    { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: R1, atIn: 0 }, attrs: {}, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  // С1: the plate says it — a word with the warn icon, no popup
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  // С8: the drawing's hint and the price item — one count
  await tid("draw-checks").filter({ hasText: "Проверить: 2" }).waitFor({ timeout: 8000 });
  h.expect((await tid("draw-summary-box").count()) === 1, "one plate of two rows, not a second plate (DS №4)");
  h.expect((await tid("draw-checks-sheet").count()) === 0, "nothing popped up by itself (#1856)");
  await h.shot("plate");

  // the list → the place on the canvas
  const row = tid(`draw-check-${HINT}`).first();
  const openSheet = async () => {
    await tid("draw-checks").click();
    await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  };
  await openSheet();
  await row.waitFor({ timeout: 5000 });
  h.expect(/Нет downspout/.test(await row.innerText()) && /Gutter 2 · 30′/.test(await row.innerText()), "the finding and where it is");
  // #4149 (#4028): the finding is never cut — on 390 beside «Всё верно» it wraps whole, no «…»
  const cut = await row.evaluate((el) => [...el.querySelectorAll("div")].filter((d) => d.childElementCount === 0 && /Нет downspout/.test(d.textContent || "")).some((d) => d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1));
  h.expect(!cut, "the finding is whole, not cut with «…» (#4149)");
  await h.shot("sheet");
  // С11 #4163 (founder 10.12: «есть кнопка „так задумано“, а есть стрелочка… что она делает?»): the line over the list says what a press does;
  // the word step «Всё верно» stands under the row's words (a phone) or at its right end (820/1280) — no «›» beside it (DS §5.5)
  h.expect(/Нажмите на подсказку — покажем место на чертеже/.test(await tid("draw-checks-sheet").innerText()), "#4163: the line over the list says what the press does");
  const okBtn = tid(`draw-check-ok-${HINT}`);
  h.expect((await okBtn.count()) === 1 && (await okBtn.innerText()).trim() === "Всё верно", "#4163: the word step «Всё верно», seen without a swipe");
  {
    const rb = await row.boundingBox();
    const ob = await okBtn.boundingBox();
    if (h.layout.width < 600) h.expect(ob.y >= rb.y + rb.height - 1, `#4163 390: «Всё верно» under the row's words (${ob.y} vs ${rb.y + rb.height})`);
    else h.expect(ob.x > rb.x + rb.width / 2, "#4163 820/1280: «Всё верно» at the row's right end");
  }
  // #4162 (founder 10.12: «Мне ж чертёж весь придется искать?»): the drawing moved far off by the wheel (#4058: the wheel pans) — the press
  // on the row brings the place back into sight
  await pressEscUntilClosed(p);
  const surf = await tid("draw-surface").first().boundingBox();
  const seenLines = () => p.getByTestId("draw-svg").first().locator("line:not([id^=halo])").evaluateAll((ls, b) => ls.filter((l) => {
    const r = l.getBoundingClientRect();
    return r.right > b.x && r.left < b.x + b.width && r.bottom > b.y && r.top < b.y + b.height;
  }).length, surf);
  const lineAt = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] line:not([id^=halo])')].map((l) => `${l.getAttribute("x1")},${l.getAttribute("y1")}`).join("|"));
  const before = await lineAt();
  await p.mouse.move(surf.x + surf.width / 2, surf.y + surf.height / 2);
  for (let i = 0; i < 6; i++) await p.mouse.wheel(0, 900);
  // the wheel's quiet moment passed and the view is committed: the lines are drawn at new coordinates (not only moved by the live transform)
  await p.waitForFunction((was) => [...document.querySelectorAll('[data-testid="draw-svg"] line:not([id^=halo])')].map((l) => `${l.getAttribute("x1")},${l.getAttribute("y1")}`).join("|") !== was, before, { timeout: 5000 });
  await p.waitForFunction((b) => ![...document.querySelectorAll('[data-testid="draw-svg"] line:not([id^=halo])')].some((l) => {
    const r = l.getBoundingClientRect();
    return r.width + r.height > 0 && r.right > b.x && r.left < b.x + b.width && r.bottom > b.y && r.top < b.y + b.height;
  }), surf, { timeout: 5000 });
  h.expect((await seenLines()) === 0, "#4162 set-up: the drawing is off the screen");
  await openSheet();
  // the text, not the button on the right (on 390 the middle of the row is the button)
  await row.click({ position: { x: 40, y: 12 } });
  await sheetGone(p);
  await tid("draw-selected").waitFor({ timeout: 5000 });
  const back = await p.waitForFunction((b) => [...document.querySelectorAll('[data-testid="draw-svg"] line:not([id^=halo])')].some((l) => {
    const r = l.getBoundingClientRect();
    return r.width + r.height > 0 && r.right > b.x && r.left < b.x + b.width && r.bottom > b.y && r.top < b.y + b.height;
  }), surf, { timeout: 5000 }).then(() => true, () => false);
  h.expect(back, "#4162 the press on the hint brought its gutter into sight");

  // С5: «Всё верно» → the folded group; «Вернуть» on the toast brings it back at once
  await openSheet();
  await tid(`draw-check-ok-${HINT}`).click();
  await tid("draw-checks-kept").filter({ hasText: /Отмечено верным/ }).waitFor({ timeout: 5000 });
  // #4251: nothing left to check — «Всё в порядке» as a fact (the ok sign and the word), no «Нажмите на подсказку…» over it
  await tid("draw-check-none").filter({ hasText: "Всё в порядке" }).waitFor({ timeout: 5000 });
  h.expect((await tid("draw-check-none-icon").count()) === 1, "#4251 «Всё в порядке» has its ok sign");
  h.expect(!/Нажмите на подсказку/.test(await tid("draw-checks-sheet").innerText()), "#4251 no «Нажмите на подсказку…» when there is no hint");
  // the toast stands over the canvas: the sheet goes first
  await pressEscUntilClosed(p);
  // kept: only the price item is left (it has no «Всё верно»)
  await tid("draw-checks").filter({ hasText: "Проверить: 1" }).waitFor({ timeout: 5000 });
  h.expect(await undo(h), "«Вернуть» on the toast");
  await tid("draw-checks").filter({ hasText: "Проверить: 2" }).waitFor({ timeout: 5000 });
  // kept again: no «Проверить»; after a reload still kept (the drawing carries it — rule 6)
  await openSheet();
  await tid(`draw-check-ok-${HINT}`).click();
  await tid("draw-checks-kept").waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p);
  // kept: only the price item is left (it has no «Всё верно»)
  await tid("draw-checks").filter({ hasText: "Проверить: 1" }).waitFor({ timeout: 5000 });
  await h.go(`/module/gutters/draw?m=${M}&checks=1`);
  await tid("draw-checks-sheet").waitFor({ timeout: 8000 });
  await tid("draw-checks-kept").waitFor({ timeout: 5000 });
  h.expect((await tid(`draw-check-ok-${HINT}`).count()) === 0, "after a reload: still kept");
  await h.shot("kept");
  // «Показать снова» from the folded group
  await tid("draw-checks-kept").first().click();
  await tid(`draw-check-back-${HINT}`).waitFor({ timeout: 5000 });
  await tid(`draw-check-back-${HINT}`).click();
  await tid(`draw-check-ok-${HINT}`).waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p);
  await tid("draw-checks").filter({ hasText: "Проверить: 2" }).waitFor({ timeout: 5000 });

  // С8: the group «Цены» — the price item, no «Всё верно»; a press → the module's prices; «Назад» → the same drawing, the same count
  await openSheet();
  const price = tid("draw-check-price").first();
  await price.waitFor({ timeout: 5000 });
  h.expect(/Без цены в смете: \d+/.test(await price.innerText()), "the price item says how many lines have no price");
  h.expect(/Смету не отправить, пока нет цен/.test(await price.innerText()), `#4171 the item is true: the estimate is not sent without prices (${await price.innerText()})`);
  h.expect((await tid("draw-check-prices").filter({ hasText: "Всё верно" }).count()) === 0, "no «Всё верно» at the price item");
  await h.shot("price");
  await price.click();
  await sheetGone(p);
  await p.waitForURL(/\/module\/gutters\/prices/, { timeout: 8000 });
  await p.goBack();
  await p.waitForURL(new RegExp(`draw\\?m=${M}`), { timeout: 8000 });
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: "Проверить: 2" }).waitFor({ timeout: 8000 });

  // С12, С13 (#4177, spec 79 §5.5): a corner of K-Style 5″ and Half Round 6″ — its own hint, first in the list: both kinds, both gutters,
  // what the estimate counts; a press → the sheet closes, the first gutter is picked; the estimate is not changed (a hint only)
  {
    const M2 = `${M}-mix`;
    const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const g2 = st2.db.moduleData.gutters;
    g2.measurements = [...g2.measurements.filter((x) => x.id !== M2), { id: M2, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    g2.elements = [
      ...g2.elements.filter((e) => e.measurementId !== M2),
      { id: `${M2}-a`, measurementId: M2, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { profile: "k", size: "5" }, confidence: "drawn" },
      { id: `${M2}-b`, measurementId: M2, kind: "run", geom: { a: [360, 0], b: [360, 240] }, attrs: { profile: "half_round", size: "6" }, confidence: "drawn" },
      { id: `${M2}-d1`, measurementId: M2, kind: "downspout", geom: { runId: `${M2}-a`, atIn: 0 }, attrs: {}, confidence: "drawn" },
      { id: `${M2}-d2`, measurementId: M2, kind: "downspout", geom: { runId: `${M2}-b`, atIn: 240 }, attrs: {}, confidence: "drawn" },
    ];
    await h.seed(KEY, st2);
    await h.go(`/module/gutters/draw?m=${M2}&checks=1`);
    await tid("draw-checks-sheet").waitFor({ timeout: 8000 });
    const MIX = `corner_mixed:${M2}-a:${M2}-b:10:k/5|half_round/6`;
    const mix = tid(`draw-check-${MIX}`).first();
    await mix.waitFor({ timeout: 5000 });
    const said = (await mix.innerText()).replace(/[\u00A0\u2011]/g, (c) => (c === "\u00A0" ? " " : "-"));
    h.expect(/Угол K-Style 5″ ↔ Half Round 6″/.test(said), `С12: both kinds said (${said})`);
    h.expect(/Gutter 1 и Gutter 2/.test(said), `С12: both gutters (${said})`);
    h.expect(/В смете — угол K-Style 5″/.test(said), `С12: what the estimate counts (${said})`);
    const firstRow = await p.locator('[data-testid^="draw-check-"]').locator("visible=true").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")).find((id) => /^draw-check-(no_ds|far_ds|near_corner|ds_off_run|corner_mixed):/.test(id || "")));
    h.expect(firstRow === `draw-check-${MIX}`, `С12: first in the list (${firstRow})`);
    const cut = await mix.evaluate((el) => [...el.querySelectorAll("div")].filter((x) => x.childElementCount === 0 && /Угол/.test(x.textContent || "")).some((x) => x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1));
    h.expect(!cut, "С12: the corner's words are whole, not cut with «…»");
    await h.shot("mixed");
    await mix.click({ position: { x: 40, y: 12 } });
    await sheetGone(p);
    await tid("draw-selected").waitFor({ timeout: 5000 });
    h.expect(/Gutter/.test(await tid("draw-selected").innerText()), "С13: the press picked the corner's gutter");
  }

  // the review before the estimate: one line with the finding, «Показать» → the canvas with the sheet open
  await h.go(`/module/gutters/view?m=${M}`);
  const banner = tid("view-checks").filter({ hasText: "Проверка чертежа: 1" }).first();
  await banner.waitFor({ timeout: 8000 });
  h.expect(/Нет downspout/.test(await banner.innerText()), "the finding is said on the review");
  await h.shot("view");
  await tid("view-checks-action").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 8000 });

  // С9: the technician — no price item: «Проверить» is the drawing's hint alone, the sheet has no «Цены»
  await h.seed("octo.role.v1", "tech");
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: "Проверить: 1" }).waitFor({ timeout: 8000 });
  await openSheet();
  await tid(`draw-check-${HINT}`).first().waitFor({ timeout: 5000 });
  h.expect((await tid("draw-check-price").count()) === 0, "С9: no price item for the technician");
};
