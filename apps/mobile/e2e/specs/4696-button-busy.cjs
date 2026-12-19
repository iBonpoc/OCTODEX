/**
 * e2e 4696-button-busy — #4661 PR-3 («Дизайн-аудит GoRix» п.7, DS §7.4 «Загрузка», Б1), showcase «Кнопки», every view:
 * С1 ДАНО «Отправить (ответ через 1,5 с)» КОГДА нажать ТОГДА через 0,3 с индикатор вместо подписи, ширина та же, второе нажатие
 *    не принимается; после ответа — подпись снова и счётчик +1 (работа сделана один раз).
 * С3 ДАНО вопрос «Сохранить изменения?» ТОГДА «Сохранить», «Не сохранять», «Продолжить правку», «✕» нет; «Продолжить правку» и
 *    «Сохранить» закрывают вопрос.
 * By testID (rule 19): `showcase-btn-busy-ok`, `showcase-btn-busy-ok-busy`, `showcase-btn-counter`,
 * `showcase-btn-ask`, `unsaved-save`.
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const counter = async () => Number(/(\d+)/.exec(await vis("showcase-btn-counter").innerText())?.[1]);
  const shown = (id) => waited(p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id, { timeout: 5000 }));

  await h.go("/settings/design-system/buttons");
  await vis("showcase-btn-busy").waitFor({ timeout: 5000 });

  // С1: the spinner after 0.3 s, the width kept, no second press; the answer — the words back, the work done once
  const ok = vis("showcase-btn-busy-ok");
  await ok.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const before = await counter();
  const w0 = (await ok.boundingBox()).width;
  await ok.click();
  await shown("showcase-btn-busy-ok-busy");
  await h.shot("button-busy-spinner");
  const w1 = (await ok.boundingBox()).width;
  h.expect(Math.abs(w1 - w0) < 1, `С1: the width stays while it works (${w0} → ${w1})`);
  h.expect((await ok.getAttribute("aria-busy")) === "true" || (await ok.getAttribute("aria-disabled")) === "true", "С1: busy — not pressable");
  await ok.click({ force: true });
  await waited(p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="showcase-btn-busy-ok-busy"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 }));
  h.expect((await counter()) === before + 1, "С1: the work is done once (the second press while busy is not taken)");
  h.expect(/Отправить/.test(await ok.innerText()), "С1: the words are back");
  await h.shot("button-busy-done");

  // С3: the one question about unsaved work — «Сохранить» shows its loading, then the question goes
  await vis("showcase-btn-ask").click();
  await vis("unsaved-save").waitFor({ timeout: 5000 });
  await h.expectText(/Сохранить изменения\?/, "С3: the question's title");
  h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 1 && (await p.getByTestId("unsaved-keep").locator("visible=true").count()) === 1, "С3: «Не сохранять» and «Продолжить правку»");
  h.expect((await h.sheet().getByTestId("sheet-close").count()) === 0, "С3: no «✕» — «Продолжить правку» is the way back (one action, one place)");
  const saveH = (await vis("unsaved-save").boundingBox()).height;
  h.expect(saveH >= 44, `С3: «Сохранить» visible ≥ 44 (rule 3, #4669): ${saveH}`);
  await h.shot("unsaved-ask");
  await vis("unsaved-keep").click();
  await sheetGone(p);
  await vis("showcase-btn-ask").click();
  await vis("unsaved-save").waitFor({ timeout: 5000 });
  await vis("unsaved-save").click();
  await sheetGone(p);
};
