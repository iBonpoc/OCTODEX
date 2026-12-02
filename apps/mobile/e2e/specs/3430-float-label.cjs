/**
 * e2e 3430 — the label inside a field moves up (DS §11 п.5; founder 02.12.2026, #3478), every view, by testID:
 * - the showcase «Поля ввода» → «Подпись внутри поля»: an empty field's label rests in the middle of the frame, in the value's size;
 *   the focus moves it up and makes it small, the frame turns `focusRing` (2 px), the example shows pale; a typed value keeps the
 *   label up after the blur, and the example is gone again; a field with a value starts with its label up;
 * - the frame is 52 on a phone, 48 wide; the screen reader's name of the field is the label;
 * - a real form: «Новый лид» — the phone's caption is inside its frame (no caption over it), the example «(555) 555-0100» unseen until
 *   the focus.
 * The browser runs with reduced motion: the label moves at once (DS §14.5).
 */
exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width >= 820;
  const vis = (loc) => loc.locator("visible=true").first();
  const box = async (loc) => (await loc.boundingBox());
  const look = (loc) =>
    loc.evaluate((e) => {
      const s = getComputedStyle(e);
      return { size: parseFloat(s.fontSize), color: s.color };
    });
  const frameOf = (input) => input.locator("xpath=..").locator("xpath=..");
  const phColor = (input) => input.evaluate((e) => getComputedStyle(e, "::placeholder").color);
  const transparent = (c) => c === "transparent" || /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c);

  await h.go("/settings/design-system/fields");
  const empty = vis(p.getByTestId("showcase-float-example"));
  await empty.waitFor({ timeout: 8000 });
  await empty.scrollIntoViewIfNeeded();
  const input = empty.locator("input").first();
  const label = vis(p.getByTestId("showcase-float-example-label"));
  const frame = frameOf(input);

  // the frame: 52 / 48
  const fb = await box(frame);
  const want = wide ? 48 : 52;
  h.expect(Math.abs(fb.height - want) <= 1, `the frame with a label is ${want} high (${fb.height})`);
  // the screen reader names the field by its label
  h.expect((await input.getAttribute("aria-label")) === "Телефон (пример в фокусе)", "the field's name is its label");

  // empty, no focus: the label in the middle, in the value's size, the example unseen
  let lb = await box(label);
  const mid = (b) => b.y + b.height / 2;
  h.expect(Math.abs(mid(lb) - mid(fb)) <= 3, `the resting label stands in the middle (${mid(lb)} / ${mid(fb)})`);
  h.expect((await look(label)).size === 16, "the resting label is the value's size 16");
  h.expect(transparent(await phColor(input)), "no example without the focus");

  // focus: the label up and small, the frame lit, the example pale
  await input.focus();
  await p.waitForFunction((e) => parseFloat(getComputedStyle(e).fontSize) === 12, await label.elementHandle(), { timeout: 3000 });
  lb = await box(label);
  h.expect(lb.y < fb.y + fb.height / 2 - 4, "in the focus the label is up");
  const fl = await frame.evaluate((e) => ({ w: getComputedStyle(e).borderTopWidth, c: getComputedStyle(e).borderTopColor }));
  h.expect(fl.w === "2px", `the focus frame is 2 px (${fl.w})`);
  h.expect(!transparent(await phColor(input)), "the example shows in the focus");
  const fb2 = await box(frame);
  h.expect(Math.abs(fb2.height - fb.height) <= 0.5, "the field does not grow in the focus");
  await h.shot("focus");

  // a value, then the blur: the label stays up, the example gone
  await input.fill("5551234567");
  await input.blur();
  await p.waitForFunction((e) => getComputedStyle(e).borderTopWidth === "1px", await frame.elementHandle(), { timeout: 3000 });
  h.expect((await look(label)).size === 12, "with a value the label stays up");
  const fl2 = await frame.evaluate((e) => getComputedStyle(e).borderTopWidth);
  h.expect(fl2 === "1px", "the frame is quiet again after the blur");

  // a field that starts with a value: the label up at once
  const valued = vis(p.getByTestId("showcase-float-value-label"));
  h.expect((await look(valued)).size === 12, "a field with a value starts with its label up");

  // a real form: the new lead's phone — its caption is inside the frame, the example unseen
  await h.go("/lead/new");
  const ph = vis(p.getByTestId("field-phone"));
  await ph.waitFor({ timeout: 8000 });
  const pin = ph.locator("input").first();
  const pl = vis(p.getByTestId("field-phone-label"));
  const pf = await box(frameOf(pin));
  const plb = await box(pl);
  h.expect(plb.y >= pf.y && plb.y + plb.height <= pf.y + pf.height, "the lead's phone caption is inside its frame");
  h.expect(transparent(await phColor(pin)), "the example «(555) 555-0100» is unseen until the focus");
  await h.shot("lead");
};
