/**
 * e2e 3325 — a wrong number is said, never cut or misread (#3325), every view, by testID:
 * - the estimate's totals rows: a discount of 150 % does not become 100 % — the sum stays, the words are under the row; leaving the
 *   field shows the saved percent and the words say it («Осталось 10 %», #5051); the same for the deposit; «0,500» in «$» is not $500;
 * - typed key by key: 1 and 15 on the way to «150» do not stay as the value (discount, deposit, tax);
 * - 100 % is still right;
 * - a supplier's purchase tax: 150 % and «1e5» are said under the field and «Сохранить» does not save; «8,25» is 8.25 %; the cross
 *   takes the error away and empty is «not set».
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const totals = require("../estimateTotals.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => tid(id).locator("input").first();
  const gone = (id) => p.getByTestId(id).waitFor({ state: "detached", timeout: 3000 });
  const shows = (id, v) => p.waitForFunction(([f, x]) => [...document.querySelectorAll(`[data-testid="${f}"] input`)].some((e) => e.offsetParent !== null && e.value === x), [id, v], { timeout: 3000 });

  const typeOver = async (id, text) => {
    await input(id).click();
    await input(id).press("ControlOrMeta+a");
    await input(id).pressSequentially(text, { delay: 30 });
  };

  await totals.companyCharges(h, 102500);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Roof work", 200);
  await totals.mode(h, "est-tax-row", "off"); // #5154: the company charges — the estimate starts with its tax; this spec starts without it

  for (const [row, field, bad, sum10, sum100, sum50] of [
    ["est-discount-row", "est-discount", "est-discount-bad", "−$20.00", "−$200.00", "−$50.00"],
    ["est-deposit-row", "est-deposit", "est-deposit-bad", "$20.00", "$200.00", "$50.00"],
  ]) {
    await totals.mode(h, row, "pct");
    await totals.fill(h, `${field}-pct`, "10");
    h.expect((await totals.sumIs(h, row, sum10)) === sum10, `${row}: 10 % is ${sum10}`);
    // key by key, as a person types: 1 and 15 are right on the way, «150» is not — none of them may stay
    await typeOver(`${field}-pct`, "150");
    await tid(bad).getByText("Осталось 10 %. Не больше 100 %").waitFor({ timeout: 3000 });
    h.expect((await totals.sumIs(h, row, sum10)) === sum10, `${row}: 150 % is not cut to 100 % — the sum stays ${sum10} (not 15 %)`);
    await h.shot(bad);
    await input(`${field}-pct`).blur();
    await shows(`${field}-pct`, "10");
    await tid(bad).getByText("Осталось 10 %").waitFor({ timeout: 3000 }); // #5051: left — the words stay and say what is kept
    h.expect((await totals.sumOf(h, row)) === sum10, `${row}: left — still 10 %`);
    // digits put before the number, not after it: 15 on the way does not stay either
    await totals.fill(h, `${field}-pct`, "5");
    await input(`${field}-pct`).click();
    await input(`${field}-pct`).press("Home");
    await input(`${field}-pct`).pressSequentially("12", { delay: 30 }); // «5» → «15» → «125»
    await tid(bad).waitFor({ timeout: 3000 });
    await input(`${field}-pct`).blur();
    await shows(`${field}-pct`, "5");
    await totals.fill(h, `${field}-pct`, "100");
    h.expect((await totals.sumIs(h, row, sum100)) === sum100, `${row}: 100 % is right`);
    await totals.mode(h, row, "fixed");
    await totals.fill(h, `${field}-fixed`, "50");
    await typeOver(`${field}-fixed`, "0,500");
    await tid(bad).getByText("Введите сумму, например 1,234.50").waitFor({ timeout: 3000 });
    h.expect((await totals.sumIs(h, row, sum50)) === sum50, `${row}: «0,500» is not $500`);
    // off while the text is wrong: the words go with the field
    await totals.mode(h, row, "off");
    await gone(bad);
  }

  // the tax rate: the same — 8 %, then «150» key by key is still 8 %
  await totals.setTax(h, "8");
  h.expect((await totals.sumIs(h, "est-tax-row", "$16.00")) === "$16.00", "the tax: 8 % is $16.00");
  await typeOver("est-tax-rate", "150");
  await tid("est-tax-bad").waitFor({ timeout: 3000 });
  h.expect((await totals.sumIs(h, "est-tax-row", "$16.00")) === "$16.00", "the tax: 150 % leaves 8 %, not 15 %");
  await input("est-tax-rate").blur();
  await shows("est-tax-rate", "8");

  // the supplier's purchase tax
  await h.go("/suppliers/new");
  await tid("sup-name").waitFor({ timeout: 8000 });
  await input("sup-name").fill("Percent Supply (test)");
  const saved = async () => ((await h.db()).suppliers ?? []).filter((x) => x.name === "Percent Supply (test)");
  for (const s of ["150", "1e5"]) {
    await input("sup-tax").fill(s);
    await input("sup-tax").blur();
    await tid("field-tax-error").waitFor({ timeout: 3000 });
    await tid("supplier-save").click();
    // the refused save puts the focus into the wrong field — the press has been handled
    await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid="field-tax"]'), null, { timeout: 3000 });
    h.expect(/\/suppliers\/new/.test(p.url()) && (await saved()).length === 0, `«${s}»: the screen stays, nothing is saved`);
  }
  await h.shot("supplier-tax-bad");
  await tid("sup-tax-clear").click();
  await gone("field-tax-error");
  await input("sup-tax").fill("8,25");
  await tid("supplier-save").click();
  await p.waitForURL((u) => !/\/suppliers\/new/.test(u.pathname), { timeout: 5000 });
  // the store is written a moment later: wait for it; one row — the refused presses before it saved nothing
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.suppliers ?? []).some((x) => x.name === "Percent Supply (test)"), null, { timeout: 5000 });
  const rows = await saved();
  h.expect(rows.length === 1 && rows[0].taxBps === 825, `«8,25» is saved as 8.25 %, once: ${JSON.stringify(rows)}`);
};
