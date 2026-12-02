/**
 * e2e 3480 — the checklist with progress (DS §9 А4; sample S41 Task Progress Card, founder 02.12 #3480 «Сделано 3 из 7. Полоса
 * прогресса.») in the showcase (Настройки → Дизайн-система → «Выбор»): ДАНО a list of 7 with 3 done; КОГДА an item is ticked — ТОГДА
 * «Сделано 4 из 7», the item `aria-checked`, its words struck through; КОГДА all are ticked — ТОГДА «Всё сделано». The header's states:
 * «4 пункта» (not begun, #2363 F38), «Сделано 3 из 7», «Всё сделано»; no percent. By testID (rule 19).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const words = async (id) => (await vis(id).innerText()).replace(/\s+/g, " ");
  await h.go("/settings/design-system/choice");
  await vis("showcase-checklist").waitFor({ timeout: 8000 });
  await vis("showcase-chk").scrollIntoViewIfNeeded();
  h.expect(/Сделано 3 из 7/.test(await words("showcase-chk-progress")), `three of seven: ${await words("showcase-chk-progress")}`);
  h.expect(!/%/.test(await words("showcase-chk-progress")), "no percent");
  h.expect((await vis("showcase-chk-progress-bar").count()) === 1, "the bar is drawn");

  // tick the 4th: «Сделано 4 из 7», checked, struck through
  const item = vis("showcase-chk-i4");
  h.expect((await item.getAttribute("aria-checked")) === "false", "the 4th is open");
  await item.click();
  await p.waitForFunction(() => /Сделано 4 из 7/.test(document.querySelector('[data-testid="showcase-chk-progress"]')?.textContent || ""), null, { timeout: 4000 });
  h.expect((await item.getAttribute("aria-checked")) === "true", "the 4th is checked");
  const struck = await item.evaluate((el) => [...el.querySelectorAll("*")].some((x) => /line-through/.test(getComputedStyle(x).textDecorationLine)));
  h.expect(struck, "the done item's words are struck through (#3562)");

  // all: «Всё сделано»
  for (const k of ["i5", "i6", "i7"]) await vis(`showcase-chk-${k}`).click();
  await p.waitForFunction(() => /Всё сделано/.test(document.querySelector('[data-testid="showcase-chk-progress"]')?.textContent || ""), null, { timeout: 4000 });

  // the three states of the header
  h.expect(/4 пункта/.test(await words("showcase-chk-idle")), "not begun: «4 пункта»");
  h.expect(/Сделано 3 из 7/.test(await words("showcase-chk-some")), "in progress: «Сделано 3 из 7»");
  h.expect(/Всё сделано/.test(await words("showcase-chk-all")), "all done: «Всё сделано»");
  await h.shot("checklist-progress");
};
