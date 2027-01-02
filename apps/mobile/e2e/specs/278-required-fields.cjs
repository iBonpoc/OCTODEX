/**
 * Required fields (DS §11 п.3–4, РС-2), every view: the main button is never off; pressing it on a wrong form puts the
 * error under every wrong required field, the first one is in view (the page is scrolled down first, so the scroll is
 * real), nothing is saved and the screen stays; a filled wrong value keeps its error until it is right.
 * Lead: name, phone or email (#5331; source has a default); client (#3348): name, phone or email — no address; expense: amount; supplier: name, email.
 * The editor's bar (#3348): the hint over the button, the button across the bar, 44 high; the last field clear of the bar.
 * The scroll for real (#1799): a short window, the page at its very bottom — after the main button the first wrong field's top
 * is in the window, in its upper half (the screen's own form calls its hook above <Screen>; the scroll comes to it from the field).
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const vp = () => p.viewportSize();
  const inView = async (loc) => {
    const b = await loc.boundingBox();
    return !!b && b.y >= -1 && b.y + b.height <= vp().height + 1;
  };
  const input = (id) => vis(id).locator("input, textarea").first();
  // #3163: «Сохранить» on a wrong form puts the focus into the first wrong field LATER (requiredForm: a timer, then the scroll,
  // then the focus — DS §11 п.3–4). Typing into another field before it lands loses the text to that field (a `fill` is a focus
  // and then an insert into whatever has the focus). Wait for the focus where the form puts it, then type.
  const focusIn = (id) =>
    p.waitForFunction((t) => {
      const a = document.activeElement;
      return !!a && [...document.querySelectorAll(`[data-testid="${t}"]`)].some((f) => f.offsetParent !== null && f.contains(a));
    }, id, { timeout: 3000 });

  // ---- lead: phone and name wrong, the button is at the bottom, the phone is above it
  await h.go("/lead/new");
  await vis("field-phone").waitFor({ timeout: 5000 });
  // #5229, #5331: «*» only on the name; #5091: the email is under «Ещё», no «one of two» line — the reason is said at a press
  h.expect((await p.getByTestId("field-phone-hint").count()) === 0 && (await p.getByTestId("field-email").count()) === 0, "lead: no words of the group, the email is folded");
  for (const [id, req] of [["field-phone", false], ["field-name", true]]) {
    h.expect((await vis(id).innerText()).includes("*") === req, `lead: «*» on ${id} — ${req}`);
    h.expect(((await input(id).getAttribute("aria-required")) === "true") === req, `lead: aria-required on ${id} — ${req}`);
  }
  const leadsBefore = ((await h.db()).leads ?? []).length;
  const save = vis("lead-save");
  h.expect(!(await save.isDisabled()), "lead: the main button is on with an empty form");
  await save.scrollIntoViewIfNeeded();
  await save.click();
  await vis("field-phone-error").waitFor({ timeout: 3000 });
  await vis("field-name-error").waitFor({ timeout: 3000 });
  h.expect(/телефон или email/i.test(await vis("field-phone-error").innerText()), "lead: the error says what to enter");
  // #5091: «Сохранить» without a phone opens «Ещё» — an email will do
  await vis("field-email").waitFor({ timeout: 3000 });
  // the first wrong field (the name, #5331: it stands first) takes the focus — only then is another typed into (#3163)
  await focusIn("field-name");
  h.expect((await p.getByTestId("field-source-error").count()) === 0, "lead: the source has a default — no error");
  await p.waitForFunction(() => {
    const el = document.querySelector('[data-testid="field-name"]');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  }, null, { timeout: 4000 });
  h.expect(await inView(vis("field-name")), "lead: the first wrong field is in view");
  h.expect(/\/lead\/new/.test(p.url()), "lead: the screen stays");
  h.expect((((await h.db()).leads ?? []).length) === leadsBefore, "lead: nothing saved");
  // an incomplete phone keeps an error with its own words
  await input("field-phone").fill("55555");
  await save.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="field-phone-error"]')].some((e) => /10 цифр/.test(e.textContent)), null, { timeout: 3000 });
  await focusIn("field-name");
  await input("field-phone").fill("5555550100");
  await p.getByTestId("field-phone-error").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await vis("field-name-error").count()) === 1, "lead: the other error stays while the name is empty");
  // #3348 (founder 02.12: «давай на всю длину и подсказку над ней»): the hint stands OVER the button, the button takes the bar's width
  {
    // #5495: the three in ONE drawing of the page — asked one by one, the bar that is still moving was measured at three moments
    // («the hint is over the button (860 / 856)»)
    const [bar, btn, hint] = await p.evaluate(() => ["lead-save-bar", "lead-save", "lead-save-reason"].map((t) => {
      const r = [...document.querySelectorAll(`[data-testid="${t}"]`)].find((e) => e.getClientRects().length).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    h.expect(hint.y + hint.height <= btn.y + 1, `lead: the hint is over the button (${Math.round(hint.y + hint.height)} / ${Math.round(btn.y)})`);
    h.expect(btn.width >= bar.width - 2 * 16 - 1, `lead: the button is across the bar (${Math.round(btn.width)} of ${Math.round(bar.width)})`);
    h.expect(Math.round(btn.height) >= 44, `lead: the bar's button is 44 high (${Math.round(btn.height)})`);
  }

  // ---- #3348: «Новый клиент» — the button is on with an empty form; a press puts the error under the name and the way to reach
  // (#5331: no address is required), nothing is saved; the last field («Источник») scrolls clear of the bar
  await h.go("/client/edit");
  await vis("client-save").waitFor({ timeout: 5000 });
  const cliBefore = ((await h.db()).customers ?? []).length;
  const saveCli = vis("client-save");
  h.expect(!(await saveCli.isDisabled()) && (await saveCli.getAttribute("aria-disabled")) !== "true", "client: the main button is on with an empty form");
  if (h.layout.width < 820) {
    await p.evaluate(() => { let e = document.querySelector('[data-testid="client-source"]'); while (e && !(e.scrollHeight > e.clientHeight + 4)) e = e.parentElement; if (e) e.scrollTop = e.scrollHeight; });
    await p.waitForFunction(() => new Promise((r) => { let n = 0; const f = () => (++n > 12 ? r(true) : requestAnimationFrame(f)); f(); }), null, { timeout: 5000 });
    const [src, bar] = [await vis("client-source").boundingBox(), await vis("client-save-bar").boundingBox()];
    h.expect(src.y + src.height <= bar.y + 1, `client: «Источник» stands clear of the bar (${Math.round(src.y + src.height)} / ${Math.round(bar.y)})`);
  }
  await saveCli.click();
  await vis("field-clientName-error").waitFor({ timeout: 3000 });
  await vis("field-reach-error").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("field-address-error").count()) === 0, "client: the address is not required");
  await focusIn("field-clientName");
  // the scroll to the group is animated and may still run when the focus lands (#4358: the client's form in blocks — the group's
  // block is taller than its old fields): wait for what is checked, as for the lead above
  await p.waitForFunction(() => {
    const el = [...document.querySelectorAll('[data-testid="field-clientName"]')].find((e) => e.offsetParent);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  }, null, { timeout: 4000 });
  h.expect(await inView(vis("field-clientName")), "client: the first wrong field is in view");
  h.expect(/\/client\/edit/.test(p.url()), "client: the screen stays");
  h.expect((((await h.db()).customers ?? []).length) === cliBefore, "client: nothing saved");
  await input("field-clientName").fill("Rita Required");
  await p.getByTestId("field-clientName-error").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await vis("field-reach-error").count()) === 1, "client: the reach error stays while both are empty");
  await h.shot("client-required");
  // #5229: the words of a «one of» group are gone once any of its fields is filled
  h.expect((await p.getByTestId("field-clientName-hint").count()) === 0, "client: a name is typed — no «one of» words");
  // #5331: a wrong email says so under the emails; a right one — nothing is left
  await vis("client-emails").locator("input").first().fill("rita@");
  await saveCli.click();
  await vis("field-email-error").waitFor({ timeout: 3000 });
  h.expect((((await h.db()).customers ?? []).length) === cliBefore, "client: a wrong email — nothing saved");
  await vis("client-emails").locator("input").first().fill("rita@example.com");
  await p.getByTestId("field-email-error").waitFor({ state: "detached", timeout: 3000 });
  await p.getByTestId("field-reach-error").waitFor({ state: "detached", timeout: 3000 });
  // an existing client, «Счета на другой адрес» on with no street: the error under that street, nothing saved
  await h.go("/client/edit?id=c2");
  await vis("client-save").waitFor({ timeout: 5000 });
  await p.getByRole("switch", { name: /^Счета на другой адрес/ }).locator("visible=true").first().click();
  await vis("field-billing").waitFor({ timeout: 3000 });
  await vis("client-save").click();
  await vis("field-billing-error").waitFor({ timeout: 3000 });
  h.expect(/Заполните адрес для счетов/.test(await vis("field-billing-error").innerText()), "client: the billing error says what to enter");
  h.expect(!(await h.db()).customers.find((c) => c.id === "c2").billing, "client: no billing address saved");

  // ---- expense
  await h.go("/expense/new");
  await vis("field-amount").waitFor({ timeout: 5000 });
  const expBefore = ((await h.db()).expenses ?? []).length;
  const saveExp = vis("expense-save");
  h.expect(!(await saveExp.isDisabled()), "expense: the main button is on");
  await saveExp.click();
  await vis("field-amount-error").waitFor({ timeout: 3000 });
  h.expect(/\/expense\/new/.test(p.url()), "expense: the screen stays");
  h.expect((((await h.db()).expenses ?? []).length) === expBefore, "expense: nothing saved");
  await input("field-amount").fill("12.50");
  await saveExp.click();
  await p.waitForURL((u) => !/\/expense\/new/.test(u.pathname), { timeout: 5000 });
  await p.waitForFunction((n) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.expenses ?? []).length === n + 1, expBefore, { timeout: 5000 });

  // ---- supplier: empty name and a wrong email
  await h.go("/suppliers/new");
  await vis("field-name").waitFor({ timeout: 5000 });
  const supBefore = ((await h.db()).suppliers ?? []).length;
  const saveSup = vis("supplier-save");
  h.expect(!(await saveSup.isDisabled()), "supplier: the main button is on");
  await input("field-email").fill("not-an-email");
  // leaving a filled wrong field shows its error at once (and moves the button down): wait for it, then press
  await input("field-email").blur();
  await vis("field-email-error").waitFor({ timeout: 3000 });
  await saveSup.click();
  await vis("field-name-error").waitFor({ timeout: 3000 });
  await vis("field-email-error").waitFor({ timeout: 3000 });
  // the focus goes to the first wrong field (the name) after a timer: typed into the email before it lands, the text went to
  // the name (#3163, main 6c443cfd @390 dark) — wait for it first
  await focusIn("field-name");
  h.expect(/\/suppliers\/new/.test(p.url()), "supplier: the screen stays");
  h.expect((((await h.db()).suppliers ?? []).length) === supBefore, "supplier: nothing saved");
  // a symbol more, still wrong: the email error stays; right: it goes
  await input("field-email").fill("not-an-email@");
  h.expect((await vis("field-email-error").count()) === 1, "supplier: still wrong — the error stays");
  await input("field-email").fill("buyer@zed.test");
  await p.getByTestId("field-email-error").waitFor({ state: "detached", timeout: 3000 });
  await input("field-name").fill("Zed Required (test)");
  // #3325: a tax above 100 % is not cut to 100 — the error under the field, nothing saved; a right one: it goes
  await input("field-tax").fill("150");
  await input("field-tax").blur();
  await vis("field-tax-error").waitFor({ timeout: 3000 });
  await saveSup.click();
  await focusIn("field-tax");
  h.expect((((await h.db()).suppliers ?? []).length) === supBefore, "supplier: 150 % is not saved as 100 %");
  await input("field-tax").fill("8,25");
  await p.getByTestId("field-tax-error").waitFor({ state: "detached", timeout: 3000 });
  await saveSup.click();
  await p.waitForURL((u) => !/\/suppliers\/new/.test(u.pathname), { timeout: 5000 });

  // ---- the showcase sample (Настройки → Дизайн-система → «Селекторы»)
  await h.go("/settings/design-system/selectors");
  await vis("showcase-required").waitFor({ timeout: 5000 });
  await vis("showcase-required-save").click();
  await vis("showcase-required-name-error").waitFor({ timeout: 3000 });
  await vis("field-kind-error").waitFor({ timeout: 3000 });
  await vis("showcase-required-name").locator("input").first().fill("Sample");
  await p.getByTestId("showcase-required-name-error").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await vis("field-kind-error").count()) === 1, "showcase: the other error stays");

  // ---- #1799: the scroll for real — a short window, the page at its bottom, the first wrong field comes up
  const scrolledUp = async (path, button, field, what) => {
    await h.go(path);
    await vis(field).waitFor({ timeout: 5000 });
    await p.setViewportSize({ width: h.layout.width, height: 480 });
    await p.evaluate(() => document.querySelectorAll("*").forEach((e) => { if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight; }));
    const before = await vis(field).evaluate((e) => e.getBoundingClientRect().top);
    await vis(button).click();
    const ok = await p.waitForFunction((tid) => {
      const e = [...document.querySelectorAll(`[data-testid="${tid}"]`)].find((x) => x.offsetParent !== null);
      const r = e && e.getBoundingClientRect();
      return !!r && r.top >= 0 && r.top < window.innerHeight / 2;
    }, field, { timeout: 4000 }).then(() => true, () => false);
    const after = await vis(field).evaluate((e) => e.getBoundingClientRect().top);
    h.expect(ok, `${what}: the screen scrolled up to the first wrong field (top ${Math.round(before)} → ${Math.round(after)}, window 480)`);
    await p.setViewportSize({ width: h.layout.width, height: h.layout.width === 390 ? 844 : 900 });
  };
  await scrolledUp("/lead/new", "lead-save", "field-name", "lead");
};
