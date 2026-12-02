/**
 * e2e 3440 (#3440, #3441, #3349; founder «да» 02.12.2026 — #3429; DS §9 А3, А10, §9в) — six views (h.layout).
 * Showcase «Выбор» → «Окна выбора»: PeopleField and StatusMenu.
 * П1 ДАНО команда из 4 и «Не назначать», КОГДА нажато поле «Кто», ТОГДА открылось меню у поля (`aria-haspopup` menu, «⌄»): первым
 *    «Не назначать», вторым «я»; КОГДА нажата «Emily Park», ТОГДА меню закрылось и в поле — Emily Park.
 * П2 ДАНО команда из 20, КОГДА нажато поле, ТОГДА шторка-список с поиском сверху; «park» оставляет одну Emily Park, «jose» — José
 *    Álvarez (без ударения), «ep» — по буквам; «zzz» — «Никого не нашлось»; нажатие на человека выбирает и закрывает шторку.
 * П3 ДАНО «Бригада» (несколько из 20), КОГДА добавлена Emily Park, ТОГДА внизу «Готово · 2», нажатие применяет: в поле — оба.
 * С1 ДАНО бейдж «Новый ⌄» (StatusMenu), КОГДА он нажат, ТОГДА меню: сверху текущий статус, пункты без галочек, «›» только у шагов
 *    («Сделать клиентом», «Отложить до», «Закрыть лид»), «Закрыть лид» — последним, красным; КОГДА нажато «Отметить: на связи»,
 *    ТОГДА тост «Статус: На связи · Вернуть» и бейдж — «На связи», а пункта «на связи» в меню больше нет; шаг «Закрыть лид»
 *    открывает свой шаг. Бейдж «Клиент» без переходов не нажимается. Красное слово «Закрыть лид» — и значок красный.
 * П4 Длинное имя в поле не выталкивает стрелку; у трёх в «Бригаде» «+1» виден целиком (#3539 ревью).
 * С2 Без сети: «Сделать клиентом» бледная, нажатие — тост «Нужна сеть».
 * С3 Крупный шрифт (1,35): те же пункты — шторкой с ActionList, «›» у шага.
 */
const { sheetGone } = require("../sheet.cjs");
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const L = JSON.stringify(h.layout);
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const has = async (id) => (await p.getByTestId(id).locator("visible=true").count()) > 0;
  const text = async (id) => (await tid(id).textContent()) ?? "";
  const rowsOf = (prefix) =>
    p.evaluate((pre) => [...document.querySelectorAll(`[data-testid^="${pre}"]`)].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.getAttribute("data-testid")), prefix);
  const inside = (outer, inner) =>
    p.evaluate(
      ([o, i]) => {
        const a = [...document.querySelectorAll(`[data-testid="${o}"]`)].find((e) => e.getBoundingClientRect().height > 0);
        if (!a) return false;
        const box = a.getBoundingClientRect();
        const el = [...a.querySelectorAll("*")].find((e) => e.childNodes.length === 1 && e.textContent === i);
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.left >= box.left - 1 && r.right <= box.right + 1 && el.scrollWidth <= el.clientWidth + 1;
      },
      [outer, inner],
    );
  await h.go("/settings/design-system/choice");
  await tid("showcase-people-small").waitFor({ timeout: 8000 });
  await tid("showcase-people-small").scrollIntoViewIfNeeded();
  await h.shot("people");

  // П1: a small team — the menu at the field, with avatars
  const small = tid("showcase-people-small-button");
  h.expect((await small.getAttribute("aria-haspopup")) === "menu", `П1 ${L}: a small team opens a menu`);
  h.expect(/Ivan Sokolov/.test((await small.textContent()) ?? ""), `П1 ${L}: «я» is the default`);
  await small.click();
  await tid("showcase-people-small-emily-park").waitFor({ timeout: 5000 });
  const order = (await rowsOf("showcase-people-small-")).filter((x) => !/-button$|-mark$|-check$/.test(x));
  h.expect(order[0] === "showcase-people-small-~nobody" && order[1] === "showcase-people-small-ivan-sokolov", `П1 ${L}: «Не назначать» first, «я» second (${order.join(",")})`);
  await h.shot("people-menu");
  await tid("showcase-people-small-emily-park").click();
  await sheetGone(p);
  h.expect(/Emily Park/.test((await tid("showcase-people-small-button").textContent()) ?? ""), `П1 ${L}: the menu chose and closed`);

  // П4а: a long name gives way, the arrow stays in the field
  await tid("showcase-people-small-button").click();
  await tid("showcase-people-small-alexandria-montgomery-rodriguez").waitFor({ timeout: 5000 });
  await tid("showcase-people-small-alexandria-montgomery-rodriguez").click();
  await sheetGone(p);
  const field = await tid("showcase-people-small-button").boundingBox();
  const arrow = await tid("showcase-people-small-button").locator("svg").last().boundingBox();
  h.expect(field && arrow && arrow.x + arrow.width <= field.x + field.width + 1, `П4 ${L}: the arrow stays inside the field with a long name`);
  await h.shot("people-long");

  // П2: a big team — the sheet with the search on top
  const big = tid("showcase-people-big-button");
  h.expect((await big.getAttribute("aria-haspopup")) === "dialog", `П2 ${L}: a big team opens a sheet`);
  await big.click();
  await tid("showcase-people-big-picker-search").waitFor({ timeout: 5000 });
  const search = tid("showcase-people-big-picker-search").locator("input");
  const listed = async () => (await rowsOf("showcase-people-big-picker-list-")).filter((x) => !/-check$|-mark$/.test(x));
  h.expect((await listed()).length === 21, `П2 ${L}: 20 people and «Не назначать» (${(await listed()).length})`);
  await h.shot("people-search");
  await search.fill("park");
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="showcase-people-big-picker-list-ana-torres"]').length === 0, null, { timeout: 3000 });
  h.expect(JSON.stringify(await listed()) === JSON.stringify(["showcase-people-big-picker-list-emily-park"]), `П2 ${L}: «park» finds Emily Park only (${(await listed()).join(",")})`);
  await search.fill("jose");
  await tid("showcase-people-big-picker-list-jose-alvarez").waitFor({ timeout: 3000 });
  h.expect((await listed()).length === 1, `П2 ${L}: «jose» finds José Álvarez without the accent`);
  await search.fill("ep");
  await tid("showcase-people-big-picker-list-emily-park").waitFor({ timeout: 3000 });
  await search.fill("zzz");
  await tid("showcase-people-big-picker-empty").waitFor({ timeout: 3000 });
  h.expect(/Никого не нашлось/.test(await text("showcase-people-big-picker-empty")), `П2 ${L}: nobody found says so`);
  await h.shot("people-empty");
  await search.fill("");
  await tid("showcase-people-big-picker-list-ana-torres").click();
  await sheetGone(p);
  h.expect(/Ana Torres/.test((await tid("showcase-people-big-button").textContent()) ?? ""), `П2 ${L}: a tap chose and closed`);

  // П3: several — the sheet, «Готово · N»
  await tid("showcase-people-crew-button").click();
  await tid("showcase-people-crew-picker-list-emily-park").waitFor({ timeout: 5000 });
  h.expect(await has("showcase-people-crew-picker-list-ivan-sokolov-check"), `П3 ${L}: the crew has «я»`);
  // several — said from the first frame: «Можно несколько» and «Готово · 1» seen at once, pale until a change (review #3710)
  h.expect(/Можно несколько/.test(await text("showcase-people-crew-picker-many")), `П3 ${L}: «Можно несколько» on top`);
  h.expect((await tid("showcase-people-crew-done").getAttribute("aria-disabled")) === "true", `П3 ${L}: «Готово · N» is pale before a change`);
  await tid("showcase-people-crew-picker-list-emily-park").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-people-crew-done"]')].some((e) => e.getAttribute("aria-disabled") !== "true"), null, { timeout: 3000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-people-crew-done"]')].some((e) => /2/.test(e.textContent ?? "")), null, { timeout: 3000 });
  await tid("showcase-people-crew-done").click();
  await sheetGone(p);
  h.expect(/Ivan Sokolov, Emily Park/.test((await tid("showcase-people-crew-button").textContent()) ?? ""), `П3 ${L}: «Готово» applied both`);
  await h.shot("people-crew-2");
  // П4б: three — two names and «+1», the count is never cut
  await tid("showcase-people-crew-button").click();
  await tid("showcase-people-crew-picker-list-carlos-ruiz").waitFor({ timeout: 5000 });
  await tid("showcase-people-crew-picker-list-carlos-ruiz").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-people-crew-done"]')].some((e) => /3/.test(e.textContent ?? "")), null, { timeout: 3000 });
  await tid("showcase-people-crew-done").click();
  await sheetGone(p);
  h.expect(await inside("showcase-people-crew-button", "+1"), `П4 ${L}: «+1» stands whole inside the field`);
  await h.shot("people-crew-3");

  // С1: the status lights up and changes from the menu at the badge
  await tid("showcase-status-menu").scrollIntoViewIfNeeded();
  const badge = tid("showcase-status-menu-badge");
  h.expect((await badge.getAttribute("aria-haspopup")) === "menu", `С1 ${L}: the badge opens a menu`);
  h.expect(/Новый/.test((await badge.textContent()) ?? ""), `С1 ${L}: the badge says «Новый»`);
  await badge.click();
  await tid("showcase-status-menu-replied").waitFor({ timeout: 5000 });
  h.expect(/Новый/.test(await text("showcase-status-menu-head")), `С1 ${L}: the menu starts with the current status`);
  const items = (await rowsOf("showcase-status-menu-")).filter((x) => !/-(badge|head|next)$/.test(x));
  h.expect(items[items.length - 1] === "showcase-status-menu-close", `С1 ${L}: «Закрыть лид» is last (${items.join(",")})`);
  h.expect(!(await has("showcase-status-menu-replied-next")), `С1 ${L}: a change done at once has no «›»`);
  for (const k of ["client", "snooze", "close"]) h.expect(await has(`showcase-status-menu-${k}-next`), `С1 ${L}: «${k}» opens a step — «›»`);
  h.expect((await p.locator('[role="menuitem"][aria-selected="true"]').locator("visible=true").count()) === 0, `С1 ${L}: no checks — the items are commands`);
  const red = await p.evaluate(() => {
    const row = [...document.querySelectorAll('[data-testid="showcase-status-menu-close"]')].find((e) => e.getBoundingClientRect().height > 0);
    const word = row && [...row.querySelectorAll("*")].find((e) => e.childNodes.length === 1 && e.textContent === "Закрыть лид");
    const icon = row && row.querySelector("svg [stroke]");
    return word && icon ? [getComputedStyle(word).color, getComputedStyle(icon).stroke] : null;
  });
  h.expect(red && red[0] === red[1], `С1 ${L}: the dangerous item's icon is red as its word (${red})`);
  await h.shot("status-menu");
  await tid("showcase-status-menu-replied").click();
  await tid("toast-undo").waitFor({ timeout: 4000 });
  h.expect(/Статус: На связи/.test(await text("toast-text")), `С1 ${L}: the toast says what changed`);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-status-menu-badge"]')].some((e) => /На связи/.test(e.textContent ?? "")), null, { timeout: 3000 });
  await h.shot("status-toast");
  await tid("showcase-status-menu-badge").click();
  await tid("showcase-status-menu-close").waitFor({ timeout: 5000 });
  h.expect(!(await has("showcase-status-menu-replied")), `С1 ${L}: «на связи» is gone from «На связи»`);
  await tid("showcase-status-menu-close").click();
  await sheetGone(p);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="showcase-status-step"]')].some((e) => /Закрыть лид/.test(e.textContent ?? "")), null, { timeout: 3000 });
  h.expect((await p.locator('[data-testid="showcase-status-won-badge"][role="button"]').count()) === 0, `С1 ${L}: a status without transitions does not press`);
  const pressable = await tid("showcase-status-menu-badge").boundingBox();
  h.expect(pressable && pressable.height >= 32, `С1 ${L}: a badge with a menu is 32 high (${pressable?.height})`);

  // С2: offline — the transition that needs the server is pale and says why
  await tid("showcase-status-offline").scrollIntoViewIfNeeded();
  await tid("showcase-status-offline-badge").click();
  await tid("showcase-status-offline-client").waitFor({ timeout: 5000 });
  await h.shot("status-pale");
  await tid("showcase-status-offline-client").click();
  await sheetGone(p);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => /Нужна сеть/.test(e.textContent ?? "")), null, { timeout: 4000 });

  // С3: the big system text — the same items as a sheet with ActionList
  await useFontScale(p, 1.35);
  await h.go("/settings/design-system/choice");
  await tid("showcase-status-menu").waitFor({ timeout: 8000 });
  await tid("showcase-status-menu").scrollIntoViewIfNeeded();
  await tid("showcase-status-menu-badge").click();
  await tid("showcase-status-menu-sheet-client").waitFor({ timeout: 5000 });
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 1, `С3 ${L}: a sheet, not a menu`);
  h.expect(await has("showcase-status-menu-sheet-client-next"), `С3 ${L}: a step has «›» in the sheet too`);
  h.expect(!(await has("showcase-status-menu-sheet-replied-next")), `С3 ${L}: a change done at once has no «›»`);
  await h.shot("status-sheet");
};
