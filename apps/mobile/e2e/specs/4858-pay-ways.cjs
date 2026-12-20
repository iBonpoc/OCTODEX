const { pressEscUntilClosed } = require("../sheet.cjs");
/**
 * e2e 4858 — «Способы оплаты» in the company settings (#4858 PR3б-1; этап 0 — 7890215112), every view, by testID and the store:
 * С1. ДАНО компания без списка: Zelle и «чек на GoRix Demo» в старых полях. ТОГДА в «Оплата от клиентов» (было «Как вам платить», #4987) — список «Способы оплаты · 2»:
 *     Zelle, Чек — по порядку, включены.
 * С2. КОГДА «＋ Добавить способ» → Venmo «@gorix-demo» → «Добавить». ТОГДА третья строка Venmo.
 * С3. КОГДА «Другое»: без названия «Добавить» недоступна; «Binance», «ID 4821» → «Добавить». ТОГДА четвёртая строка Binance.
 * С4. КОГДА «⋯» у Venmo → «Выше». ТОГДА Venmo вторым. КОГДА «⋯» у Zelle → «Выключить». ТОГДА у Zelle первым словом «Выключен».
 * С5. КОГДА «⋯» у Binance → «Удалить» → «Отмена». ТОГДА строка на месте (вопрос до удаления, rule 5); → «Удалить» → «Удалить». ТОГДА строк три.
 * С6. КОГДА «Сохранить». ТОГДА у компании список Zelle (выключен) · Venmo · чек; старые поля — зеркало: Zelle пусто (выключен),
 *     чек «GoRix Demo»; после перезагрузки список тот же.
 * Seeded from a page without the app (h.seed, CHECKS §9 №12). Finds things by testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const company = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.payment ?? null, DB_KEY);
  const titles = async () => {
    const out = [];
    for (let i = 0; (await p.getByTestId(`pw-way-${i}`).locator("visible=true").count()) > 0; i++) out.push((await tid(`pw-way-${i}`).innerText()).replace(/\s+/g, " ").trim());
    return out;
  };
  const sheetGone = () => p.getByTestId("pw-sheet").locator("visible=true").waitFor({ state: "detached", timeout: 5000 });
  const pickKind = async (kind) => {
    await tid("pw-kind-button").click();
    await tid(`pw-kind-${kind}`).click();
    await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  };
  const more = async (i, item) => {
    await tid(`pw-more-${i}`).click();
    await tid(item).click();
    await p.getByRole("menu").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  };

  // seed: the old two fields, no list
  await h.go("/company/documents");
  await tid("co-group-payment").waitFor({ timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.company.payment = { invoiceDueDays: 15, zelle: "office@example.com", checkPayableTo: "GoRix Demo" };
  await h.seed(DB_KEY, raw);
  await h.go("/company/documents");
  await tid("pw-list").waitFor({ timeout: 8000 });

  // С1
  let rows = await titles();
  h.expect(rows.length === 2 && /^Zelle .*office@example\.com/.test(rows[0]) && /^Чек .*GoRix Demo/.test(rows[1]), `С1: the old fields are the list (${JSON.stringify(rows)})`);

  // С2: Venmo
  await tid("pw-add").getByRole("button").first().click();
  await tid("pw-sheet").waitFor({ timeout: 5000 });
  await pickKind("venmo");
  await tid("pw-handle").locator("input").first().fill("@gorix-demo");
  await tid("pw-save").getByRole("button").first().click();
  await sheetGone();
  rows = await titles();
  h.expect(rows.length === 3 && /^Venmo .*@gorix-demo/.test(rows[2]), `С2: Venmo is the third row (${JSON.stringify(rows)})`);

  // С3: «Other» needs its name
  await tid("pw-add").getByRole("button").first().click();
  await tid("pw-sheet").waitFor({ timeout: 5000 });
  await pickKind("other");
  await tid("pw-handle").locator("input").first().fill("ID 4821");
  h.expect(await tid("pw-save").getByRole("button").first().isDisabled(), "С3: «Добавить» is off while «Other» has no name");
  await tid("pw-label").locator("input").first().fill("Binance");
  await tid("pw-save").getByRole("button").first().click();
  await sheetGone();
  rows = await titles();
  h.expect(rows.length === 4 && /^Binance .*ID 4821/.test(rows[3]), `С3: Binance is the fourth row (${JSON.stringify(rows)})`);

  // С4: «Выше», «Выключить»
  await more(2, "pw-menu-up");
  await p.waitForFunction(() => /^Venmo/.test(document.querySelector('[data-testid="pw-way-1"]')?.textContent ?? ""), null, { timeout: 3000 });
  await more(0, "pw-menu-toggle");
  await p.waitForFunction(() => /Выключен/.test(document.querySelector('[data-testid="pw-way-0"]')?.textContent ?? ""), null, { timeout: 3000 });
  rows = await titles();
  h.expect(/^Zelle/.test(rows[0]) && /^Venmo/.test(rows[1]) && /^Чек/.test(rows[2]) && /^Binance/.test(rows[3]), `С4: the order after «Выше» (${JSON.stringify(rows)})`);

  // С5: «Удалить» asks first; «Отмена» keeps it
  await more(3, "pw-menu-remove");
  await tid("pw-remove-cancel").click();
  await p.getByTestId("pw-remove-ask").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await titles()).length === 4, "С5: «Отмена» keeps the way");
  await h.shot("pay-ways");
  await more(3, "pw-menu-remove");
  await tid("pw-remove-go").click();
  await p.getByTestId("pw-remove-ask").locator("visible=true").waitFor({ state: "detached", timeout: 3000 });
  await p.waitForFunction(() => !document.querySelector('[data-testid="pw-way-3"]'), null, { timeout: 3000 });
  rows = await titles();
  h.expect(rows.length === 3 && !rows.some((r) => /Binance/.test(r)), `С5: «Удалить» removes it (${JSON.stringify(rows)})`);

  // С6: saved — the list and its mirror
  await tid("co-save").getByRole("button").first().click();
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.payment?.ways, DB_KEY, { timeout: 5000 });
  const pay = await company();
  h.expect(
    JSON.stringify(pay.ways.map((w) => [w.kind, w.on])) === JSON.stringify([["zelle", false], ["venmo", true], ["check", true]]),
    `С6: the saved list in its order (${JSON.stringify(pay.ways)})`,
  );
  h.expect(!pay.zelle && pay.checkPayableTo === "GoRix Demo" && pay.invoiceDueDays === 15, `С6: the old fields mirror the list (${JSON.stringify({ zelle: pay.zelle, check: pay.checkPayableTo })})`);
  await h.go("/company/documents");
  await tid("pw-list").waitFor({ timeout: 8000 });
  rows = await titles();
  h.expect(rows.length === 3 && /^Venmo/.test(rows[1]) && /Выключен/.test(rows[0]), `С6: after a reload — the same list (${JSON.stringify(rows)})`);

  // #4987 (#4989 п.4, founder 20.12): the words of «Сметы и оплата» and the «?» of the two blocks, each with its example
  const grp = (id) => tid(id).innerText();
  h.expect(/Оплата от клиентов/.test(await grp("co-group-payment")) && /Срок оплаты счёта/.test(await grp("co-group-payment")) && /Сразу/.test(await grp("co-group-payment")), "#4987: «Оплата от клиентов», «Срок оплаты счёта · Сразу»");
  h.expect(/Действует/.test(await grp("co-group-estimate")), "#4987: «Действует · дн.»");
  for (const [id, words] of [["co-payment-help", /со 2-го у него «Просрочено»/], ["co-markup-help", /до 16-го включительно/], ["pw-help", /кроме онлайн-оплаты/]]) {
    await tid(id).click();
    await h.sheet().waitFor({ timeout: 3000 });
    h.expect(words.test(await h.sheet().innerText()), `#4987: the «?» ${id} says its example`);
    await h.shot(`help-${id}`);
    await pressEscUntilClosed(p);
  }
};

