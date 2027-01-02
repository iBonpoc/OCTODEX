# Испытание токенами: меняется ли всё из одного места (#5151)

Статус: **снимок на 02.01.2027**, веб, демо-данные. Это опись, не правило: правила вида — только `design/gorix-ds/GORIX-DS.md`.

Просьба основателя: «если я говорю, что у кнопки должно быть скругление 10, ты меняешь просто у токена, и во всём приложении всё поменялось». Он же 02.01: «осмотрели абсолютно все, не частично», отступы между полями и блоками, безопасные зоны, таб-бары.

## Коротко

- **Уже работает из одного места:** скругление кнопки, кнопки-значка, поля, сегментов, вкладок, чипов, бейджа, тоста, плашки; кегли заголовков и цифр; отступы кнопки и поля (ступенями шкалы); почти все цвета.
- **Не одно место:** карточка и окно (внутри — свои скругления и отступы), высота кнопки (4 токена) и поля, мелкий текст, насыщенность текста (вообще не в токенах), «стекло» шапок и окон (цвет из библиотеки).
- **Слиплись:** один токен читают разные роли; `font.size.caption` читают 72 части.
- **Отступы на экране расходятся**, хотя чисел от руки в коде нет: между полями 21 и 17, между блоками 12 и 8 почти поровну, под заголовком 11, 15 и 9. Таблицы ниже.

## Как проверено

```bash
node scripts/one-look/trial.cjs --role radius.button=27               # одна роль, заметное значение
node scripts/one-look/trial.cjs --windows <спеки e2e>                 # все токены сразу, у каждого своя метка
node scripts/one-look/trial.cjs --gaps --windows                      # без меток: расстояния на экране и вкладки
node scripts/one-look/trial.cjs --insets --windows                    # 390 с безопасными зонами телефона (верх 47, низ 34)
```

Сборка одна: значения токенов подменяются при запуске (`scripts/one-look/tokens.cjs` на время сборки дописывает в токены одну строку и убирает её). У каждого токена своя метка (12 → 12,0156; цвет — на пару единиц), поэтому по вычисленному стилю видно, из какого он токена.

Окна открывались по списку чата «Съёмка» (ветка `shots/all-screens`, `docs/audit/all-screens/scen/`): 655 мест «как открыть» и одно добавленное (черновик сметы → «Связано», окно появилось после списка). `scripts/one-look/windows.cjs` берёт список из той ветки и вместо снимка снимает замер.

| прогон | ширины | адреса приложения | места из списка окон: открылось | спеки e2e |
|---|---|---|---|---|
| метки токенов | 390 тёмная, 1280 светлая; роли «мастер» и «офис» — на главных разделах | 174 захода, 82 маршрута | 390: 630 из 656; 1280: 610 | 97 на 390 тёмной |
| расстояния | 390 и 820 тёмные, 1280 светлая | 250 заходов | 390: 630; 820: 611; 1280: 610 | — |
| безопасные зоны | 390 | три роли | тот же список | — |

Метки: 86 612 разных элементов, 168 адресов, 202 части. Шесть маршрутов обход по адресам не открывает без записи (`/company/intake/[provider]`, `/f/[token]`, `/messages/[key]`, `/module/[key]/[screen]`, `/p/[token]`, `/reports/[id]`) — все шесть открыты из списка окон.

**Первый пример** (`radius.button` 12 → 27, прежний прогон без списка окон): поменялись 195 кнопок и 12 рядов кнопок, не изменившихся кнопок нет; вместе с ними — плашка итога (`SummaryPlate`), ячейка дня (`DayCell`) и вложенная поверхность (`NestRadius`).

## Роли: один ли источник

«Мимо» — элементы этой роли, которые при смене её главного токена не изменятся. Счёт — по разным элементам.

| роль | один источник? | по токену | мимо | где не изменится (пример: экран · элемент · файл) | с кем слиплась |
|---|---|---|---|---|---|
| Скругление кнопки `radius.button` | да | 1293 | 0 | — | `SummaryPlate`, `DayCell`, `ButtonRow`, диалоги |
| Скругление кнопки-значка `radius.iconButton` | да | 701 | 0 | — | кнопки шапки, шапка окна, ряд значков |
| Скругление поля `radius.field` | да | 1181 | 0 | — | кнопки нижней панели `CardBar`, строка списка |
| Скругление сегментов `radius.segment` | да | 179 | 0 | — | переключатели, «% · $», ползунок |
| Скругление вкладок `radius.tab` | да | 67 | 0 | — | строка выбора, подложка окна |
| Скругление чипов и фильтров `radius.filter` | да | 90 | 0 | — | стрелка-шеврон, строка сводки |
| Скругление бейджа `radius.badge` | да | 238 | 0 | — | счётчик, плашка «Демо», плитки |
| Скругление тоста `radius.toast` | да | 6 | 0 | — | — |
| Скругление плашки `component.banner.radius` | да (свой, не `radius.*`) | 61 | 0 | — | — |
| Скругление карточки `radius.card` | **нет**: `card` 655, `inner` 217, `badge` 162, `nestMin` 18 | 655 | 397 | /today · `today-queue-card` · features/HomeQueue.tsx | плитки, шапка объекта, главный шаг |
| Скругление окна `radius.sheet` | **нет**: под «стеклом» ещё `inner`, `tab`, `card` | 565 | 314 | части внутри окна; /lead/[id] · features/lead/LeadCard.tsx | — |
| Высота кнопки | **нет**: `mainBar` 573, `button.phone` 365, `button.md` 309, `button.sm` 46 | 1293 | 0 | это четыре размера по правилу, одним числом не меняется | плашка итога |
| Высота поля | **нет**: `field.phone` 739, расчёт 648, `field.h` 415 | 1164 и 648 расчётом | 167 | /catalog/[id] · `catalog-desc` (многострочное) · app/catalog/[id].tsx | — |
| Отступы кнопки | ступени `space.4/1/2` (своего токена нет) | 1868 | 0 | поменяется только вместе со всей шкалой | всё, что берёт `space` |
| Отступы поля | ступени `space.3/2` | 1229 и 150 расчётом | 0 | то же | то же |
| Отступы карточки `rhythm.cardPad` | **нет** | 495 | 162 | /more · `more-group-*` · app/(tabs)/more.tsx (`space[1]`); /leads · `leads-empty` (`space[8]`) | шапка объекта |
| Кегль кнопки `font.size.button` | да, кроме мелких кнопок | 1228 | 14 | /module/gutters/draw · `draw-place` (`micro`) | вкладки, чипы, фильтры |
| Кегль ввода `font.size.input` | почти | 1645 | 8 | /invoice/[id] · `pay-amount` · features/fields.tsx (`title`) | значок «обязательно» |
| Текст `display` · `title` · `heading` · `figure` · `figureSm` | да | 346 · 628 · 1287 · 54 · 6 | 0 | — | `heading` — шапки и строки списков |
| Текст `body` | почти | 5439 | 34 | /client/[id] · главная кнопка `CardBar` (`cardBar.mainText`) | 43 части |
| Текст `caption` | почти | 6148 | 5 | подсказка (`tip.fs`) | 72 части |
| Текст `micro` | **нет** | 573 | 236 | «?» в шапках (`help.icon`, 212); вкладка «Лиды» (`tabBar.badgeText`); «AM/PM» | 31 часть |
| Насыщенность текста | **не в токенах**: роль → насыщенность записана в `src/ui/primitives.tsx` (`defaultWeight`), экраны перебивают её `w=` и `style` | — | см. сторож, вид «своя надпись» | — | — |
| Размер значка | **нет**: `iconSm` 2362, `iconMd` 2221, `iconXs` 189, `iconLg` 122 и свои токены частей (кнопка 507, бейдж 159, значение 95, плашка 54, `CardBar` 26, нижняя полоса 17 …) | — | — | «значок» одним числом не меняется | — |
| Цвета темы | да для цветов темы (72 встречены) | — | 1338 | «стекло» шапок и окон — `rgba(25,25,25,…)` / `rgba(249,249,249,…)` из `expo-blur`, не из темы (app/_layout.tsx, `screen-head-plate`) | `ink`, `mut` — весь текст |
| Длительности анимаций | **испытанием не проверяется**: на вебе анимации идут из JS, в стилях их не видно | — | — | ловит сторож кода | — |

## Роли по частям: шапки, вкладки, меню, уведомления, галочки, выключатели, «＋», диалоги

Все токены, которые читает всё нарисованное частью (внутри неё есть и кнопки, и надписи). «Расчёт» — сложено из нескольких токенов.

| часть | скругление | высота | кегль | значок |
|---|---|---|---|---|
| Шапка экрана и окна | `iconButton` 584 и ещё 10 (значок-кнопки, бейджи, плашки внутри) | `header.sheetRow`, `header.big`, `hitMin`, ещё 16 | `title`, `display`, `heading`, `caption`, `body`, `micro` | `iconSm`, `iconMd`, `iconXs` |
| Кнопки шапки | `radius.iconButton` (255) — один | — | — | `iconMd` (252), `iconSm` (2) |
| Нижняя полоса вкладок | — | — | `micro`, `tabBar.badgeText`, `caption` | `tabBar.icon`, `iconSm` |
| Боковое меню (820 и 1280) | — | `hitMin` | `micro` | — |
| Вкладки записи | `radius.tab` — один | `tab.h` 73, `hitMin` 57 | `button` 103, `micro` 34, `caption` 8 | `iconSm` |
| Переключатель (`Segmented`) | `radius.segment` — один | расчёт 87, `segmented.h` 44 | `caption` — один | — |
| Фильтры | `radius.filter` 37, `field` 10 | `button.md`, `button.sm` | `button`, `micro`, `body` | `iconSm`, `iconXs` |
| Чипы | `radius.filter` 54, `tab` 13, `field` 6 | `button.sm`, `hitMin`, высоты поля | `button`, `micro`, `body` | `iconSm` |
| Меню (☰, «⋯», статус, действия) | `inner` 149, `tab` 105, `badge` 41 — **нет одного** | `hitMin` 335, ещё 3 | `body`, `caption`, `micro` | `iconMd` 392, ещё 4 |
| Уведомления (плашка, тост, строка статуса) | `button` 67 (кнопки внутри), `banner.radius` 61, `toast` 6 | `banner.row` и высоты кнопок | `caption`, `body`, `button`, `heading` | `iconSm`, `banner.icon` |
| Галочки | — | `checkList.row`, `hitMin` | `body` | `iconMd` 156, `checkList.glyph` |
| Строки выбора с галочкой | `radius.checkbox` — один | 6 разных (`fab`, число 44, расчёт, `rowOption`, `hitMin`, `choiceRow.sub`) | `body`, `caption` | `iconMd`, `iconSm` |
| Выключатели | `radius.segment` и расчёт из него | — | `caption`, `body` | — |
| Строка с выключателем | `radius.field` — один | `hitMin`, `field.h`, `switch.w`, расчёт | `body`, `caption` | — |
| «＋» (`Fab`, `CreateButton`) | `iconButton` 42, `inner` 35, `sheet` 9 | `hitMin` | — | `iconMd` |
| Диалоги-вопросы | `button` 109, `card` 49, `sheet` 10 | `button.md`, `button.phone`, `mainBar` | `heading`, `body` | — |
| Нижняя панель кнопок | `button` 241, `field` 59, `card` 10 | `mainBar` 242, `cardBar.h` 59 | `button`, `caption`, `cardBar.mainText` | `button.glyph`, `cardBar.icon`, `cardBar.hintIcon` |

## Что не открылось

На 390 открылось всё, что можно открыть в демо на вебе. 26 мест списка не открываются нигде:

- **Только телефон:** «Обвести по фото»: камера или галерея (два места: `gutters-draw-plan-source`, `menus-gutters-plan-source`) — на вебе сразу выбор файла; клавиатура и панель «‹ › Готово» — только iOS; «тянуть, чтобы обновить»; `/module/gutters/bench` — только Expo Go.
- **Нужен облачный аккаунт:** «?» на «Онлайн-оплате».
- **Нечем открыть в приложении:** меню «Написать» на `ListCard`; `ButtonMenu`; `StatusPicker`; «скрытые уровни» крошек; витрина «Выигран» с пустым меню.
- **Не окно (ошибка списка):** 8 строк `DrawScreen.tsx` (2914–3138), две «ask» (`NewScreen.tsx:103–104`, `overlays.tsx:836`), раздел «Выезды» клиента, значки шапки шаблонов.
- **Такого адреса нет:** `/payments/index`, `/trash`, `/module/gutters/measurements`, `/reports/rpt-cat-total`.

На 820 и 1280 ещё не открылись сценарии, написанные под телефон (ждут окно или элемент, которого на широком экране нет или он другой; расстояния и токены для этих мест измерены только на 390):

- чертёж Gutters (10): `new-gutters`, `new-ds`, `gutter-sheet`, `gutter-kind`, `gutter-unsaved`, `gutter-help`, `ds-sheet-more`, `ds-kind`, `ds-new`, `photos`;
- меню: `est-add`, `ask-est-close`, `gutters-unit`, `help-gutters-attr`;
- `people-lead-address`, `people-queue-list`, `people-install-howto`, `work-plan-unassigned`, `work-catalog-help`; только на 1280 — `people-filters`.

## Отступы на экране

Расстояние — от видимого края до видимого края: фон, рамка, строка текста, значок. Поэтому видно сумму (отступ + поле + зазор), а не один токен. Что это за вещь (поле, блок, строка, заголовок) — по части `src/ui`. «Мест» — разные пары «экран · два элемента»; витрина в таблицы не входит. Всего 22 245 мест на 120 адресах.

Как читать:

- у поля меряется рамка; подпись на рамке выступает вверх и в расстояние входит;
- у строки без своей рамки расстояние идёт от надписи до надписи;
- «внутри блока» — от внешнего края, линия рамки в 1 px входит;
- большие одиночные значения (100 и больше) — чаще пустое место раскладки, а не отступ.

Что видно (390):

- край экрана — 16 почти везде (блоки 239 из 243); на 1280 есть ещё 40; край окна — 17 (16 и рамка), но у части окон 46;
- блок → блок: 12 и 8 примерно поровну, ещё 16;
- поле → поле: 21 и 17, ещё 8, 12, 23, 25;
- под заголовком перед блоком: 11, 15, 9;
- шапка → первое под ней: 16, 22, 23, 31 — одного числа нет;
- до нижней полосы в конце прокрутки — 14, до нижней панели — 20–22, но есть 29–36 и 100 и больше;
- кнопка рядом с кнопкой — 8, реже 4.

### Поле и соседи

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| поле → поле | 21 (55), 17 (16), 8 (9), 23 (8), 12 (6), 25 (5) … всего 23 значений | 21 (52), 17 (18), 23 (8), 8 (7) … всего 17 значений | 21 (52), 17 (18), 23 (8), 8 (7) … всего 17 значений | **21** /catalog/[id] · catalog-name-field · app/catalog/[id].tsx<br>**17** /purchase-order/[id] · form-column · app/purchase-order/[id].tsx |
| рядом: поле · поле | 8 (27), 4 (4) | 8 (15), 4 (4) | 8 (15), 4 (4) | **8** /catalog/[id] · border:catalog-kind-frame · app/catalog/[id].tsx<br>**4** /module/gutters/draw · quick-length-ft · modules/gutters/draw/LengthBody.tsx |
| поле → текст | 13 (19), 15 (8), 9 (7), 22 (7), 5 (4), 14 (4) … всего 18 значений | 13 (17), 15 (8), 22 (7), 9 (6) … всего 15 значений | 13 (17), 15 (8), 22 (7), 9 (6) … всего 15 значений | **13** /settings/profile · profile-name · app/settings/profile.tsx<br>**15** /module/gutters/settings-hangers · gset-rule-hangerStepIn · modules/gutters/settings/useGutterSettings.tsx |
| текст → поле | 23 (20), 8 (8), 27 (6), 16 (4), 12 (4), 18 (4) … всего 20 значений | 23 (19), 8 (8), 19 (4), 16 (4) … всего 20 значений | 23 (19), 8 (8), 19 (4), 16 (4) … всего 20 значений | **23** /client/edit · field-reach-hint · app/client/edit.tsx<br>**8** /plan · sheet-content · features/fields.tsx |
| заголовок → поле | 24 (12), 20 (5), 34 (2), 30 (2), 18 (1), 13 (1) … всего 8 значений | 24 (11), 20 (5), 34 (2), 30 (2) … всего 8 значений | 24 (11), 20 (5), 34 (2), 30 (2) … всего 8 значений | **24** /settings/profile · profile-name-group · app/settings/profile.tsx<br>**20** /client/edit · client-block-who · app/client/edit.tsx |
| поле → заголовок | 14 (5), 23 (3), 26 (1), 7 (1), 33 (1), 24 (1) … всего 8 значений | 14 (5), 23 (3), 26 (1), 7 (1) … всего 8 значений | 14 (5), 23 (3), 26 (1), 7 (1) … всего 8 значений | **14** /company/checklist/[id] · chk-tpl-name · app/company/checklist/[id].tsx<br>**23** /client/edit · client-block-who · features/fields.tsx |
| поле → кнопка | 12 (7), 8 (2), 99 (1), 14 (1), 9 (1), 13 (1) … всего 10 значений | 12 (6), 8 (2), 99 (1), 14 (1) … всего 10 значений | 12 (6), 8 (2), 99 (1), 14 (1) … всего 10 значений | **12** /catalog/[id] · border:dir-field-frame · features/ServiceCategoryPicker.tsx<br>**8** /plan · border:ev-day-row-frame · features/EventForm.tsx |
| блок → поле | 21 (13), 25 (7), 52 (1), 29 (1) | 21 (13), 17 (1), 52 (1), 29 (1) | 21 (13), 17 (2), 52 (1), 29 (1) | **21** /job/new · form-column · app/job/new.tsx<br>**25** /module/gutters/draw · attr-profile-k · modules/gutters/draw/AttrPanel.tsx |

### Блок и строка

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| блок → блок | 12 (56), 8 (51), 16 (10), 9 (1), 25 (1) | 12 (63), 8 (42), 16 (9), 9 (1) … всего 5 значений | 12 (59), 8 (43), 16 (9), 82 (2) … всего 7 значений | **12** /lead/[id] · lead-missing · features/lead/LeadSheets.tsx<br>**8** /today · today-crews · app/(tabs)/today.tsx |
| рядом: блок · блок | 8 (15), 12 (1) | 8 (9), 12 (9), 22 (1), 20 (1) | 33 (14), 12 (10), 8 (8), 22 (1) … всего 5 значений | **8** /today · today-queue-card · features/HomeQueue.tsx<br>**12** /module/gutters/draw · corner-kind-in · modules/gutters/draw/CornerSheet.tsx |
| строка → строка | 32 (91), 2 (38), 1 (23), 31 (18), 30 (17), 23 (16) … всего 34 значений | 32 (90), 2 (38), 1 (22), 21 (19) … всего 31 значений | 32 (90), 2 (38), 1 (25), 21 (19) … всего 32 значений | **32** /settings/profile · settings-dev-mode · app/settings/index.tsx<br>**2** /client/[id] · tags-rows-tag-vip · features/client/ClientSheets.tsx |
| блок → заголовок | 14 (37), 18 (15), 13 (7), 17 (3), 11 (1), 0 (1) | 14 (37), 18 (15), 13 (7), 17 (3) … всего 5 значений | 14 (39), 18 (16), 13 (7), 17 (4) … всего 5 значений | **14** /today · today-queue · features/HomeQueue.tsx<br>**18** /client/[id] · client-ahead · features/client/ClientSections.tsx |
| текст → блок | 14 (36), 6 (14), 18 (3), 10 (3), 28 (2), 32 (2) … всего 8 значений | 14 (35), 108 (22), 6 (9), 25 (5) … всего 14 значений | 14 (35), 108 (27), 6 (9), 25 (6) … всего 14 значений | **14** /messages · T «SMS и письма, отправленн» · features/comms/MessagesScreen.tsx<br>**6** /more · more-group-work · app/(tabs)/more.tsx |
| блок → текст | 13 (10), 17 (5), 9 (4), 25 (1), 14 (1) | 13 (9), 17 (5), 9 (4), 25 (1) … всего 6 значений | 13 (9), 17 (5), 9 (4), 25 (1) … всего 6 значений | **13** /change-order/[id] · co-job-total · app/change-order/[id].tsx<br>**17** /more · more-group-top · app/(tabs)/more.tsx |
| блок → кнопка | 12 (10), 8 (2), 22 (1), 21 (1), 24 (1) | 12 (10), 8 (2), 10 (1), 20 (1) … всего 6 значений | 12 (10), 8 (2), 10 (1), 20 (1) … всего 6 значений | **12** /company/checklist/[id] · chk-tpl-item-# · app/company/checklist/[id].tsx<br>**8** /estimate/[id] · estimate-screen · features/ContractStatement.tsx |

### Заголовок и шапка

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| заголовок → блок | 11 (45), 15 (22), 9 (13), 13 (4), 19 (2), 21 (1) … всего 9 значений | 11 (44), 15 (23), 9 (13), 13 (5) … всего 10 значений | 11 (49), 15 (22), 9 (13), 13 (6) … всего 10 значений | **11** /today · today-crews · app/(tabs)/today.tsx<br>**15** /triage · back-swipe · app/(tabs)/triage.tsx |
| заголовок → строка | 12 (5), 22 (3), 11 (2), 15 (2), 44 (1) | 12 (5), 22 (4), 11 (2), 15 (2) … всего 7 значений | 12 (6), 22 (4), 11 (3), 15 (2) … всего 7 значений | **12** /credit-note/[id] · cn-screen · app/credit-note/[id].tsx<br>**22** /reports/collected · SectionTitle «По способам» · app/reports/[id].tsx |
| заголовок → текст | 12 (33), 16 (28), 9 (12), 8 (6), 4 (4), 5 (3) … всего 13 значений | 12 (34), 16 (27), 9 (12), 8 (6) … всего 12 значений | 12 (33), 16 (27), 9 (12), 5 (7) … всего 12 значений | **12** /settings/profile · form-column · app/settings/index.tsx<br>**16** /messages · T «Сообщений пока нет» · features/comms/MessagesScreen.tsx |
| заголовок → кнопка | 15 (8), 19 (1) | 15 (8), 19 (1), 12 (1) | 15 (9), 27 (1), 19 (1), 12 (1) | **15** /job/new · form-column · app/job/new.tsx<br>**19** /module/gutters/draw · plan-walls-ask · modules/gutters/draw/DrawScreen.tsx |
| шапка → блок | 16 (42), 22 (12), 28 (4), 18 (1), 78 (1), 13 (1) … всего 7 значений | 16 (38), 22 (11), 28 (4), 60 (2) … всего 8 значений | 16 (35), 22 (11), 28 (4), 118 (2) … всего 9 значений | **16** /triage · screen-title · app/(tabs)/triage.tsx<br>**22** /catalog/[id] · sheet-title · app/catalog/[id].tsx |
| шапка → поле | 31 (16), 22 (10), 16 (3), 37 (2), 117 (1), 34 (1) … всего 10 значений | 31 (16), 22 (10), 16 (3), 34 (2) … всего 9 значений | 31 (16), 22 (10), 16 (3), 34 (2) … всего 9 значений | **31** /property/[id] · sheet-title · features/client/PropertySheets.tsx<br>**22** /estimate/new · sheet-title · features/estimatePickers.tsx |
| шапка → заголовок | 24 (8), 18 (2), 37 (2), 28 (2), 12 (1), 32 (1) | 24 (8), 18 (3), 27 (1), 37 (1) | 24 (8), 18 (2), 27 (1), 37 (1) | **24** /client/[id] · sheet-title · features/client/ClientSheets.tsx<br>**18** /settings/profile · screen-title · app/settings/profile.tsx |
| шапка → текст | 23 (61), 13 (25), 14 (17), 17 (12), 9 (2), 27 (2) … всего 9 значений | 23 (61), 13 (26), 17 (12), 14 (9) … всего 11 значений | 23 (62), 13 (26), 17 (12), 14 (9) … всего 11 значений | **23** /messages · sheet-title · features/comms/MessageSheet.tsx<br>**13** /auth/trade · screen-title · app/auth/trade.tsx |
| шапка → строка | 33 (7), 37 (3), 32 (2), 31 (2), 23 (2), 22 (1) … всего 9 значений | 33 (7), 35 (3), 32 (2), 42 (2) … всего 9 значений | 33 (7), 35 (3), 32 (2), 42 (2) … всего 9 значений | **33** /client/c5105r · sheet-title · features/client/ClientCard.tsx<br>**37** /job/new · sheet-title · features/ServiceCategoryPicker.tsx |
| шапка → вкладки | 20 (7), 12 (6), 22 (3), 24 (1) | 20 (7), 12 (5), 22 (3), 24 (1) | 12 (5), 20 (4), 16 (3), 18 (3) … всего 5 значений | **20** /catalog · screen-title · app/catalog/index.tsx<br>**12** /messages · demo-badge · features/comms/MessagesScreen.tsx |

### Край экрана

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| край экрана → блок (слева) | 16 (239), 12 (4) | 16 (229), 12 (4), 18 (1), 22 (1) … всего 6 значений | 16 (205), 40 (14), 12 (4), 18 (1) … всего 6 значений | **16** /today · today-queue · features/HomeQueue.tsx<br>**12** /module/gutters/draw · draw-offline-banner · modules/gutters/draw/DrawScreen.tsx |
| блок → край экрана (справа) | 16 (232), 12 (3), 118 (1), 9 (1) | 16 (174), 20 (1), 22 (1), 94 (1) | 16 (138), 40 (13), 20 (1) | **16** /today · today-crews · app/(tabs)/today.tsx<br>**12** /module/gutters/draw · draw-offline-banner · modules/gutters/draw/DrawScreen.tsx |
| край экрана → поле (слева) | 16 (74), 32 (4), 19 (2), 27 (1), 89 (1) | 16 (67), 19 (2), 27 (1), 111 (1) | 16 (62), 40 (5), 19 (2), 27 (1) | **16** /settings/profile · profile-name · app/settings/profile.tsx<br>**32** /estimate/new · est-name-# · features/estimate/LineRow.tsx |
| поле → край экрана (справа) | 16 (74), 32 (4), 18 (2), 13 (1), 29 (1) | 16 (8), 25 (4) | 16 (6), 25 (4), 40 (2) | **16** /settings/profile · profile-name · app/settings/profile.tsx<br>**32** /estimate/new · est-name-# · features/estimate/LineRow.tsx |
| край экрана → заголовок (слева) | 16 (101), 28 (1), 41 (1) | 16 (100), 28 (1) | 16 (85), 40 (10), 28 (1) | **16** /today · today-crews · app/(tabs)/today.tsx<br>**28** /plan · plan-strip-#-#-# · app/(tabs)/plan.tsx |
| край экрана → текст (слева) | 16 (83), 32 (8), 46 (2), 21 (2), 92 (1), 82 (1) … всего 18 значений | 16 (80), 32 (4), 46 (2), 21 (2) … всего 14 значений | 16 (70), 40 (9), 32 (4), 70 (2) … всего 12 значений | **16** /today · today-details · app/(tabs)/today.tsx<br>**32** /more · more-group-work · app/(tabs)/more.tsx |
| край экрана → шапка (слева) | 16 (203), 13 (17), 32 (1) | 16 (120), 94 (1), 32 (1) | 16 (108), 40 (12), 32 (1) | **16** /today · screen-head-big · app/(tabs)/today.tsx<br>**13** /today · home-profile · app/(tabs)/today.tsx |
| край экрана → кнопка (слева) | 16 (34), 32 (4), 12 (4), 44 (1), 33 (1), 26 (1) … всего 8 значений | 16 (33), 32 (4), 35 (2), 12 (1) … всего 8 значений | 16 (28), 40 (4), 56 (4), 12 (1) | **16** /auth/company · company-markup · app/auth/company.tsx<br>**32** /auth/sign-in · auth-demo · app/auth/sign-in.tsx |
| кнопка → край экрана (справа) | 16 (38), 12 (7), 33 (2), 21 (1), 29 (1) | 16 (28), 25 (1), 33 (1) | 16 (28), 25 (1), 33 (1), 40 (1) | **16** /auth/company · company-markup · app/auth/company.tsx<br>**12** /module/gutters/draw · draw-done · modules/gutters/draw/DrawScreen.tsx |
| край экрана → вкладки (слева) | 16 (17), 28 (1) | 16 (16), 28 (1) | 16 (20), 28 (1) | **16** /client/[id] · client-screen-sections-overview · features/client/ClientCard.tsx<br>**28** /job/[id] · job-screen-sections-overview · app/job/[id].tsx |

### Край окна

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| край окна → поле (слева) | 17 (94), 0 (5), 16 (2), 33 (1), 20 (1), 28 (1) … всего 7 значений | 17 (84), 88 (2), 20 (1), 28 (1) … всего 5 значений | 17 (84), 88 (2), 20 (1), 28 (1) … всего 5 значений | **17** /messages · msg-people · features/fields.tsx<br>**0** /catalog/[id] · sheet-scrim · app/catalog/[id].tsx |
| поле → край окна (справа) | 17 (99), 0 (5), 16 (3), 19 (2), 12 (1), 33 (1) | 17 (85), 19 (2) | 17 (85), 19 (2) | **17** /messages · msg-people · features/fields.tsx<br>**0** /catalog/[id] · sheet-scrim · app/catalog/[id].tsx |
| край окна → блок (слева) | 17 (42), 118 (2), 0 (2), 33 (1) | 17 (39) | 17 (39) | **17** /estimate/new · est-client-pick · features/estimatePickers.tsx<br>**118** /settings/profile · profile-role-tech · app/settings/profile.tsx |
| блок → край окна (справа) | 17 (39), 32 (2), 0 (2), 16 (1), 33 (1), 12 (1) | 17 (38), 47 (1) | 17 (38), 47 (1) | **17** /estimate/new · est-client-pick · features/estimatePickers.tsx<br>**32** /settings/profile · profile-role-tech · app/settings/profile.tsx |
| край окна → строка (слева) | 17 (100), 9 (49), 49 (1) | 17 (95), 9 (49) | 17 (95), 9 (49) | **17** /messages · msg-people · features/fields.tsx<br>**9** /job/new · dir-options-__none · features/ServiceCategoryPicker.tsx |
| край окна → заголовок (слева) | 46 (21), 17 (20), 0 (3), 33 (1) | 17 (20) | 17 (20) | **46** /company/documents · pw-remove-ask · features/payments/PayWaysEditor.tsx<br>**17** /job/[id] · chg-sheet · features/changeOrder/ChangeOrderSheet.tsx |
| край окна → текст (слева) | 17 (142), 46 (20), 111 (7), 33 (2), 35 (2), 37 (2) … всего 12 значений | 17 (120), 105 (1), 117 (1), 102 (1) … всего 5 значений | 17 (120), 105 (1), 117 (1), 102 (1) … всего 5 значений | **17** /messages · msg-sheet · features/fields.tsx<br>**46** /company/documents · pw-remove-ask · features/payments/PayWaysEditor.tsx |
| край окна → кнопка (слева) | 17 (26), 46 (16), 89 (10), 118 (5), 33 (4), 95 (3) … всего 10 значений | 17 (24), 33 (5), 32 (1), 8 (1) … всего 5 значений | 17 (24), 33 (5), 32 (1), 69 (1) … всего 5 значений | **17** /client/edit · unsaved-save · app/client/edit.tsx<br>**46** /job/[id] · job-done-co-open · app/job/[id].tsx |
| кнопка → край окна (справа) | 46 (28), 17 (24), 118 (5), 33 (2), 16 (1), 8 (1) | 17 (23), 16 (18), 33 (1), 8 (1) | 17 (23), 16 (18), 33 (1), 8 (1) | **46** /company/documents · pw-remove-go · features/payments/PayWaysEditor.tsx<br>**17** /client/edit · unsaved-save · app/client/edit.tsx |

### Внутри блока (от внешнего края рамки, рамка в 1 px входит)

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| внутри «блок»: левый край → текст | 16 (87), 49 (25), 56 (14), 47 (8), 46 (7), 17 (6) … всего 24 значений | 16 (92), 49 (24), 56 (16), 46 (7) … всего 23 значений | 16 (100), 49 (24), 56 (14), 46 (7) … всего 13 значений | **16** /lead/[id] · lead-quote · features/lead/LeadParts.tsx<br>**49** /today · today-queue-more · features/HomeQueue.tsx |
| внутри «блок»: левый край → строка | 17 (122), 0 (70), 16 (57), 1 (10), 3 (6) | 17 (123), 0 (75), 16 (56), 1 (11) … всего 5 значений | 17 (123), 0 (82), 16 (59), 1 (11) … всего 5 значений | **17** /catalog/[id] · catalog-unit-picker-ea · app/catalog/[id].tsx<br>**0** /today · today-crews · app/(tabs)/today.tsx |
| внутри «блок»: верх → текст | 18 (49), 19 (9), 13 (6), 21 (4), 94 (2), 39 (1) … всего 10 значений | 18 (48), 21 (8), 19 (8), 13 (7) … всего 11 значений | 18 (49), 21 (9), 19 (8), 13 (7) … всего 11 значений | **18** /lead/[id] · lead-quote · features/lead/LeadParts.tsx<br>**19** /more · more-messages · app/(tabs)/more.tsx |
| внутри «блок»: верх → заголовок | 115 (49), 19 (22), 16 (3) | 115 (48), 19 (22), 16 (3) | 115 (48), 19 (23), 16 (3) | **115** /messages · T «Сообщений пока нет» · features/comms/MessagesScreen.tsx<br>**19** /settings/profile · form-column · app/settings/index.tsx |
| внутри «блок»: текст → низ | 18 (54), 19 (12), 34 (8), 13 (5), 41 (4), 14 (3) … всего 14 значений | 18 (53), 19 (9), 34 (8), 13 (5) … всего 14 значений | 18 (55), 19 (9), 34 (8), 13 (5) … всего 12 значений | **18** /lead/[id] · lead-request-row · features/lead/LeadParts.tsx<br>**19** /more · more-messages · app/(tabs)/more.tsx |
| внутри «блок»: кнопка → низ | 32 (19), 16 (14), 12 (1), 27 (1), 10 (1), 29 (1) | 32 (18), 16 (16), 12 (1), 27 (1) … всего 6 значений | 32 (18), 16 (16), 10 (2), 12 (1) … всего 7 значений | **32** /messages · messages-empty-new · features/comms/MessagesScreen.tsx<br>**16** /triage · back-swipe · app/(tabs)/triage.tsx |
| внутри «блок»: левый край → кнопка | 16 (12), 108 (3), 79 (2), 32 (2), 118 (2), 96 (2) … всего 15 значений | 16 (12), 32 (2) | 16 (13), 32 (3), 12 (1) | **16** /triage · back-swipe · app/(tabs)/triage.tsx<br>**108** /today · home-main-verb · features/HomeQueue.tsx |
| внутри «блок»: левый край → поле | 16 (37) | 16 (37) | 16 (37) | **16** /settings/profile · border:profile-role-frame · app/settings/profile.tsx |

### До нижней кнопки и полосы (прокручено до конца)

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| конец прокрутки: поле → нижняя панель | 20 (15), 36 (2), 29 (2), 100 (1) | 20 (22), 29 (4), 36 (3) | 20 (22), 29 (4), 36 (3) | **20** /tasks · border:task-who-frame · features/tasks/TaskSheet.tsx<br>**36** /module/gutters/draw · border:open-ds-color-frame · modules/gutters/draw/MaterialQuestions.tsx |
| конец прокрутки: текст → нижняя панель | 22 (16), 50 (1) | 22 (22) | 22 (22) | **22** /property/[id] · sheet-content · features/VisitForm.tsx<br>**50** /module/gutters/draw · photo-add · features/PhotoStrip.tsx |
| конец прокрутки: строка → нижняя панель | 21 (4), 32 (2), 41 (1), 36 (1) | 21 (4), 32 (3), 31 (2), 34 (1) … всего 5 значений | 21 (4), 32 (3), 31 (2), 41 (1) … всего 5 значений | **21** /module/gutters/settings-gutter · gset-sizes-box-# · modules/gutters/settings/useGutterSettings.tsx<br>**32** /module/gutters/prices · sup-pick-sup-sw · features/SupplierParts.tsx |
| конец прокрутки: блок → нижняя полоса | 14 (16), 71 (1), 58 (1), 39 (1), 102 (1), 110 (1) … всего 11 значений | — | — | **14** /today · today-setup · features/SetupCards.tsx<br>**71** /clients · clients-group-all · app/(tabs)/clients.tsx |
| конец прокрутки: кнопка → нижняя панель | 100 (1), 31 (1), 29 (1), 20 (1) | 27 (3), 29 (1), 25 (1), 20 (1) | 27 (3), 25 (1), 29 (1), 20 (1) | **100** /estimate/[id] · statement-progress · features/ContractStatement.tsx<br>**31** /company/trades · sheet-content · features/ServiceCategoryPicker.tsx |
| конец прокрутки: блок → нижняя панель | 100 (3), 109 (1), 106 (1), 19 (1) | 20 (3), 19 (1) | 20 (3), 19 (1) | **100** /estimate/[id] · est-sheet · features/estimate/sign/ClientDocSheet.tsx<br>**109** /invoice/[id] · invoice-no-receipts · features/invoice/InvoiceCard.tsx |
| конец прокрутки: значок → нижняя панель | 31 (2), 49 (1), 33 (1), 20 (1) | 31 (3), 20 (1) | 31 (3), 20 (1) | **31** /client/[id] · sheet-content · modules/gutters/draw/ActionRow.tsx<br>**49** /module/gutters/draw · attr-more-toggle · app/(tabs)/more.tsx |
| конец прокрутки: текст → нижняя полоса | 23 (2), 8 (1), 37 (1) | — | — | **23** /more · more-version · features/version.tsx<br>**8** /visits · toast-text · app/_layout.tsx |
| конец прокрутки: заголовок → нижняя панель | 20 (1) | 20 (1) | 20 (1) | **20** /job/[id] · statement-progress-sum · features/ContractStatement.tsx |
| конец прокрутки: чипы → нижняя панель | — | 17 (1) | 17 (1) | **17** /lead/[id] · sheet-content · features/fields.tsx |
| конец прокрутки: метка → нижняя панель | — | 23 (1) | 23 (1) | **23** /settings/delete-account · acct-delete-sure · app/settings/delete-account.tsx |

### Кнопки

| пара | 390, px (мест) | 820 | 1280 | примеры на 390: экран · элемент · файл |
|---|---|---|---|---|
| кнопка → кнопка | 8 (12), 12 (11), 18 (8), 56 (6), 24 (3), 22 (2) … всего 18 значений | 12 (12), 8 (9), 16 (8), 96 (6) … всего 16 значений | 12 (10), 8 (8), 16 (7), 52 (6) … всего 15 значений | **8** /estimate/signature · IconButton «» · features/SignaturePad.tsx<br>**12** /client/edit · unsaved-save · app/client/edit.tsx |
| рядом: кнопка · кнопка | 8 (63), 4 (12), 51 (10), 21 (5), 25 (4), 57 (3) … всего 23 значений | 8 (61), 4 (24), 51 (10), 21 (5) … всего 19 значений | 8 (53), 4 (34), 51 (10), 21 (5) … всего 18 значений | **8** /today · hdr-search · app/(tabs)/today.tsx<br>**4** /triage · triage-call-late-v# · features/estimate/SwipeRow.tsx |
| внутри «нижняя панель»: верх → кнопка | 32 (1), 11 (1) | 32 (1), 11 (1) | 32 (1), 11 (1) | **32** /job/[id] · chg-add · features/changeOrder/ChangeOrderSheet.tsx<br>**11** /change-order/co-shot · co-decline-save · features/changeOrder/DeclineSheet.tsx |
| внутри «нижняя панель»: кнопка → низ | 8 (1), 10 (1) | 8 (1), 10 (1) | 8 (1), 10 (1) | **8** /job/[id] · chg-add · features/changeOrder/ChangeOrderSheet.tsx<br>**10** /change-order/co-shot · co-decline-save · features/changeOrder/DeclineSheet.tsx |
| внутри «нижняя панель»: левый край → кнопка | 12 (2) | 12 (2) | 12 (2) | **12** /job/[id] · chg-add · features/changeOrder/ChangeOrderSheet.tsx |
| текст → кнопка | 14 (38), 18 (20), 10 (8), 21 (3), 30 (3), 11 (1) … всего 12 значений | 14 (39), 18 (21), 10 (7), 12 (4) … всего 11 значений | 14 (42), 18 (20), 10 (8), 12 (5) … всего 15 значений | **14** /messages · T «SMS и письма из карточки» · features/comms/MessagesScreen.tsx<br>**18** /company/documents · pw-remove-ask · features/payments/PayWaysEditor.tsx |

## Вкладки всех видов

Размеры пункта и расстояния между пунктами, px (в скобках — мест). «От левого края» — край первого пункта от края окна браузера; на 820 и 1280 в нём и боковое меню.

| часть | ширина | мест | высота пункта | между пунктами | скругление выбранного | кегль | значок | от левого края | от низа | пример |
|---|---|---|---|---|---|---|---|---|---|---|
| ChoiceChips | 390 | 23 | 32 (17), 44 (6) | 8 (17), — (6) | 8px (17), 12px (6) | 15px (23) | — (17), 18px (6) | 16 (11), 17 (8), 32 (4) | — | /clients · clients-chips · app/(tabs)/clients.tsx |
| ChoiceChips | 820 | 23 | 32 (17), 40 (6) | 8 (17), — (6) | 8px (17), 12px (6) | 15px (23) | — (17), 18px (6) | 88 (11), 205 (8), 104 (4) | — | /clients · clients-chips · app/(tabs)/clients.tsx |
| ChoiceChips | 1280 | 23 | 32 (17), 40 (6) | 8 (17), — (6) | 8px (17), 12px (6) | 15px (23) | — (17), 18px (6) | 88 (11), 435 (8), 104 (4) | — | /clients · clients-chips · app/(tabs)/clients.tsx |
| FilterBar | 390 | 8 | 36 (8) | 4 (8) | 8px (8) | 15px (8) | — (8) | 16 (8) | — | /catalog · filter-lane-all · app/catalog/index.tsx |
| FilterBar | 820 | 8 | 36 (8) | 4 (8) | 8px (8) | 15px (8) | — (8) | 88 (8) | — | /catalog · filter-lane-all · app/catalog/index.tsx |
| FilterBar | 1280 | 13 | 36 (9), 32 (4) | — (5), 4 (4), 12/4 (3), 12 (1) | 8px (7), 12px (6) | 15px (7), — (6) | — (7), 18px (6) | 88 (13) | — | /plan · filter-search-toggle · app/(tabs)/plan.tsx |
| Segmented | 390 | 9 | 30 (9) | 0 (9) | — (9) | 13px (9) | — (9) | 19 (4), 20 (4), 35 (1) | — | /settings/profile · form-column · app/settings/index.tsx |
| Segmented | 820 | 9 | 30 (9) | 0 (9) | — (9) | 13px (9) | — (9) | 91 (4), 208 (4), 107 (1) | — | /estimates · tabs-band · app/estimates.tsx |
| Segmented | 1280 | 9 | 30 (9) | 0 (9) | — (9) | 13px (9) | — (9) | 91 (4), 438 (4), 107 (1) | — | /estimates · tabs-band · app/estimates.tsx |
| SideNav | 820 | 108 | 44 (108) | 4/17/21 (57), 4/17/23 (41), 4/17/22 (6), 4/17/6 (4) | не снято | не снято | не снято | 2 (108) | — | /today · side-nav · app/_layout.tsx |
| SideNav | 1280 | 108 | 44 (108) | 4/17/21 (57), 4/17/23 (41), 4/17/22 (6), 4/17/6 (4) | не снято | не снято | не снято | 2 (108) | — | /today · side-nav · app/_layout.tsx |
| TabBar | 390 | 65 | 56 (62), 28 (3) | 0 (65) | — (64), 999px (1) | 12px (65) | 26px (65) | 16 (65) | 12 (65) | /today · tab-home · app/_layout.tsx |
| ViewSwitch | 390 | 3 | 30 (3) | 0 (3) | — (3) | 13px (3) | — (3) | 19 (3) | — | /messages · messages-view-frame · features/comms/MessagesScreen.tsx |
| ViewSwitch | 820 | 2 | 30 (2) | 0 (2) | — (2) | 13px (2) | — (2) | 91 (2) | — | /messages · messages-view-frame · features/comms/CommsScreen.tsx |
| ViewSwitch | 1280 | 2 | 30 (2) | 0 (2) | — (2) | 13px (2) | — (2) | 91 (2) | — | /messages · messages-view-frame · features/comms/CommsScreen.tsx |
| ViewTabs | 390 | 5 | 44 (5) | 12 (3), 8 (1), 20 (1) | 8px (5) | 15px (5) | — (5) | 16 (5) | — | /client/[id] · client-screen-sections-overview · features/client/ClientCard.tsx |
| ViewTabs | 820 | 3 | 44 (3) | 8 (3) | 8px (3) | 15px (3) | — (3) | 88 (3) | — | /client/[id] · client-screen-sections-overview · features/client/ClientCard.tsx |
| ViewTabs | 1280 | 4 | 44 (4) | 8 (4) | 8px (4) | 15px (4) | — (4) | 88 (3), 937 (1) | — | /leads · lead-screen-sections-overview · features/lead/LeadCard.tsx |

Видно: высоты пункта 30 (переключатель), 32 (чипы), 36 (фильтры), 44 (вкладки записи), 56 (нижняя полоса); между пунктами 0, 4, 8, а у вкладок записи на 390 ещё 12 и 20.

## Безопасные зоны

Браузеру заданы зоны телефона (верх 47, низ 34); измерено, сколько остаётся от слов, значков и кнопок шапки и нижней панели до зоны. Отрицательных значений нет: в зоны ничего не заходит.

| край | где | мест | px до зоны (мест) | примеры: меньшее · самое частое |
|---|---|---|---|---|
| верх | экран | 117 | 3 (17), 6 (93), 16 (3), 53 (1), 72 (2), 74 (1) | **3** /today · home-profile · app/(tabs)/today.tsx<br>**6** /client/[id] · hdr-back · features/client/ClientCard.tsx |
| низ | окно | 70 | 17 (67), 25 (1), 33 (1), 36 (1) | **17** /property/[id] · sheet-footer · features/VisitForm.tsx<br>**17** /property/[id] · sheet-footer · features/VisitForm.tsx |
| низ | экран | 67 | 0 (6), 7 (61) | **0** /client/[id] · client-contact-call · features/client/ClientCard.tsx<br>**7** /today · tab-home · app/_layout.tsx |

Видно: под верхней зоной чаще всего 3–6 px (значки и кнопки шапки); над нижней — 7 у нижней полосы, 0 у значков связи в нижней панели карточки, 17 у кнопок окна.

## Чего не проверено

- Только веб: iPhone и Android не запускались. Клавиатура на телефоне, системные окна (камера, «Поделиться»), жесты не измерены.
- Безопасные зоны измерены подменой в браузере, не на устройстве; только 390 и вертикаль. Боковые зоны и поворот не проверялись.
- Обе темы пройдены по разным ширинам, не каждая на всех.
- Сценарии на 820 и 1280, названные выше; облачные состояния (сервер, Stripe, Thumbtack, закрытая компания).
- В боковом меню скругление, кегль и значок пункта замером не сняты.
- Длительности анимаций на вебе в стилях не видны.
- Расстояния меряются между вещами одного уровня и с краями рамки; пара «внутри одной части» (значок и слово в кнопке) не считается.
- Токены, не встретившиеся ни на одном элементе: `rhythm.rowGap`, `size.controlMd`, `size.field`, `size.hitMinAndroid`, `size.controlMdPhone`, `size.statusbarH`, `size.tabbarH`, `size.safeBottom` и 25 длительностей `motion.*`.
- 5 спек из 97 падают на метках, потому что ждут точное значение токена (цвет рамки, «12», «16px»): 308, 312, 314, 315, 460 — при смене токена часть из них тоже придётся править.
- Целые числа в стилях (внешний отступ 9 у полей, высота строки 23 и 35) — это округлённый расчёт в `src/ui`, а не написанное на экране число.


## Сторож

`apps/mobile/test/oneLook.test.ts` (часть `npm run check`, секунды). Старые нарушения — поимённо в `oneLook.debt.json`, список только уменьшается, новое не проходит; исключение — `// ds-allow: причина (#задача)` с «да» основателя. У каждого вида в тесте есть пример, на котором он краснеет.

| вид | что ловит | старых | видели ли это прежние сторожа |
|---|---|---|---|
| стрелка | «›», «⌄», значок `chevron…` | 89 | нет |
| число | `a ? 44 : 40`, `gap={6}`, `hitSlop={8}` | 24 | нет: только `ключ: число` |
| расчёт | `space[4] + space[1]`, `(size.rowMin − size.iconSm) / 2` | 131 | нет |
| свой отступ | `space[…]` в отступах и зазорах на экране | 653 | нет |
| своя высота | высота и ширина из токенов на экране | 141 | нет |
| значок | `s={space[5]}` | 4 | только число |
| своя надпись | `<T w=…>`, `style` с кеглем поверх роли | 275 | нет |
| анимация | `withTiming` без времени, `FadeIn` без `duration` | 3 | только число в `duration` |
| цвет | `"#FF0000"` не рядом с `color:` | 2 | нет |

Сторож читает код, испытание — то, что на экране. Испытание в проверки PR не поставлено: полный прогон с окнами и спеками идёт больше часа (вопрос руководителю — ставить ли его в ночной прогон).

«Свой отступ» — самый строгий вид: новый экран берёт отступы из `rhythm` или из частей `src/ui`, а не из `space[…]`. Правило об этом пишет дизайнер; если он решит иначе, вид меняется в одном месте — `scripts/one-look/scan.cjs`.

## Проверки, сравнивавшие со старым числом

- `e2e/accent.cjs` искал прежний акцент `#FBFF00`: «одна жёлтая кнопка на экране» не проверяла ничего (так же 140 и 352, пример в 125). Цвет теперь из токена; 9 спек на 6 видах — 54 из 54 зелёные.
- 109 «у выбранного дня нет чёрной рамки» сравнивала с прежним `ink` — тоже из токена.
- 3319 «нет красной черты под рулеткой» ждёт отсутствия двух прежних красных — пройдёт и с нынешним; не исправлено, названо в `oneLook.test.ts` (`GONE`).
- Сторож: в `e2e` нет цветов `rgb()`, которых нет ни в одном токене.
