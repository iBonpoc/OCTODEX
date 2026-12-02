/**
 * e2e 3449 — spec 79 (#3449, the look — «Дизайн-система» №4): the drawing's checks. Every view.
 * - С1: a gutter of 30 ft with no downspout → in the summary plate «Проверить: 1» (warn icon and word), nothing popped up;
 * - the row opens «Проверка чертежа»; a press on «Gutter 1 · 30′» closes it and picks that gutter;
 * - С5: «Так задумано» (a swipe left; a long press on the web) → «Проверить» goes, the hint is in «Отмечено так задуманным · 1»;
 *   «Вернуть» on the toast brings it back;
 * - the measurement's review says «Проверка чертежа: 1» with «Править чертёж».
 * The measurement is put in before the app loads (h.seed). Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { undo } = require("../estimateLine.cjs");
const KEY = "octo.db.v5";
const M = "e2e3449";
const RUN = `${M}-r1`;
const HINT = `no_ds:${RUN}`;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules");
  await tid("module-gutters-enable").getByRole("button").click();
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...(g.elements || []).filter((e) => e.measurementId !== M), { id: RUN, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: {}, confidence: "drawn" }];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  // С1: the plate says it — a word with the warn icon, no popup
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-checks").filter({ hasText: "Проверить: 1" }).waitFor({ timeout: 8000 });
  h.expect((await tid("draw-summary-box").count()) === 1, "one plate of two rows, not a second plate (DS №4)");
  h.expect((await tid("draw-checks-sheet").count()) === 0, "nothing popped up by itself (#1856)");
  await h.shot("plate");

  // the list → the place on the canvas
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  const row = tid(`draw-check-${HINT}`).first();
  await row.waitFor({ timeout: 5000 });
  h.expect(/без downspout/.test(await row.innerText()) && /Gutter 1 · 30′/.test(await row.innerText()), "the finding and where it is");
  await h.shot("sheet");
  await row.click();
  await sheetGone(p);
  await tid("draw-selected").waitFor({ timeout: 5000 });

  // С5: «Так задумано» (a long press on the web) → no «Проверить», the hint in the folded group; «Вернуть» brings it back
  await tid("draw-checks").click();
  await tid("draw-checks-sheet").waitFor({ timeout: 5000 });
  await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const box = await row.boundingBox();
  await p.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await p.mouse.down();
  await tid(`draw-check-ok-${HINT}-menu`).waitFor({ timeout: 3000 });
  await p.mouse.up();
  await tid(`draw-check-ok-${HINT}-menu`).click();
  await tid("draw-checks-kept").filter({ hasText: /Отмечено так задуманным/ }).waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p);
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-checks"]'), null, { timeout: 5000 });
  h.expect(await undo(h), "«Вернуть» on the toast");
  await tid("draw-checks").filter({ hasText: "Проверить: 1" }).waitFor({ timeout: 5000 });

  // the review before the estimate: one line, «Править чертёж»
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-checks").filter({ hasText: "Проверка чертежа: 1" }).waitFor({ timeout: 8000 });
  await h.shot("view");
};
