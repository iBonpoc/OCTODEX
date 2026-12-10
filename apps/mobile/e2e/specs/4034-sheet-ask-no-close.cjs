/**
 * e2e 4034 — the «Сохранить изменения?» question inside a sheet (DS Б1; founder 09.12, #4034: «тоже окно с крестиком. Но я не могу
 * его закрыть… зачем там крестик?»; «нажимаю „Не сохранять“, у меня выскакивает снизу снова окно на долю секунды»). Every view.
 * - the sheet with a title has «✕»; on the question it is gone (the question has its own three answers), «‹» and «?» too;
 * - Esc on the question = «Продолжить правку»: the form is back, the sheet stays, «✕» is back;
 * - «Не сохранять»: the question stays on the sheet while it leaves — the form never shows again before the sheet is gone.
 * Finds things by testID and role; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const asked = () => p.getByText("Сохранить изменения?", { exact: true }).locator("visible=true").count();
  await h.go("/settings/design-system/windows");
  await vis("showcase-sheet-closeSave").getByRole("button").first().click();
  await vis("sheet-panel").waitFor({ timeout: 5000 });
  h.expect((await count("sheet-close")) === 1, "the sheet with a title has «✕»");
  await vis("showcase-close-save-edit").click();
  // the question: «✕» goes (the founder could not close it with «✕» — it asked again)
  await vis("sheet-close").click();
  await p.getByText("Сохранить изменения?", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect((await count("sheet-close")) === 0, "no «✕» on the question");
  h.expect((await count("sheet-back")) === 0 && (await count("sheet-help")) === 0, "no «‹» or «?» on the question");
  for (const w of ["Сохранить", "Не сохранять", "Продолжить правку"]) h.expect((await p.getByRole("button", { name: w, exact: true }).locator("visible=true").count()) === 1, `the question answers: ${w}`);
  await h.shot("ask");
  // Esc on the question = «Продолжить правку» (DS Б1)
  await pressEscUntilClosed(p, p.getByText("Сохранить изменения?", { exact: true }).locator("visible=true").first());
  await vis("showcase-close-save-edit").waitFor({ timeout: 3000 });
  h.expect((await asked()) === 0 && (await count("sheet-panel")) === 1, "Esc keeps editing: the form, the sheet stays");
  h.expect((await count("sheet-close")) === 1, "«✕» is back with the form");
  // «Не сохранять»: watch every frame until the sheet is gone — the form must not come back for a moment (the flash)
  await vis("sheet-close").click();
  await p.getByText("Сохранить изменения?", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });
  await p.evaluate(() => {
    const w = window;
    w.__flash = 0;
    const tick = () => {
      if (!document.querySelector('[data-testid="sheet-panel"]')) return;
      if (document.querySelector('[data-testid="showcase-close-save-edit"]')) w.__flash++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await p.getByRole("button", { name: "Не сохранять", exact: true }).locator("visible=true").click();
  const gone = await p.waitForFunction(() => !document.querySelector('[data-testid="sheet-panel"]'), null, { timeout: 5000 }).then(() => true, () => false);
  h.expect(gone, "«Не сохранять» closes the sheet");
  const flash = await p.evaluate(() => window.__flash);
  h.expect(flash === 0, `the form does not show again while the sheet leaves (frames: ${flash})`);
};
