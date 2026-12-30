/**
 * e2e 351 — #1273 (founder 12.11, spec 33 §3): the canvas's double tap. A SINGLE tap picks at once and does nothing else (no sheet, no flip
 * of a cap, no corner sheet) and never waits for a second; the SECOND tap on the same object inside motion.doubleTapMs opens what the
 * object has: a gutter — its properties (a sheet on the phone), a free end — «Конец желоба» (the cap there / none, L ↔ R), a corner — its
 * sheet; two taps on the empty place — the whole drawing; with «Водосток» two quick taps on a gutter put ONE downspout. «Вписать» left
 * the header — it is a row of «⋯». Every view. Finds things by testID; waits on what it checks (no pauses).
 */
const { skipLength, canvasAt, doubleTap, pastDoubleTap, fitAll, sheetGone, enableGutters, winSave, pickTool } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const frames = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // what a tap would have done is drawn
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const centre = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const closeSheet = async () => {
    await p.getByRole("button", { name: /^(Закрыть|Close|Cerrar)$/ }).last().click({ position: { x: 10, y: 10 } });
    await sheetGone(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4, x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.45;

  // «вписать» is not in the header any more
  h.expect((await tid("draw-fit").count()) === 0, "no «fit» button in the header");
  h.expect((await tid("draw-props").count()) === 0, "no «Свойства» on the toolbar");

  await stroke([x0, y], [x1, y]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 1, KEY, { timeout: 8000 });
  await pastDoubleTap(p);

  // — a gutter: a single tap picks (and opens nothing), the second one opens its properties
  const mid = [(x0 + x1) / 2, y];
  await canvasAt(p, mid[0], mid[1]);
  await p.mouse.click(...mid);
  await frames();
  await tid("draw-selected").waitFor({ timeout: 3000 });
  if (!wide) h.expect((await tid("attr-panel").count()) === 0, "a single tap on a gutter opens no sheet");
  await pastDoubleTap(p);
  await doubleTap(p, mid[0], mid[1]);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  if (!wide) await closeSheet();
  h.expect(true, "a double tap on a gutter: its properties");
  await h.shot("run");

  // — a free end: a single tap does not flip the cap; the second opens «Конец желоба»
  const caps = () => svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => g.id));
  const capIds = await caps();
  h.expect(capIds.length === 2, `two caps (${capIds.join(", ")})`);
  const capAt = await centre(svg().locator(`[id="${capIds[1]}"]`));
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  const sides = () => svg().locator('[id^="house-"]').evaluateAll((gs) => gs.map((g) => { const m = (e) => { const b = e.getBoundingClientRect(); return b.y + b.height / 2; }; return Math.sign(m(g) - m(g.ownerSVGElement.getElementById(g.id.replace("house-", "run-")))); })); // (#5521: the side is the house's band — over the level gutter or under it)
  const s0 = await sides();
  await p.mouse.click(...capAt);
  await frames();
  h.expect(JSON.stringify(await sides()) === JSON.stringify(s0), "a single tap on a cap flips nothing");
  // #5535 (founder 30.12: «не могу в чертеже поставить или удалить эндкапу»): one tap on a free end opens its window — once a double tap can no longer come
  await tid("end-sheet").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "#5535: one tap on a cap opens «Gutter end»"));
  await closeSheet();
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  await doubleTap(p, capAt[0], capAt[1]);
  await tid("end-sheet").waitFor({ timeout: 5000 });
  // «Удалить End Cap» (#3443): an action at once — the window closes, the end has no cap (stored in the gutter's geometry)
  await tid("end-cap-off").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt && e.geom.noCap && e.geom.noCap.some(Boolean)), KEY, { timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]').length === 1, null, { timeout: 5000 });
  await sheetGone(p);
  // opened again: a double tap on the end WITHOUT a cap opens the end's window (not the gutter's properties) — «Поставить End Cap» is
  // there (review of #1366) and puts the cap back at once
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  await doubleTap(p, capAt[0], capAt[1]);
  await tid("end-sheet").waitFor({ timeout: 5000 });
  h.expect((await tid("end-cap-off").count()) === 0, "an end without a cap: no «Удалить End Cap»");
  {
    // the face's row names where THIS end's cap goes after the flip — not the title's letter (design-review #3443: here it said «L» under «End Cap · L»)
    const was = (await tid("sheet-title").innerText()).trim().slice(-1);
    const says = ((await tid("end-flip").innerText()).match(/\b([LR])\b/) || [])[1];
    h.expect(says && says !== was, `the face's row says the other side (title ${was}, row ${says})`);
  }
  await h.shot("end");
  await closeSheet();
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  await p.mouse.click(...capAt);
  await tid("end-cap-on").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "#5535: one tap on a bare end: «Поставить End Cap»"));
  await tid("end-cap-on").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]').length === 2, null, { timeout: 5000 });
  await p.waitForFunction((k) => !((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt && e.geom.noCap && e.geom.noCap.some(Boolean)), KEY, { timeout: 8000 }); // «Поставить»: the mark is gone from the saved copy too
  await sheetGone(p);

  // #1855 (founder 16.11: «выбираю End Cap и нажимаю удалить — удаляется весь желоб»): one tap on a cap picks the cap — the chip
  // says «End cap» — and 🗑 takes the cap off; the gutter stays; «Отменить» puts the cap back
  // #5535: a finger that comes down again before the window is there (a line from this end, a hold, a pinch) comes instead of it
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  const down0 = Date.now();
  await p.mouse.click(...capAt);
  await p.mouse.down();
  const quick = Date.now() - down0 < 250; // a loaded machine was too slow for the second press: nothing to say
  await p.waitForFunction((t0) => performance.now() - t0 > 380, await p.evaluate(() => performance.now()), { polling: 20 });
  h.expect(!quick || (await tid("end-sheet").count()) === 0, "#5535: a new touch within the double-tap time: no window under the finger");
  await p.mouse.up();
  await pastDoubleTap(p);
  if (await tid("end-sheet").count()) await closeSheet();

  const runsN = (await els()).filter((e) => e.kind === "run").length;
  await pastDoubleTap(p);
  await canvasAt(p, capAt[0], capAt[1]);
  await p.mouse.click(...capAt);
  await p.waitForFunction(() => /End cap/.test([...document.querySelectorAll('[data-testid="draw-selected"]')].find((e) => e.getClientRects().length)?.textContent || ""), null, { timeout: 5000 }).catch(() => h.expect(false, "one tap on a cap: the chip says «End cap»"));
  await tid("end-sheet").waitFor({ timeout: 5000 }); // #5535
  await closeSheet();
  // #4909 п.8: the plate of the picked cap is the phone's other way to ITS window (#4793) — the end's, not the gutter's properties; from 820
  // the column is open and the plate is no button
  const capPlate = tid("draw-summary").first();
  if (wide) h.expect((await capPlate.getAttribute("role")) !== "button", "820/1280: the picked cap's plate is not a button");
  else {
    await pastDoubleTap(p);
    h.expect((await capPlate.getAttribute("role")) === "button", "the picked cap's plate is a button");
    await capPlate.click();
    await tid("end-sheet").waitFor({ timeout: 5000 });
    h.expect((await tid("end-cap-off").count()) === 1 && (await tid("attr-panel").count()) === 0, "a press on the cap's plate: the end's window, not the gutter's");
    await closeSheet();
  }
  await tid("draw-delete").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]').length === 1, null, { timeout: 5000 }).catch(() => h.expect(false, "🗑 on the picked cap: one cap left"));
  h.expect((await els()).filter((e) => e.kind === "run").length === runsN, `🗑 on the picked cap: the gutter stays (${runsN} → ${(await els()).filter((e) => e.kind === "run").length})`);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => e.getClientRects().length && /End [Cc]ap/.test(e.textContent || "")), null, { timeout: 5000 });
  // the toast's «Отменить» arms after `motion.doubleTapMs` (a second tap of a double tap never undoes): pressed once it is armed
  const armedAt = await p.evaluate(() => performance.now());
  await p.waitForFunction((t0) => performance.now() - t0 > 400, armedAt, { polling: 50 });
  // the window's own «Удалить» / «Поставить» toasts (#3443) can still stand: the newest is the 🗑's
  await p.locator('[data-testid="toast-text"]', { hasText: /End [Cc]ap/ }).last().locator("xpath=ancestor::*[.//*[@data-testid='toast-undo']][1]").locator('[data-testid="toast-undo"][aria-busy="false"]').click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="cap:"]').length === 2, null, { timeout: 5000 }).catch(() => h.expect(false, "«Отменить»: the cap is back"));

  // «Gutter end · L/R» rows live in the picked gutter's window (the column from 820; on the phone a double tap on the gutter opens it)
  // «Gutter end · L/R» of the picked gutter's free ends — #4100: those rows are no longer in «⋯»
  await p.getByTestId("draw-who").locator("visible=true").getByRole("button").click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  const items = (await tid("menu-items").innerText()).replace(/\s+/g, " ");
  h.expect(!/Gutter end/.test(items), `#4100: no «Gutter end» in «⋯» (${items})`);
  // #4100 (в): «Удалить замер» is the last item, red, after a line (DS Б4)
  const last = await tid("menu-items").evaluate((m) => { const xs = [...m.querySelectorAll('[role="menuitem"]')]; return { text: (xs[xs.length - 1]?.textContent || "").trim(), line: !!m.querySelector('[data-testid="menu-divider"]') }; });
  // #4281 (rule 32): every item has its own icon
  const bare = await tid("menu-items").evaluate((m) => [...m.querySelectorAll('[role="menuitem"]')].filter((e) => !e.querySelector("svg")).map((e) => (e.textContent || "").trim()));
  h.expect(bare.length === 0, `#4281: every item of «⋯» has its icon (without: ${bare.join(", ")})`);
  if (/Удалить замер/.test(items)) h.expect(last.text === "Удалить замер" && last.line, `#4100: «Удалить замер» last, after a line (${JSON.stringify(last)})`);
  await pressEscUntilClosed(p, tid("menu-items")); // #4793: no «Свойства» row in «⋯» — the picked gutter's window is a double tap on it (the column is already there from 820)
  if (!wide) { await pastDoubleTap(p); await doubleTap(p, mid[0], mid[1]); }
  await tid("attr-ends").waitFor({ timeout: 5000 });
  h.expect(/^Gutter end · [LR]$/.test((await tid("attr-end-0").or(tid("attr-end-1")).first().innerText()).trim()), "#4100: «Gutter end · L/R» rows in the gutter's window");
  await tid("attr-end-0").or(tid("attr-end-1")).first().getByRole("button").first().click();
  await tid("end-sheet").waitFor({ timeout: 5000 });
  if (!wide) await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getClientRects().length), null, { timeout: 5000 }).catch(() => h.expect(false, "#4100: the gutter's window is gone under the end's (one sheet at a time)"));
  await closeSheet();

  // — a corner: a single tap picks, the second opens the corner's sheet
  await pastDoubleTap(p);
  const ends = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const rightEnd = ends.sort((u, v) => v[0] - u[0])[0];
  await stroke(rightEnd, [rightEnd[0], rightEnd[1] + 90]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 2, KEY, { timeout: 8000 });
  await svg().locator('[id^="c:"]').first().waitFor({ timeout: 5000 });
  const k = await centre(svg().locator('[id^="c:"]').first());
  await pastDoubleTap(p);
  await canvasAt(p, k[0], k[1]);
  await p.mouse.click(...k);
  await frames();
  h.expect((await tid("corner-sheet").count()) === 0, "a single tap on a corner opens no sheet");
  // #3066 (founder 27.11: «нажимаю на угол — выделяется не угол, а весь gutter»): the tap picks the CORNER — a ring round its mark, no gutter
  // picked (no halo on a line), the chip says «Corner · …»
  await svg().locator('[id^="picked-c:"]').first().waitFor({ timeout: 3000 }); // a single tap on a corner: the corner has the ring
  h.expect((await svg().locator('[id^="picked-c:"]').count()) === 1, "a single tap on a corner: one ring");
  h.expect((await svg().locator('[id^="halo-"]').count()) === 0, "a single tap on a corner: no gutter is picked");
  await p.waitForFunction(() => /^Corner · (Outside|Inside|Bay) · \d+°/.test(([...document.querySelectorAll('[data-testid="draw-selected"]')].find((e) => e.getClientRects().length)?.textContent || "").trim()), null, { timeout: 3000 }).catch(() => h.expect(false, "the chip says «Corner · kind · N°»"));
  await pastDoubleTap(p);
  await doubleTap(p, k[0], k[1]);
  await tid("corner-sheet").waitFor({ timeout: 5000 });
  h.expect((await svg().locator('[id^="halo-"]').count()) === 0, "the corner's sheet: still no gutter picked");
  await closeSheet();
  // the chip of the picked corner opens its window too (crm-review #3066 №1: one tap + the chip, no 300 ms to catch)
  await tid("draw-summary").click();
  await tid("corner-sheet").waitFor({ timeout: 5000 });
  await closeSheet();
  // 🗑 with the corner picked takes the joint apart: the gutters stay, the corner is gone, «Вернуть» on the toast (crm-review #3066 №2)
  h.expect(!(await tid("draw-delete").getAttribute("aria-disabled")), "a picked corner: 🗑 is on");
  await tid("draw-delete").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-svg"] [id^="c:"]'), null, { timeout: 5000 });
  h.expect((await svg().locator("line:not([id^=halo])").count()) >= 2, "🗑 on a corner: both gutters stay");
  await h.expectText(/Угол разъединён/, "the toast says so");
  await tid("draw-undo").getByRole("button").click(); // «Назад» puts the corner back
  await svg().locator('[id^="c:"]').first().waitFor({ timeout: 5000 });

  // — the empty place: two taps show the whole drawing
  const width = async () => (await svg().locator('[id^="halo-"], [id^="run-"]').first().boundingBox()).width;
  const w0 = await width();
  const empty = [b.x + b.width * 0.85, b.y + b.height * 0.75];
  await pastDoubleTap(p);
  await canvasAt(p, empty[0], empty[1]);
  await doubleTap(p, empty[0], empty[1]);
  await p.waitForFunction(([w0]) => { const e = document.querySelector('[data-testid="draw-svg"] [id^="run-"]'); return !!e && e.getBoundingClientRect().width !== w0; }, [w0], { timeout: 5000 });
  // …and the same is a row of «⋯»
  await fitAll(p);
  h.expect((await tid("draw-surface").count()) === 1, "«Весь рисунок» in «⋯»: the canvas is still there");
  await h.shot("fit");

  // — «Водосток»: two quick taps on a gutter put ONE downspout (no double tap with this tool)
  await pastDoubleTap(p);
  await pickTool(p, "ds");
  const before = (await els()).filter((e) => e.kind === "downspout").length;
  const run1 = await svg().locator('[id^="halo-"], [id^="run-"]').first().boundingBox();
  const at = [run1.x + run1.width * 0.3, run1.y + run1.height / 2];
  await canvasAt(p, at[0], at[1]);
  await doubleTap(p, at[0], at[1]);
  await p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "downspout" && !e.deletedAt).length >= n, [KEY, before + 1], { timeout: 8000 });
  await frames();
  h.expect((await els()).filter((e) => e.kind === "downspout").length === before + 1, "two quick taps with «Водосток»: one downspout");
};
