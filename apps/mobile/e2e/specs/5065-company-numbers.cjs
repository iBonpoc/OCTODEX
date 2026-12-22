/**
 * e2e 5065 (the settings) — the numbers of «Новые сметы» in «Сметы и оплата» (#5065), every view, by testID, key by key:
 * - the deposit 10 %, typed over with «150» (1, 15, 150): it stays 10 % — it was saved as 15 % and went into every new estimate;
 *   «Сохранить» stops with the cursor in the field and the words under the row, a double press too;
 * - «Действует, дней»: «200» is not cut to 180, «45x» is not 45, an empty one is not quietly the old number;
 * - the markup: «1,000» is 1 % and reads «1» once left; the same in a material's own markup; a word stops «Сохранить»;
 * - «Применить 15 %» goes while the markup is wrong; an erased markup is not «Сохранено» with the old one kept — it leads to the field;
 * - «назад» with a wrong number asks, «Сохранить» of the question leads to the field; the wizard's «Назад» too;
 * - right numbers are saved, a new estimate takes the deposit;
 * - the first run «Создать компанию»: a wrong markup — the press leads to the field.
 */
const { escOnPage } = require("../sheet.cjs");
const { numberFields, PAUSES } = require("../numberFields.cjs");
exports.run = async (h) => {
  const p = h.page;
  const { tid, field, typeOver, press, twice, after, focusIn, db, dbHas, seedDb } = numberFields(h);
  const open = async () => {
    await h.go("/company/documents");
    await tid("co-group-estimate").waitFor({ timeout: 8000 });
  };
  const kept = async (what) => {
    const c = (await db()).company;
    h.expect(c.estimate.depositBps === 1000 && c.estimate.validDays === 15 && c.materialMarkupBps === 1500, `${what}: nothing is saved (${c.estimate.depositBps}, ${c.estimate.validDays}, ${c.materialMarkupBps})`);
    h.expect(/\/company\/documents/.test(p.url()), `${what}: the screen stays`);
  };
  await h.go("/today");
  await seedDb((d) => {
    d.company.estimate = { ...d.company.estimate, depositBps: 1000, validDays: 15 };
    d.company.materialMarkupBps = 1500;
    d.catalog = [...d.catalog, { id: "mat-5065", kind: "material", name: "Material 5065 (test)", unit: "ea", costCents: 1000, markupBps: 0, priceCents: 1000 }];
  });

  await open();
  await typeOver("co-deposit", "150");
  await press("co-save");
  await focusIn("co-deposit", "(the deposit)");
  await tid("co-deposit-bad").getByText("Депозит: не больше 100 %", { exact: true }).waitFor({ timeout: 3000 });
  h.expect((await field("co-deposit").inputValue()) === "150", "the wrong text stays with its words");
  await kept("a deposit of «150»");
  await h.shot("deposit");
  for (const pause of PAUSES) {
    await typeOver("co-deposit", "150");
    await twice("co-save", pause);
    // the button stands in the page, and the stop scrolls it: whatever the second press meets, nothing is saved
    await after(400);
    await kept(`a double press, ${pause} ms`);
  }

  // «назад»: the question, its «Сохранить» leads to the field too
  await field("co-deposit").blur();
  await escOnPage(p);
  await tid("unsaved-save").waitFor({ timeout: 3000 });
  await tid("unsaved-save").click();
  await focusIn("co-deposit", "(«Сохранить» of the question)");
  await kept("«Сохранить» of the question");
  await typeOver("co-deposit", "10");
  await p.getByTestId("co-deposit-bad").waitFor({ state: "detached", timeout: 3000 });

  for (const text of ["200", "45x", ""]) {
    await typeOver("co-valid-days", text);
    await press("co-save");
    await focusIn("co-valid-days", `(«${text}» days)`);
    await tid("co-days-bad").getByText("Действует: целое число от 1 до 180, например 15", { exact: true }).waitFor({ timeout: 3000 });
    await kept(`«${text}» days`);
  }
  await typeOver("co-valid-days", "30");

  await tid("co-markup-apply").waitFor({ timeout: 3000 });
  await typeOver("co-markup", "18x");
  await p.getByTestId("co-markup-apply").waitFor({ state: "detached", timeout: 3000 });
  await press("co-save");
  await focusIn("co-markup", "(the markup)");
  await tid("co-markup-bad").getByText("Наценка: от 0 до 1000 %, не больше двух знаков после точки, например 8.25", { exact: true }).waitFor({ timeout: 3000 });
  await kept("a markup of «18x»");
  await typeOver("co-markup", "");
  await press("co-save");
  await focusIn("co-markup", "(the markup erased)");
  await tid("co-markup-bad").getByText("Впишите наценку на материалы — можно 0.", { exact: true }).waitFor({ timeout: 3000 });
  await kept("an erased markup");
  await typeOver("co-markup", "1,000");
  await field("co-markup").blur();
  h.expect((await field("co-markup").inputValue()) === "1", `«1,000» left reads as it was taken: «1» (${await field("co-markup").inputValue()})`);
  await typeOver("co-markup", "18");
  await typeOver("co-deposit", "12,5");
  await press("co-save");
  await dbHas((d) => d.company.estimate.depositBps === 1250 && d.company.estimate.validDays === 30 && d.company.materialMarkupBps === 1800);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-deposit-pct").waitFor({ timeout: 8000 });
  h.expect((await field("est-deposit-pct").inputValue()) === "12.5", "a new estimate takes the company's deposit");

  // a material's own markup (features/fields.tsx): the same reading once left
  await h.go("/catalog/new?kind=material");
  await tid("catalog-markup-co").waitFor({ timeout: 8000 });
  await tid("catalog-markup-co").click();
  await tid("catalog-markup-own").waitFor({ timeout: 3000 });
  await typeOver("catalog-markup-own", "1,000");
  await field("catalog-markup-own").blur();
  h.expect((await field("catalog-markup-own").inputValue()) === "1", "a material's own markup «1,000» reads «1»");

  // the wizard's «Назад»: a wrong number asks
  await h.go("/company/documents?wizard=1");
  await tid("co-wizard-back").waitFor({ timeout: 8000 });
  await typeOver("co-deposit", "150");
  await press("co-wizard-back");
  await tid("unsaved-save").waitFor({ timeout: 3000 });
  await tid("unsaved-save").click();
  await focusIn("co-deposit", "(the wizard's «Назад»)");
  h.expect(/\/company\/documents/.test(p.url()), "the wizard's step stays");
  await press("co-wizard-back");
  await tid("unsaved-discard").click();
  await p.waitForURL((u) => !/\/company\/documents/.test(u.pathname), { timeout: 5000 });
  h.expect((await db()).company.estimate.depositBps === 1250, "«Не сохранять» keeps the deposit");

  await h.go("/auth/company?new=1");
  await tid("company-markup-input").waitFor({ timeout: 8000 });
  await tid("company-fields").locator("input").first().fill("Acme 5065 (test)");
  await typeOver("company-markup-input", "1001");
  await h.click("Создать компанию");
  await focusIn("company-markup-input", "(the first run)");
  await tid("company-markup-input-error").getByText("Не больше 1000 %", { exact: true }).waitFor({ timeout: 3000 });
  h.expect(/\/auth\/company/.test(p.url()), "the company is not made");
};
