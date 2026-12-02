/**
 * #3430 (founder 02.12, #3478: «подпись поля уезжает вверх делаем»): the floating label, in the showcase («Поля»), every view.
 * At rest the label is inside the field and the example is invisible; a focus raises the label (it goes up and gets smaller)
 * and shows the example; typed text keeps the label up after the field is left; an emptied required field shows its error
 * under the field; a «$» field has its label up from the start. The animation's math — test/floatLabelRule.test.ts.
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
  h.expect(rest && rest.y > field.y + 10, `at rest the label sits inside the field, not at its top (${rest && Math.round(rest.y - field.y)})`);
  const exColor = await input.evaluate((el) => getComputedStyle(el, "::placeholder").color);
  h.expect(/rgba\(0, 0, 0, 0\)|transparent/.test(exColor), `at rest the example is invisible (${exColor})`);
  await input.click();
  await p.waitForFunction((id) => {
    const l = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent);
    const f = l && l.parentElement.getBoundingClientRect();
    return l && l.getBoundingClientRect().top - f.top < 10;
  }, "showcase-float-name-label", { timeout: 3000 });
  const upBox = await box();
  h.expect(upBox.height < rest.height, `in focus the label is smaller (${Math.round(upBox.height)} < ${Math.round(rest.height)})`);
  const exFocus = await input.evaluate((el) => getComputedStyle(el, "::placeholder").color);
  h.expect(!/rgba\(0, 0, 0, 0\)|transparent/.test(exFocus), `in focus the example shows (${exFocus})`);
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
  h.expect(pl.y - pf.y < 10, "a «$» field has its label up from the start");
  await h.shot("float");
};
