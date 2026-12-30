/**
 * e2e 3300 — one window per kind of part (spec 72 §4, #3300; founder 01.12: «окна… должны быть все одинаковые»). Every view.
 * С3: a gutter just drawn — the length only and «Ещё свойства ›»; it keeps the length and opens the whole window «Gutter N».
 * С4: a corner — «Corner N» (the head on the phone), «Раскрой» open, the sketch and «Угол по замеру» folded, the way it is made in it;
 *     «Закрыть» after an edit asks, «Не сохранять» takes the edit back.
 * С8: an end cap (#3443) — «End Cap · L/R»; the face's row on top, «Удалить End Cap» a red action under it: the window closes, the cap
 *     is gone and stored; «Вернуть» on the toast puts it back.
 * 820/1280 (design-review #3300): a gutter's edit in the column on the right is kept when an end cap's window opens over it and is closed.
 * Finds things by testID; waits on what it checks.
 */
const { canvasAt, doubleTap, pastDoubleTap, winSave, winClose, sheetGone, enableGutters, pickAttr, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const titleOf = async (inPanel) => (await tid(wide && inPanel ? "attr-title" : "sheet-title").first().innerText()).trim();
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run"), KEY);
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const centre = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };

  await h.go("/company/modules/gutters"); // #3314: the module's status and «Подключить» are on its own page
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.45;
  const y0 = b.y + b.height * 0.24, y1 = b.y + b.height * 0.55;

  // С3: the first gutter — its length only, then «Ещё свойства ›»
  await stroke([x0, y0], [x1, y0]);
  await tid("quick-length").waitFor({ timeout: 5000 });
  // the length window holds the length only (on 820/1280 the column on the right keeps the selected gutter's whole window beside it)
  h.expect((await p.getByTestId("quick-length").locator('[data-testid="attr-profile"]').count()) === 0, "С3: right after drawing — the length only, no properties");
  await tid("quick-length-more").getByRole("button").click();
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await waitFor(async () => /^K-Style 5″$/.test(await titleOf(true)), `С3: «Ещё свойства» opens the whole window, titled by its kind (#4155) («${await titleOf(true)}»)`);
  await waitFor(async () => (await runs()).length === 1, "С3: the gutter and its length are kept");
  await h.shot("drawn-more");
  if (!wide) await winSave(p);

  // a second gutter from the right end, turning down: a corner
  await pastDoubleTap(p);
  await stroke([x1, y0], [x1, y1]);
  const apply = tid("quick-length-apply");
  // optional: a turn drawn from an end may take its length from the drawing without the window — the corner is what is checked
  if (await apply.count()) { await apply.first().getByRole("button").click(); await sheetGone(p); }
  await waitFor(async () => (await svg().locator('[id^="c:"]').count()) === 1, "a corner");

  // С4: the corner's window
  const at = await centre(svg().locator('[id^="c:"]'));
  await canvasAt(p, at[0], at[1]);
  await doubleTap(p, at[0], at[1]);
  await tid("corner-sheet").waitFor({ timeout: 5000 });
  h.expect(/^Corner · (№|#)\s?1 (и|and) (№|#)\s?2$/.test((await tid("sheet-title").innerText()).trim()), "С4: the window named by its gutters «Corner · № 1 и № 2», as the canvas labels them (#3805)");
  h.expect((await tid("corner-cut").count()) === 1 && (await tid("corner-sketch").count()) === 0 && (await tid("corner-triangle").count()) === 0, "С9: «Раскрой» open, the sketch and «Угол по замеру» folded");
  h.expect((await tid("corner-method").count()) === 1, "the way the corner is made — in the corner's window");
  // #3830 п.2: nothing changed yet — «Сохранить» stands dimmed and does not take a press; after the first edit it is the main button
  const saveOff = async () => (await p.getByTestId("attr-win-save").locator("visible=true").last().getByRole("button").getAttribute("aria-disabled")) === "true";
  h.expect(await saveOff(), "#3830 п.2: no edit — «Сохранить» is dimmed");
  const kind0 = (await tid("corner-kind").locator('[aria-checked="true"]').innerText()).trim();
  const other = kind0 === "Outside" ? "Inside" : "Outside";
  await tid("corner-kind").getByRole("radio", { name: other, exact: true }).click();
  await waitFor(async () => (await tid("corner-kind").locator('[aria-checked="true"]').innerText()).trim() === other, `${other} picked`);
  await waitFor(async () => !(await saveOff()), "#3830 п.2: after an edit «Сохранить» can be pressed");
  await h.shot("corner");
  // #3890: on the phone the sheet's ✕ is the same way out as «Закрыть» — with an edit it asks the same question; «Продолжить правку» keeps the window
  if (!wide) {
    await tid("sheet-close").last().click();
    await p.getByText("Сохранить изменения?").locator("visible=true").first().waitFor({ timeout: 3000 });
    await p.getByRole("button", { name: "Продолжить правку" }).locator("visible=true").first().click();
    await waitFor(async () => (await p.getByText("Сохранить изменения?").locator("visible=true").count()) === 0 && (await tid("corner-sheet").count()) > 0, "#3890: ✕ asked; «Продолжить правку» keeps the corner's window");
  }
  await winClose(p);
  await p.getByText("Сохранить изменения?").locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect(true, "С4: «Закрыть» after an edit asks");
  await p.getByRole("button", { name: "Не сохранять" }).locator("visible=true").first().click();
  await sheetGone(p);
  await waitFor(async () => (await tid("corner-sheet").count()) === 0, "the corner's window closed");

  if (wide) {
    // the column on the right: the first gutter's profile changed, not saved — then an end cap's window opens over it and «Закрыть»
    await pastDoubleTap(p);
    await canvasAt(p, (x0 + x1) / 2, y0);
    await p.mouse.click((x0 + x1) / 2, y0);
    await tid("attr-kind-open").first().waitFor({ timeout: 5000 }); // #4154: the profile is on the page «Вид gutter» (pickAttr opens it)
    await pickAttr(p, "attr-profile", "half_round");
    await sheetGone(p);
    await pastDoubleTap(p);
    const at0 = await centre(svg().locator('[id^="cap:"]').first());
    await canvasAt(p, at0[0], at0[1]);
    await doubleTap(p, at0[0], at0[1]);
    await tid("end-sheet").waitFor({ timeout: 5000 });
    // the end cap's window has no «Закрыть | Сохранить» (#3830 п.1): ✕ in its head
    await tid("sheet-close").last().click();
    // nothing changed in the end cap's window: ✕ closes it without asking (the column's edit is not that window's)
    const asks = () => p.getByText("Сохранить изменения?").locator("visible=true").count();
    await waitFor(async () => (await tid("end-sheet").count()) === 0 || (await asks()) > 0, "the end cap's window closes or asks");
    h.expect((await asks()) === 0, "820/1280: the end cap's «Закрыть» does not ask about the column's edit");
    await waitFor(async () => (await tid("end-sheet").count()) === 0, "the end cap's window closed");
    await sheetGone(p);
    await waitFor(async () => (await runs()).some((r) => r.attrs && r.attrs.profile === "half_round"), "820/1280: the column's edit stays after the end cap's «Закрыть»");
  }

  // the face's row names where THIS cap goes after the flip — the other letter than the title's (design-review #3443: on one end it
  // said the title's letter)
  const expectFlipSays = async () => {
    const was = (await tid("sheet-title").innerText()).trim().slice(-1);
    const says = ((await tid("end-flip").innerText()).match(/\b([LR])\b/) || [])[1];
    h.expect(says && says !== was, `the face's row says the other side (title ${was}, row ${says})`);
  };
  // С8 (#3443): the end cap's window — the face on top, «Удалить End Cap» an action at once: the window closes, «Вернуть» puts it back
  await pastDoubleTap(p);
  const capsBefore = await svg().locator('[id^="cap:"]').count();
  const capAt = await centre(svg().locator('[id^="cap:"]').first());
  await canvasAt(p, capAt[0], capAt[1]);
  await doubleTap(p, capAt[0], capAt[1]);
  await tid("end-sheet").waitFor({ timeout: 5000 });
  h.expect(/^Gutter end · [LR]$/.test((await tid("sheet-title").innerText()).trim()), "#3830 п.3: «Gutter end · L/R» in the head");
  // the side column (820/1280) keeps its own pair: the end cap's window adds none
  const endWin = tid("end-sheet").locator("xpath=ancestor::*[.//*[@data-testid='sheet-title']][1]");
  h.expect((await endWin.count()) === 1 && (await endWin.locator('[data-testid="sheet-title"]').count()) === 1, "the end cap's window is found (the check below is not empty)");
  h.expect((await endWin.locator('[data-testid="attr-win-save"], [data-testid="attr-win-close"]').count()) === 0, "#3830 п.1: no «Закрыть | Сохранить» in the end cap's window");
  const top = async (id) => (await tid(id).boundingBox()).y;
  h.expect((await top("end-flip")) < (await top("end-cap-off")), "С8: the face's row stands above «Удалить End Cap»");
  h.expect((await tid("end-cap-on").count()) === 0, "С8: a cap on the end — no «Поставить End Cap»");
  await expectFlipSays();
  await h.shot("end-cap");
  // #3830 п.1: «Повернуть лицевую сторону» — at once: the window closes, the caps swap, the toast says the side; then «Удалить End Cap» from
  // the window opened again: «Вернуть» puts back the cap only, on its flipped side
  const sidesNow = () => svg().locator('[id^="house-"]').evaluateAll((gs) => gs.map((g) => `${g.id}=${g.getAttribute("d")}`).sort().join(",")); // the house's band goes over to the other side with the caps' L ↔ R (#5521)
  const sides0 = await sidesNow();
  await tid("end-flip").click();
  await waitFor(async () => (await tid("end-sheet").count()) === 0, "#3830 п.1: «Повернуть лицевую сторону» closes the window at once");
  await waitFor(async () => (await sidesNow()) !== sides0, "С8: «Повернуть лицевую сторону» — the caps swap on the canvas at once");
  await waitFor(async () => (await p.locator('[data-testid="toast-text"]', { hasText: /^(Лицевая сторона|Face side|Lado del frente): [LR]$/ }).count()) > 0, "#3830 п.4: the toast says the new face side");
  const sides1 = await sidesNow();
  await sheetGone(p);
  await pastDoubleTap(p);
  const capAt2 = await centre(svg().locator('[id^="cap:"]').first());
  await canvasAt(p, capAt2[0], capAt2[1]);
  await doubleTap(p, capAt2[0], capAt2[1]);
  await tid("end-sheet").waitFor({ timeout: 5000 });
  await tid("end-cap-off").click();
  await waitFor(async () => (await tid("end-sheet").count()) === 0, "С8: «Удалить End Cap» closes the window");
  await waitFor(async () => (await svg().locator('[id^="cap:"]').count()) === capsBefore - 1, "С8: one cap fewer");
  await waitFor(async () => (await runs()).some((r) => r.geom && r.geom.noCap && r.geom.noCap.some(Boolean)), "С8: stored — the end has no cap");
  // «Вернуть» arms after `motion.doubleTapMs` (CHECKS §9 №31): pressed once it is armed
  const armedAt = await p.evaluate(() => performance.now());
  await p.waitForFunction((t0) => performance.now() - t0 > 400, armedAt, { polling: 50 });
  await p.locator('[data-testid="toast-text"]', { hasText: /End Cap/ }).locator("xpath=ancestor::*[.//*[@data-testid='toast-undo']][1]").locator('[data-testid="toast-undo"][aria-busy="false"]').click();
  await waitFor(async () => (await svg().locator('[id^="cap:"]').count()) === capsBefore, "С8: «Вернуть» — the cap is back");
  await waitFor(async () => (await sidesNow()) === sides1, "С8: «Вернуть» — the cap is back on its flipped side, the flip stays");
  await waitFor(async () => !(await runs()).some((r) => r.geom && r.geom.noCap && r.geom.noCap.some(Boolean)), "С8: «Вернуть» — stored with the cap again");
};
