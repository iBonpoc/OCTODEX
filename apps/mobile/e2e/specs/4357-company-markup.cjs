/**
 * e2e 4357 — the company's markup on materials, part Б (#2437, founder 13.12 #4343), every view, by testID and the store:
 * - «Настройки компании → Документы»: «Новые сметы» (the block's title) with the markup's «?» right after its words; «Действует · дн. · Депозит · Наценка» (#4987) (each «%» in its field) in one row (#4740); a company without its own
 *   number — the field EMPTY and a warning that says what to do (the server's 15 % is never offered as a choice);
 *   18 typed: the way up asks «Сохранить изменения?»; saved → the company's number 1800, the material «as the company» follows;
 * - the screen stays after the save; «Применить 18% к материалам: 1» → the question → «Применить» → the material gets the company's markup,
 *   the toast's «Вернуть» takes it back (rule 5);
 * - the item's card: while the company has no number — «не задана» and the way to the settings; «Как у компании (18%)» on; off → its own markup field; saved own → the flag is gone;
 * - the first run «Создать компанию»: the markup field is empty, «Создать» without it says what is missing.
 * Seeded from a page without the app (h.seed, CHECKS §9 №12).
 */
const { escOnPage } = require("../sheet.cjs");
const { pressUndo } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";
const BARE = "cat-e2e-4357-bare";
const CO = "cat-e2e-4357-co";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const kept = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 6000 });
  const itemOf = (id) => p.evaluate(([k, i]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog || []).find((x) => x.id === i) || null, [DB_KEY, id]);

  // the seed: a company without its own number, a material with a cost and no markup, one «as the company»
  await h.go("/company/documents");
  await tid("co-group-estimate").waitFor({ timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  delete raw.db.company.materialMarkupBps;
  raw.db.costsVisible = true;
  raw.db.catalog = [
    ...raw.db.catalog.filter((x) => x.id !== BARE && x.id !== CO),
    { id: BARE, kind: "material", name: "Coil 4357", unit: "ft", priceCents: 1000, costCents: 1000, vendorTaxBps: 0, priceFromCost: true },
    { id: CO, kind: "material", name: "Hanger 4357", unit: "ea", priceCents: 1150, costCents: 1000, vendorTaxBps: 0, markupBps: 1500, markupFromCompany: true, priceFromCost: true },
  ];
  await h.seed(DB_KEY, raw);

  // 1. no number of its own: the field is empty, the warning says what to do
  await h.go("/company/documents");
  await tid("co-group-estimate").waitFor({ timeout: 8000 });
  h.expect((await tid("co-markup").locator("input").first().inputValue()) === "", "the markup field starts empty (no ready 15 %)");
  await tid("co-markup-error").waitFor({ timeout: 3000 });
  h.expect((await tid("co-markup-help").count()) === 1, "the markup's «?» stands by the block's title (#4740)");
  h.expect((await p.getByTestId("co-markup-apply").locator("visible=true").count()) === 0, "no «Применить» before the company has its own number");
  await h.shot("documents-unset");

  // the card while the company has no number: «не задана», the fallback said with the way to the settings
  await h.go(`/catalog/${CO}`);
  await tid("catalog-markup-unset").waitFor({ timeout: 8000 });
  h.expect(/не задана/.test(await tid("catalog-markup-co").innerText()), "the card: «Как у компании (не задана)»");
  await h.shot("card-unset");
  await h.go("/company/documents");
  await tid("co-group-estimate").waitFor({ timeout: 8000 });

  // 2. 18 % saved: the company's number, the material «as the company» follows
  await tid("co-markup").locator("input").first().fill("18");
  // a typed markup is not dropped silently: the way up asks first («Продолжить правку» keeps it)
  await tid("co-markup").locator("input").first().blur();
  await escOnPage(p);
  // #2010: the same question as every form (useLeaveGuard): «Не сохранять» / «Продолжить правку»
  await tid("unsaved-discard").waitFor({ timeout: 3000 });
  await h.shot("leave-ask");
  await tid("unsaved-keep").click();
  h.expect((await tid("co-markup").locator("input").first().inputValue()) === "18", "«Продолжить правку» keeps the typed markup");
  await h.click("Сохранить");
  await kept((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.materialMarkupBps === 1800, DB_KEY);
  const co1 = await itemOf(CO);
  h.expect(co1.markupBps === 1800 && co1.priceCents === 1180, `«as the company» follows 18 % (${co1.markupBps}, ${co1.priceCents})`);

  // 3. the screen stays after the save: «Применить 18% к материалам» is its next step — asked, then «Вернуть»
  await tid("co-markup-apply").waitFor({ timeout: 8000 });
  const applyText = await tid("co-markup-apply").innerText();
  h.expect(/18%/.test(applyText) && /1/.test(applyText), `the button names the number and the count (${applyText})`);
  await h.shot("documents-apply");
  // the save's own toast (with its «Вернуть») goes first: the «Вернуть» below is the apply's
  await p.waitForFunction(() => ![...document.querySelectorAll('[role="button"]')].some((b) => b.offsetParent && b.textContent.trim() === "Вернуть"), null, { timeout: 12000 });
  await tid("co-markup-apply").getByRole("button").first().click();
  await tid("co-markup-apply-ask").waitFor({ timeout: 3000 });
  await h.shot("apply-ask");
  await tid("co-markup-apply-go").click();
  await kept(([k, i]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog || []).find((x) => x.id === i)?.markupFromCompany === true, [DB_KEY, BARE]);
  const bare1 = await itemOf(BARE);
  h.expect(bare1.markupBps === 1800 && bare1.priceCents === 1180, `the material without a markup gets 18 % (${bare1.markupBps}, ${bare1.priceCents})`);
  // #4974: «Вернуть» takes a tap only once armed (`toastArmMs`, CHECKS §9 №31) — under load a click came before and was lost
  await pressUndo(p);
  await kept(([k, i]) => !(JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog || []).find((x) => x.id === i)?.markupFromCompany, [DB_KEY, BARE]);
  const bare2 = await itemOf(BARE);
  h.expect(!bare2.markupBps && bare2.priceCents === 1000, "«Вернуть» takes it back");

  // 4. the card: «Как у компании (18%)» on; off → the own field; saved own → no flag
  await h.go(`/catalog/${CO}`);
  await tid("catalog-markup-co").waitFor({ timeout: 8000 });
  h.expect(/18%/.test(await tid("catalog-markup-co").innerText()), "the card names the company's number");
  h.expect((await p.getByTestId("catalog-markup-own").locator("visible=true").count()) === 0, "«as the company»: no own field");
  await h.shot("card-company");
  await tid("catalog-markup-co").click();
  await tid("catalog-markup-own").waitFor({ timeout: 3000 });
  await tid("catalog-markup-own").locator("input").first().fill("25");
  await h.shot("card-own");
  await tid("catalog-save").getByRole("button").first().click();
  await kept(([k, i]) => {
    const it = (JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog || []).find((x) => x.id === i);
    return it && !it.markupFromCompany && it.markupBps === 2500;
  }, [DB_KEY, CO]);
  const co2 = await itemOf(CO);
  h.expect(co2.priceCents === 1250, `own 25 %: $12.50 (${co2.priceCents})`);

  // 5. the first run: «Ваша наценка на материалы» is asked, empty; «Создать» without it says what is missing
  await h.go("/auth/company?new=1");
  await tid("company-markup-input").waitFor({ timeout: 8000 });
  h.expect((await tid("company-markup-input").locator("input").first().inputValue()) === "", "the question starts empty (no ready 15 %)");
  await tid("company-fields").locator("input").first().fill("Acme 4357");
  await h.click("Создать компанию");
  await tid("company-markup-input-error").waitFor({ timeout: 3000 });
  await h.shot("create-need");
};
