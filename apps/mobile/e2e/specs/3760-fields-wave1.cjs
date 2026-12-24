/**
 * #3760 wave 1 (founder decisions #3760 / #3761, DS §11 п.5, п.2): a form's caption over ONE text field goes inside the field (the
 * floating label), anything else keeps it above; the error frame is `status.bad.text` and is seen (≥ 3:1 to the field).
 * «Новый клиент» (in blocks, DS §11 п.17; #4728, founder 19.12 #4729: each field keeps its own frame, the label inside): «Имя»,
 * «Телефон», «Email» — each field's own label inside its frame, no second «Имя»; the error frame is the field's, red and seen;
 * «Источник» etc. untouched. «Новое событие»: «Название» inside its field, «Кто» (chips) still above; a try without a name shows the
 * error with a frame that reads; the raised label is not cut by the sheet's top. Optional fields carry no mark (DS §11 п.4, #5229);
 * the phones' wrong frame is on the first phone field, not around its row. The choice rule — test/labelInside.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const insideFrame = async (fieldId) => {
    const label = await vis(`${fieldId}-label`).boundingBox();
    const frame = await vis(fieldId).locator("> div").first().boundingBox();
    return label && frame && label.y >= frame.y - 1 && label.y + label.height <= frame.y + frame.height + 1;
  };
  // #4358: a block's row — the caption over the value, both inside the row (the block draws the card, the row no frame of its own)
  const captionOver = async (fieldId) => {
    const label = await vis(`${fieldId}-label`).boundingBox();
    const value = await vis(fieldId).locator("input, textarea").first().boundingBox();
    return label && value && label.y + label.height <= value.y + 1;
  };
  // the row's error frame (the box around the input) against the block's own fill (WCAG 1.4.11 ≥ 3:1)
  const rowFrameContrast = (fieldId) =>
    p.evaluate((id) => {
      const root = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent);
      const frame = root && root.querySelector("input, textarea").parentElement;
      const rgb = (s) => {
        const c = document.createElement("canvas").getContext("2d");
        c.fillStyle = "#000"; c.fillStyle = s; c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data];
      };
      let a = frame;
      while (a && ["transparent", "rgba(0, 0, 0, 0)"].includes(getComputedStyle(a).backgroundColor)) a = a.parentElement;
      const bodyBg = rgb(getComputedStyle(document.body).backgroundColor);
      const mix = (x, y) => [0, 1, 2].map((i) => x[i] * (x[3] / 255) + y[i] * (1 - x[3] / 255));
      const fill = mix(rgb(getComputedStyle(a || document.body).backgroundColor), bodyBg);
      const stroke = mix(rgb(getComputedStyle(frame).borderTopColor), fill);
      const lum = (c) => c.map((v) => v / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      const [m, n] = [lum(stroke), lum(fill)].sort((x, y) => y - x);
      return parseFloat(getComputedStyle(frame).borderTopWidth) >= 1 ? (m + 0.05) / (n + 0.05) : 0;
    }, fieldId);
  // the frame's stroke against the field's own fill (WCAG 1.4.11 ≥ 3:1)
  const frameContrast = (fieldId) =>
    p.evaluate((id) => {
      const root = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent);
      const path = root && root.querySelector(`[data-testid="${id}-frame"] path, svg path`);
      const box = root && root.firstElementChild;
      const rgb = (s) => {
        const c = document.createElement("canvas").getContext("2d");
        c.fillStyle = "#000"; c.fillStyle = s; c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data];
      };
      const bodyBg = rgb(getComputedStyle(document.body).backgroundColor);
      const mix = (a, b) => [0, 1, 2].map((i) => a[i] * (a[3] / 255) + b[i] * (1 - a[3] / 255));
      const fill = mix(rgb(getComputedStyle(box).backgroundColor), bodyBg);
      const stroke = mix(rgb(path.getAttribute("stroke")), fill);
      const lum = (c) => c.map((v) => v / 255).map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      const [a, b] = [lum(stroke), lum(fill)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    }, fieldId);

  // «Новый клиент»
  await h.go("/client/edit");
  await vis("client-save").waitFor({ timeout: 8000 });
  await vis("field-clientName-label").waitFor({ timeout: 5000 });
  h.expect((await vis("field-clientName-label").innerText()).trim() === "Имя", "«Имя» is the first-name field's own label");
  h.expect(await insideFrame("field-clientName"), "«Имя» — inside its own field's frame (a block's field, #4728)");
  h.expect((await vis("client-phones-row-0-value-label").innerText()).trim() === "Телефон", "«Телефон» — the phone row's caption");
  h.expect((await vis("client-emails-row-0-value-label").innerText()).trim() === "Email", "«Email» — the email row's caption");
  // the caption above is gone: no visible «Имя» outside the field
  const above = await p.locator("text=/^Имя$/").locator("visible=true").count();
  h.expect(above === 1, `one «Имя» on the screen — the field's own label (${above})`);
  // DS §11 п.4 (#5229): an optional field has no mark; a «one of» group has a hint, not two «*»
  h.expect((await p.getByText(/необязательно/i).locator("visible=true").count()) === 0, "no «необязательно» on the screen"); // i18n-old: ok
  h.expect((await vis("field-clientName-label").innerText()).trim() === "Имя", "no «*» on «Имя»: a name or a company");
  h.expect((await p.getByText("Город, штат, ZIP", { exact: true }).locator("visible=true").count()) >= 1, "the city's label says its format, no mark");
  await vis("field-clientName-hint").waitFor({ timeout: 3000 });
  await vis("field-reach-hint").waitFor({ timeout: 3000 });
  // a try with an empty form: the error frame reads (bad.text, not bad.fill)
  await vis("client-save").click();
  await vis("field-clientName-error").waitFor({ timeout: 3000 });
  const cr = await frameContrast("field-clientName");
  h.expect(cr >= 3, `the error frame is seen on the field (${cr.toFixed(2)}:1 ≥ 3)`);
  // «Нужен телефон или email»: the frame is on the first phone's own field, not around the row (picker + field + «＋»)
  await vis("field-reach-error").waitFor({ timeout: 3000 });
  const pcr = Math.max(await frameContrast("client-phones-row-0-value"), await rowFrameContrast("client-phones-row-0-value"));
  h.expect(pcr >= 3, `the phone field's own frame is red and seen (${pcr.toFixed(2)}:1 ≥ 3)`);
  const rowFrame = await vis("field-reach").evaluate((el) => getComputedStyle(el.firstElementChild).borderTopWidth);
  h.expect(rowFrame === "0px", `no red frame around the whole phone row (${rowFrame})`);

  // «Новое событие»
  await h.go("/plan");
  await vis("plan-create").getByRole("button").first().click();
  await vis("menu-items").waitFor({ timeout: 3000 });
  await vis("plan-create-event").click();
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().waitFor({ timeout: 5000 });
  await vis("ev-title-label").waitFor({ timeout: 3000 });
  h.expect(await insideFrame("ev-title"), "«Название» inside the event's name field");
  h.expect((await vis("ev-description-label").innerText()).trim() === "Описание", "the event's description has no mark");
  h.expect(/^Название\s*\*$/.test((await vis("ev-title-label").innerText()).trim()), "the event's name is required: «*» after its label");
  h.expect((await vis("ev-title").locator("input").first().getAttribute("aria-required")) === "true", "and the screen reader hears it");
  // #3772 п.3 (DS §9б.2): the window has the row «День · Начало», so «Длительность» is captioned above its stepper, not on its left
  const dur = await p.evaluate(() => {
    const a = [...document.querySelectorAll('[data-testid="ev-time"]')].find((e) => e.offsetParent);
    const cap = a && a.previousElementSibling;
    const minus = a && a.querySelector('[role="button"]');
    if (!a || !cap || !minus) return null;
    const c = cap.getBoundingClientRect(), b = a.getBoundingClientRect(), m = minus.getBoundingClientRect();
    return { text: cap.textContent.trim(), above: c.bottom <= b.top + 1, leftEdge: Math.abs(m.left - b.left) <= 1 };
  });
  h.expect(dur && dur.text === "Длительность" && dur.above, `«Длительность» is a caption above the stepper (${JSON.stringify(dur)})`);
  h.expect(dur && dur.leftEdge, `the stepper starts at the field's left edge, no word on its left (${JSON.stringify(dur)})`);
  // DS §11 п.17: the main button stands apart from the last field — 12 + 16 = 28
  const gapSave = await p.evaluate(() => {
    const d = [...document.querySelectorAll('[data-testid="ev-description"]')].find((e) => e.offsetParent);
    const s = [...document.querySelectorAll('[data-testid="ev-save"]')].find((e) => e.offsetParent);
    return d && s ? Math.round(s.getBoundingClientRect().top - d.getBoundingClientRect().bottom) : null;
  });
  h.expect(gapSave !== null && gapSave >= 27, `«Сохранить» stands apart from «Описание» (${gapSave} ≥ 28)`);
  // all day: no row in the window, so «Дней» stays on the left of its stepper, like «День» (DS §9б.2); then back to a time
  await h.sheet().getByText("Весь день", { exact: true }).locator("visible=true").first().click();
  await h.sheet().getByText("Дней", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });
  const days = await p.evaluate(() => {
    const a = [...document.querySelectorAll('[data-testid="ev-time"]')].find((e) => e.offsetParent);
    const word = a && [...a.querySelectorAll("div")].find((e) => e.textContent.trim() === "Дней" && !e.children.length);
    const minus = a && a.querySelector('[role="button"]');
    if (!word || !minus) return null;
    const w = word.getBoundingClientRect(), m = minus.getBoundingClientRect();
    return { left: w.right <= m.left, sameRow: Math.abs((w.top + w.bottom) / 2 - (m.top + m.bottom) / 2) < 8 };
  });
  h.expect(days && days.left && days.sameRow, `all day: «Дней» on the left of its stepper (${JSON.stringify(days)})`);
  await h.sheet().getByRole("switch", { name: "Весь день" }).locator("visible=true").first().click(); // #3940: off = with a time
  await vis("ev-start").waitFor({ timeout: 3000 });
  h.expect((await h.sheet().getByText("Кто", { exact: true }).locator("visible=true").count()) === 1, "«Кто» is said once (the people field)");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await vis("ev-title-error").waitFor({ timeout: 3000 });
  // the focus moved to the empty name: wait until its label has gone up onto the frame's top line
  await p.waitForFunction(() => {
    const l = [...document.querySelectorAll('[data-testid="ev-title-label"]')].find((e) => e.offsetParent);
    const f = l && l.parentElement.getBoundingClientRect();
    const r = l && l.getBoundingClientRect();
    return r && Math.abs(r.top + r.height / 2 - f.top) < 4;
  }, null, { timeout: 3000 });
  // the raised label is whole: its top is not above the sheet's scroll box (it was cut by it)
  const lb = await vis("ev-title-label").boundingBox();
  const fr = await vis("ev-title").locator("> div").first().boundingBox();
  h.expect(Math.abs(lb.y + lb.height / 2 - fr.y) < 4, "after the try the label sits on the frame's top line");
  const cut = await p.evaluate(() => {
    const l = [...document.querySelectorAll('[data-testid="ev-title-label"]')].find((e) => e.offsetParent);
    const r = l.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + 4, r.top + 1);
    return !!hit && (hit === l || l.contains(hit) || hit.contains(l));
  });
  h.expect(cut, "the raised label's top line is visible, not cut by the sheet");
  const ecr = await frameContrast("ev-title");
  h.expect(ecr >= 3, `the event's error frame is seen (${ecr.toFixed(2)}:1 ≥ 3)`);
  await h.shot("wave1");
};
