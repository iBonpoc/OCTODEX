/**
 * e2e 3388 (#3388, #3402; founder «да» 02.12.2026 — #3429; DS §9в) — six views (h.layout). Showcase «Выбор» → «Окна выбора».
 * С1 ДАНО ChoiceList «Кому назначить», КОГДА нажата «Emily Park», ТОГДА она radio с aria-checked, галочка — у неё, у «Ivan» нет;
 *    строки не ниже 44, у строки с подзаголовком ≥ 56.
 * С2 ДАНО ActionList «Статус сметы»: у «Отметить отправленной» нет «›», у «Клиент одобрил без подписи» и «Клиент отказался» есть;
 *    «Клиент отказался» — в последней группе, своей; КОГДА нажата «Отметить отправленной», ТОГДА тост с «Вернуть».
 * С3 «Скопировать ссылку» бледная: нажатие — тост «Нужна сеть».
 * С4 В шторке: «Клиент одобрил без подписи ›» открывает страницу той же шторки («Как клиент согласился»), шторка одна.
 * С5 ChoiceList в шторке: нажатие выбирает и закрывает шторку.
 */
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const L = JSON.stringify(h.layout);
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const has = async (id) => (await p.getByTestId(id).locator("visible=true").count()) > 0;
  await h.go("/settings/design-system/choice");
  await tid("showcase-choice-windows").waitFor({ timeout: 8000 });
  await tid("showcase-choice-windows").scrollIntoViewIfNeeded();
  await h.shot("section");

  // С1: a value — the thin check moves, no fill
  const row = (k) => `showcase-choice-list-${k}`;
  h.expect((await tid(row("ivan")).getAttribute("role")) === "radio", `С1 ${L}: a row of one value is a radio`);
  h.expect(await has(`${row("ivan")}-check`), `С1 ${L}: the chosen row has the check`);
  await tid(row("emily")).click();
  await p.waitForFunction((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getAttribute("aria-checked") === "true"), row("emily"), { timeout: 3000 });
  h.expect(await has(`${row("emily")}-check`), `С1 ${L}: the check moved to Emily`);
  h.expect(!(await has(`${row("ivan")}-check`)), `С1 ${L}: Ivan lost the check`);
  const plain = await tid(row("nobody")).boundingBox();
  const sub = await tid(row("emily")).boundingBox();
  h.expect(plain && plain.height >= 44, `С1 ${L}: a row ≥ 44 (${plain?.height})`);
  h.expect(sub && sub.height >= 56, `С1 ${L}: a row with a subtitle ≥ 56 (${sub?.height})`);

  // С2: «›» only on a step; the dangerous one is the last group
  const act = (k) => `showcase-action-list-${k}`;
  h.expect(!(await has(`${act("sent")}-next`)), `С2 ${L}: an action done at once has no «›»`);
  h.expect(await has(`${act("approved")}-next`), `С2 ${L}: a step has «›»`);
  h.expect(await has(`${act("declined")}-next`), `С2 ${L}: the dangerous step has «›»`);
  const lastGroup = await p.evaluate(() => {
    const groups = [...document.querySelectorAll('[data-testid^="showcase-action-list-group-"]')].filter((e) => e.getBoundingClientRect().height > 0);
    const last = groups[groups.length - 1];
    return last ? [...last.querySelectorAll('[data-testid^="showcase-action-list-"]')].map((e) => e.getAttribute("data-testid")).filter((x) => !/-next$|-value$/.test(x)) : [];
  });
  h.expect(lastGroup.length === 1 && lastGroup[0] === act("declined"), `С2 ${L}: the dangerous one alone in the last group (${lastGroup.join(",")})`);
  await tid(act("sent")).click();
  await tid("toast-undo").waitFor({ timeout: 4000 });
  h.expect(/Смета отмечена отправленной/.test((await tid("toast-text").textContent()) ?? ""), `С2 ${L}: the toast says what was done`);

  // С3: a pale row only says why
  await tid(act("copy")).click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => /Нужна сеть/.test(e.textContent ?? "")), null, { timeout: 4000 });

  // С4: the step opens a page of the same sheet
  await tid("showcase-action-list-open").click();
  await tid("showcase-action-sheet-approved").waitFor({ timeout: 5000 });
  await h.shot("action-sheet");
  await tid("showcase-action-sheet-approved").click();
  await tid("showcase-action-sheet-how").waitFor({ timeout: 5000 });
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 1, `С4 ${L}: one sheet, the step is its page`);
  await h.shot("action-step");
  await tid("showcase-action-sheet-how-verbal").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-action-sheet-how-verbal"]')].some((e) => e.getAttribute("aria-checked") === "true"), null, { timeout: 3000 });
  await pressEscUntilClosed(p);

  // С5: a value in a sheet — a tap chooses and closes
  await tid("showcase-choice-list-open").click();
  await tid("showcase-choice-sheet-carlos").waitFor({ timeout: 5000 });
  await tid("showcase-choice-sheet-carlos").click();
  await sheetGone(p);
  h.expect(/Carlos Ruiz/.test((await tid("showcase-choice-list-picked").textContent()) ?? ""), `С5 ${L}: the sheet chose and closed`);
};
