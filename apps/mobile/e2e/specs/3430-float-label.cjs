/**
 * #3430 (founder 02.12, #3478: «подпись поля уезжает вверх делаем»): the floating label, in the showcase («Поля»), every view.
 * Founder 02.12: «делаем 44», «смещение должно уходить за поле». At rest the label is inside the field and the example is
 * invisible; a focus moves the label onto the frame's top line (smaller) the example never shows (only the label); the field stays 44 / 40; typed text keeps the label up after the field is left; an emptied required field shows its error
 * under the field; a «$» field has its label up from the start; a form block's field shows no example in focus either (#4691 п.8). The animation's math — test/floatLabelRule.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/settings/design-system/fields");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const name = tid("showcase-float-name");
  await name.scrollIntoViewIfNeeded();
  const label = tid("showcase-float-name-label");
  const input = name.locator("input");
  const box = async () => label.boundingBox();
  const field = await name.boundingBox();
  const rest = await box();
  h.expect(rest && rest.y > field.y + 5, `at rest the label sits inside the field, not at its top (${rest && Math.round(rest.y - field.y)})`);
  const exColor = await input.evaluate((el) => getComputedStyle(el, "::placeholder").color);
  h.expect(/rgba\(0, 0, 0, 0\)|transparent/.test(exColor), `at rest the example is invisible (${exColor})`);
  await input.click();
  await p.waitForFunction((id) => {
    const l = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent);
    const f = l && l.parentElement.getBoundingClientRect();
    const r = l && l.getBoundingClientRect();
    return r && Math.abs(r.top + r.height / 2 - f.top) < 4;
  }, "showcase-float-name-label", { timeout: 3000 });
  const upBox = await box();
  const f2 = await name.locator("> div").first().boundingBox();
  h.expect(Math.abs(upBox.y + upBox.height / 2 - f2.y) < 4, `in focus the label sits on the frame's top line (${Math.round(upBox.y + upBox.height / 2 - f2.y)})`);
  // founder: «делаем 44» — the same height as a plain field of the same screen
  const plain = await tid("showcase-phone").locator("> div").first().boundingBox();
  h.expect(Math.abs(f2.height - plain.height) < 1, `the field keeps a plain field's height (${Math.round(f2.height)} vs ${Math.round(plain.height)})`);
  h.expect(upBox.height < rest.height, `in focus the label is smaller (${Math.round(upBox.height)} < ${Math.round(rest.height)})`);
  const exFocus = await input.evaluate((el) => getComputedStyle(el, "::placeholder").color);
  h.expect(/rgba\(0, 0, 0, 0\)|transparent/.test(exFocus), `in focus the example stays hidden — only the label (founder: «Email») (${exFocus})`);
  await input.fill("Linda");
  await tid("showcase-float-email").locator("input").click();
  const kept = await box();
  h.expect(Math.abs(kept.y - upBox.y) < 2, "with a value the label stays up after the field is left");
  await input.fill("");
  await tid("showcase-float-email").locator("input").click();
  await tid("showcase-float-name-error").waitFor({ timeout: 3000 });
  const price = tid("showcase-float-price");
  const pl = await tid("showcase-float-price-label").boundingBox();
  const pf = await price.boundingBox();
  h.expect(Math.abs(pl.y + pl.height / 2 - pf.y) < 4, "a «$» field has its label on the top line from the start");
  // #4691 п.8 (DS §11 п.5, #3478): in a form block the caption over the value names the field — no example in focus either
  // («Фамилия» showed over the raised caption in «Новый клиент»)
  const blockInput = tid("showcase-block-email").locator("input");
  await blockInput.scrollIntoViewIfNeeded();
  await blockInput.click();
  const blockEx = await blockInput.evaluate((el) => getComputedStyle(el, "::placeholder").color);
  h.expect(/rgba\(0, 0, 0, 0\)|transparent/.test(blockEx), `a block's field in focus shows no example — only its caption (${blockEx})`);
  await h.shot("float");
};
