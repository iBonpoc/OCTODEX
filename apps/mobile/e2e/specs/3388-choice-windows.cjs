/**
 * e2e 3388 (#3388, #3402; founder «да» 02.12.2026 — #3429; DS §9в) — six views (h.layout). Showcase «Выбор» → «Окна выбора».
 * С1 ДАНО ChoiceList «Кому назначить», КОГДА нажата «Emily Park», ТОГДА она radio с aria-checked, галочка — у неё, у «Ivan» нет;
 *    строки не ниже 44, у строки с подзаголовком ≥ 56.
 * С2 ДАНО ActionList «Статус сметы» (группа `group` с подписью): у «Отметить отправленной» нет «›» и нет подсказки диктору, у
 *    «Клиент одобрил без подписи» и «Клиент отказался» есть «›» и подсказка; «Клиент отказался» — в последней группе, своей;
 *    КОГДА нажата «Отметить отправленной», ТОГДА тост с «Вернуть», а «Сейчас» — «Отправлена».
 * С3 «Скопировать ссылку» бледная: причина «Нужна сеть» видна подзаголовком; нажатие — тост «Нужна сеть».
 * С4 В шторке: под заголовком «Сейчас · Черновик»; «Клиент одобрил без подписи ›» открывает страницу той же шторки «Как клиент
 *    согласился», шторка одна; «Подпись клиента здесь» — с «›» (отдельный экран): нажатие закрывает шторку.
 * С5 ChoiceList в шторке: нажатие выбирает и закрывает шторку.
 * С6 Кружок слева (слово основателя 02.12.2026, #2527): у каждой строки выбора кружок (`mark-<id>`) слева от аватара и заголовка, справа
 *    ничего; выбранный один — точка внутри (`-check`); несколько (`listbox`) — нажатие добавляет третьего и убирает, у выбранных
 *    кружок с галочкой, подпись «Выбрано: N».
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const L = JSON.stringify(h.layout);
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const has = async (id) => (await p.getByTestId(id).locator("visible=true").count()) > 0;
  const text = async (id) => (await tid(id).textContent()) ?? "";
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

  // С2: «›» only on a step; hints; the dangerous one is the last group
  const act = (k) => `showcase-action-list-${k}`;
  h.expect((await p.locator('[data-testid="showcase-action-list"][role="group"][aria-label="Статус сметы"]').count()) >= 1, `С2 ${L}: the list is a named group`);
  h.expect(!(await has(`${act("sent")}-next`)), `С2 ${L}: an action done at once has no «›»`);
  h.expect(await has(`${act("approved")}-next`), `С2 ${L}: a step has «›»`);
  h.expect(await has(`${act("declined")}-next`), `С2 ${L}: the dangerous step has «›»`);
  const hint = async (id) => {
    const el = tid(id);
    const by = await el.getAttribute("aria-describedby");
    const own = (await el.getAttribute("aria-description")) ?? "";
    if (!by) return own;
    return p.evaluate((ids) => ids.split(" ").map((x) => document.getElementById(x)?.textContent ?? "").join(" "), by);
  };
  h.expect(/следующий шаг/.test(await hint(act("approved"))), `С2 ${L}: a step tells the screen reader it opens the next step (${await hint(act("approved"))})`);
  h.expect(/Опасное действие/.test(await hint(act("declined"))), `С2 ${L}: the dangerous row says so (${await hint(act("declined"))})`);
  h.expect(!(await hint(act("sent"))), `С2 ${L}: an action done at once has no hint`);
  const lastGroup = await p.evaluate(() => {
    const groups = [...document.querySelectorAll('[data-testid^="showcase-action-list-group-"]')].filter((e) => e.getBoundingClientRect().height > 0);
    const last = groups[groups.length - 1];
    return last ? [...last.querySelectorAll('[data-testid^="showcase-action-list-"]')].map((e) => e.getAttribute("data-testid")).filter((x) => !/-next$|-value$/.test(x)) : [];
  });
  h.expect(lastGroup.length === 1 && lastGroup[0] === act("declined"), `С2 ${L}: the dangerous one alone in the last group (${lastGroup.join(",")})`);
  h.expect(/Черновик/.test(await text("showcase-action-list-now")), `С2 ${L}: «Сейчас · Черновик»`);
  await tid(act("sent")).click();
  await tid("toast-undo").waitFor({ timeout: 4000 });
  h.expect(/Смета отмечена отправленной/.test(await text("toast-text")), `С2 ${L}: the toast says what was done`);
  h.expect(/Отправлена/.test(await text("showcase-action-list-now")), `С2 ${L}: «Сейчас · Отправлена»`);

  // С3: a pale row shows its reason up front, and the press says it
  h.expect(/Нужна сеть/.test(await text(act("copy"))), `С3 ${L}: the reason is the pale row's subtitle`);
  await tid(act("copy")).click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => /Нужна сеть/.test(e.textContent ?? "")), null, { timeout: 4000 });

  // С4: the step opens a page of the same sheet; the signature — a separate screen, «›», the sheet closes
  await tid("showcase-action-list-open").click();
  await tid("showcase-action-sheet-approved").waitFor({ timeout: 5000 });
  h.expect(/Отправлена|Черновик/.test(await text("showcase-action-sheet-now")), `С4 ${L}: «Сейчас · …» under the title`);
  await h.shot("action-sheet");
  await tid("showcase-action-sheet-approved").click();
  await tid("showcase-action-sheet-how-here").waitFor({ timeout: 5000 });
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 1, `С4 ${L}: one sheet, the step is its page`);
  h.expect(await has("showcase-action-sheet-how-here-next"), `С4 ${L}: a separate screen has «›»`);
  h.expect(!(await has("showcase-action-sheet-how-verbal-next")), `С4 ${L}: «Устно» is done at once — no «›»`);
  await h.shot("action-step");
  await tid("showcase-action-sheet-how-here").click();
  await sheetGone(p);
  h.expect(/Экран подписи клиента/.test(await text("showcase-action-list-step")), `С4 ${L}: the screen step ran after the sheet closed`);

  // С5: a value in a sheet — a tap chooses and closes
  await tid("showcase-choice-list-open").click();
  await tid("showcase-choice-sheet-carlos").waitFor({ timeout: 5000 });
  await tid("showcase-choice-sheet-carlos").click();
  await sheetGone(p);
  h.expect(/Carlos Ruiz/.test(await text("showcase-choice-list-picked")), `С5 ${L}: the sheet chose and closed`);

  // С6: the circle on the left (founder 02.12.2026, #2527): before the avatar and the title, nothing after the title
  const left = await p.evaluate((id) => {
    const r = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getBoundingClientRect().height > 0);
    const m = r?.querySelector(`[data-testid="mark-${id}"]`);
    if (!r || !m) return null;
    const rb = r.getBoundingClientRect();
    const mb = m.getBoundingClientRect();
    const words = [...r.querySelectorAll("div")].filter((d) => d.childElementCount === 0 && /Carlos Ruiz/.test(d.textContent ?? ""))[0]?.getBoundingClientRect();
    return { markLeft: mb.left - rb.left, markRight: mb.right, words: words ? words.left : null, rowRight: rb.right, w: mb.width };
  }, row("carlos"));
  h.expect(!!left && left.markLeft <= 20 && left.w >= 20 && left.w <= 24, `С6 ${L}: the circle stands at the left edge (${JSON.stringify(left)})`);
  h.expect(!!left && left.words !== null && left.words > left.markRight, `С6 ${L}: the title stands after the circle (${JSON.stringify(left)})`);
  h.expect(await has(`${row("carlos")}-check`), `С6 ${L}: the chosen one has the dot inside its circle`);
  h.expect(await has(`mark-${row("emily")}`) && !(await has(`${row("emily")}-check`)), `С6 ${L}: a row not chosen — an empty circle`);
  // several: 2–3 techs on one visit
  const many = (k) => `showcase-choice-many-${k}`;
  await tid("showcase-choice-many").scrollIntoViewIfNeeded();
  h.expect((await p.locator('[data-testid="showcase-choice-many"][role="listbox"][aria-multiselectable="true"]').count()) >= 1, `С6 ${L}: several — a multiselectable listbox`);
  h.expect(await has(`${many("ivan")}-check`) && await has(`${many("emily")}-check`), `С6 ${L}: two chosen at the start`);
  await tid(many("carlos")).click();
  await p.waitForFunction((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getAttribute("aria-selected") === "true"), many("carlos"), { timeout: 3000 });
  h.expect(/Выбрано: 3/.test(await text("showcase-choice-many-picked")), `С6 ${L}: three techs chosen`);
  await h.shot("choice-many");
  await tid(many("ivan")).click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-choice-many-picked"]')].some((e) => /Выбрано: 2/.test(e.textContent ?? "")), null, { timeout: 3000 });
  h.expect(!(await has(`${many("ivan")}-check`)), `С6 ${L}: a second tap takes the tech away`);
};
