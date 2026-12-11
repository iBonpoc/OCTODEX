/**
 * e2e 4255 — «Проверка чертежа» with many hints (#4255, design-review #4251): the sheet scrolls — the last hint and its «Всё верно» are
 * reached and seen whole on every view; the price item's line «Смету не отправить, пока нет цен, — поставьте их» leaves no word alone on
 * its last line (the last two words stay together). Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const M = "e2e4255";
  const run = (id, a, b) => ({ id: `${M}-${id}`, measurementId: M, kind: "run", geom: { a, b }, attrs: {}, confidence: "drawn" });
  st.db.moduleData = st.db.moduleData || {};
  // eight gutters, a downspout on the first only: seven hints «Нет downspout» (and the price item — the demo's prices have no gutters)
  st.db.moduleData.gutters = {
    measurements: [{ id: M, label: null, status: "draft", propertyId: st.db.properties[0].id, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }],
    elements: [
      run("r1", [0, 0], [360, 0]), run("r2", [0, -200], [300, -200]), run("r3", [0, -400], [240, -400]), run("r4", [400, -100], [400, -330]),
      run("r5", [500, -100], [700, -100]), run("r6", [0, -600], [200, -600]), run("r7", [300, -600], [500, -600]), run("r8", [0, -800], [200, -800]),
      { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: `${M}-r1`, atIn: 10 }, attrs: { shape: "rect", size: "3x4" }, confidence: "drawn" },
    ],
  };
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  const checks = p.getByTestId("draw-checks").locator("visible=true");
  await checks.filter({ hasText: /Проверить: 8/ }).waitFor({ timeout: 8000 });
  await checks.click();
  const sheet = p.getByTestId("draw-checks-sheet").locator("visible=true");
  await sheet.waitFor({ timeout: 5000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="draw-check-ok-"]').length === 7, null, { timeout: 5000 });

  // the last hint: reached by the sheet's own scroll and seen whole (its frame and its «Всё верно» inside the screen)
  const last = p.locator('[data-testid^="draw-check-ok-"]').last();
  await last.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => {
    const b = [...document.querySelectorAll('[data-testid^="draw-check-ok-"]')].pop()?.getBoundingClientRect();
    return !!b && b.top >= 0 && b.bottom <= innerHeight;
  }, null, { timeout: 5000 }).catch(() => {});
  const seen = await p.evaluate(() => {
    const ok = [...document.querySelectorAll('[data-testid^="draw-check-ok-"]')].pop();
    const row = ok?.closest('[data-testid^="draw-check-"]:not([data-testid^="draw-check-ok-"])');
    const r = (row || ok).getBoundingClientRect(), b = ok.getBoundingClientRect();
    return { row: [Math.round(r.top), Math.round(r.bottom)], ok: [Math.round(b.top), Math.round(b.bottom)], h: innerHeight };
  });
  h.expect(seen.ok[0] >= 0 && seen.ok[1] <= seen.h, `the last hint's «Всё верно» is reached and seen whole (${JSON.stringify(seen)})`);
  h.expect(seen.row[1] <= seen.h + 1, `the last hint's frame is seen whole (${JSON.stringify(seen)})`);
  await h.shot("last");

  // the price item's line: its last word is never alone on the last line (#4255: «их» hung on 820/1280)
  await p.getByTestId("draw-check-price").locator("visible=true").scrollIntoViewIfNeeded();
  const lone = await p.evaluate(() => {
    const row = [...document.querySelectorAll('[data-testid="draw-check-price"]')].find((e) => e.getClientRects().length > 0);
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) if (/поставьте/.test(n.textContent || "")) break;
    if (!n) return "no line";
    const s = n.textContent, words = [...s.matchAll(/\S+/g)];
    const top = (m) => { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); return Math.round(r.getBoundingClientRect().top); };
    const [a, b] = words.slice(-2);
    return top(a) === top(b) ? "" : `«${b[0]}» alone on its line`;
  });
  h.expect(lone === "", `the price item's line keeps its last words together (${lone})`);
};
