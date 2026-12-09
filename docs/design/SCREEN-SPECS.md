# Спецификация экранов v2 — что именно стоит на каждом экране

> **Материал, не правило** (решение основателя 26.11.2026, #2878; разбор #2847). Правила вида и поведения — только `design/gorix-ds/GORIX-DS.md` и `CLAUDE.md`; где этот файл расходится с ними — прав DS. Правило, которое есть только здесь, сначала переносится в DS (§2.3).

Ответ на вопрос основателя (21.11.2026): «Все ли параметры ты записываешь — отступы, системы, цвета? Чтобы при вёрстке в приложении всё переносилось без ошибок». Раньше у исполнителя была только картинка макета. Теперь у каждого из шести утверждённых экранов есть таблица сверху вниз: какой блок, из какой детали `src/ui` и с какими пропсами, какие у неё токены (числа), откуда данные, что показать без данных, какие состояния и где единственная жёлтая заливка.

**Как пользоваться**
- Источники: макет — `design/gorix-ds/GORIX-DS.md §12.12`, раздел «Макеты 390 × 844, демо» (`#m-home`, `#m-plan`, `#m-client`, `#m-visit`, `#m-estimate`, `#m-money`). Детали — `design/gorix-ds/GORIX-DS.md` (шапка — §12.13, новые детали v2 — §12.14, состояния деталей — §12.15). Числа — `packages/design-tokens/src/index.ts`.
- Таблицы записаны **по фактическому коду** ветки `design/2344-direction` на 21.11.2026, не по памяти. Если код расходится с макетом, это отдельная строка «**расхождение:** …, причина: …». «Причина не записана» значит, что расхождение надо либо исправить, либо записать причину. Решает руководитель, вид — основатель.
- Любая правка экрана обновляет его таблицу **в том же PR**. Если правка меняет вид, визуальный сторож краснеет, и эталон обновляется только с одобрения основателя (`docs/ai/CHECKS.md` §11).
- Визуальный сторож — `npm run check:visual`. Он снимает все 6 экранов в обеих темах и сверяет с эталонами `apps/mobile/e2e/visual/ref/`. Порядок — в конце этого файла.

**Общие числа, на которые ссылаются таблицы**
- Текст `T` (`font.size` и вес по умолчанию, `ui/primitives.tsx`): `display` 30/600 · `title` 22/700 · `heading` 17/700 · `body` 15/500 · `button` 15/700 · `caption` 13/500 · `micro` 12/600 · `figure` 26/700 · `figureSm` 18/700 · поле `input` 16. Вес можно сменить через `w=` (`semibold` 600, `bold` 700).
- Отступы: `space` 1=4 · 2=8 · 3=12 · 4=16 · 6=24 · 8=32; `spaceHalf` hair 2 · tight 6. Ритм v2 `rhythm`: поля экрана `screen` 16 · между карточками `cardGap` 8 · внутри карточки `cardPad` 16 · между рядами `rowGap` 12 · между блоками `blockGap` 20 · под заголовком `headGap` 10.
- Радиусы: `radius.card` 22 · `inner` 14 · `field` 12 · `pill` 999.
- Цвета тёмной темы: `bg` #26282C · `surf` #303237 · `surf2` #3A3C42 · `surf3` #44464D · `ink` #EEEFF1 · `mut` #B3B6BE · `acc` #E2C15E / `onAcc` #1C1A12 · `accText` #E2C15E · `hl` (блик сверху карточки) rgba(255,255,255,.05) · `bd` rgba(255,255,255,.07). Светлая тема — `themes.light` тех же имён. В коде цвет берётся только по имени, число — только для сверки.
- Нажатие (`Press`): масштаб `motion.pressScale` 0,95 за `motion.durPress` 80 мс (при «Уменьшить движение» — без масштаба). Недоступно: прозрачность `component.dimOpacity` 0,45. Подробно — DS §12.15.
- Жёлтая заливка (`c.acc`) — **одна на экран** (сторож `oneAccent.test.ts`). Тон акцента (`tint`/`tint2`, `accText`) заливкой не считается.

**Общие состояния экранов.** Все шесть экранов читают локальный стор `useStore()` (`src/data/store.tsx`, офлайн с первого дня, правило 6). Своего «загружается» и «ошибка загрузки» у них нет: данные уже на телефоне. Без сети `Screen` показывает строку очереди `QueueLine` («Ждёт отправки · N», DS §15.3б) над нижней панелью, а действие даёт тост «Сохранено, отправим при сети». Общая таблица состояний — DS §13.


---

## Часть 1. Главная и План (день)

Источник: код worktree `design-2344` (только чтение), макет `design/gorix-ds/GORIX-DS.md §12.12` (`#m-home`, `#m-home-light`, `#m-plan`), токены `packages/design-tokens/src/index.ts`.
Пути `src/…` = `apps/mobile/src/…`. Размеры T: `display` 30/600 · `title` 22/700 · `heading` 17/700 · `body` 15/500 · `button` 15/700 · `caption` 13/500 · `micro` 12/600 · `figure` 26/700 · `figureSm` 18/700 (`font.size`, `src/ui/primitives.tsx` веса по умолчанию; `w=` переопределяет вес).
Общие состояния нажатия (`Press`, `src/ui/primitives.tsx`): pressed — масштаб `motion.pressScale` 0,95 за `motion.durPress` 80 мс (без анимации при «Уменьшить движение»); disabled — `component.dimOpacity` 0,45. Кнопка `Button` на телефоне — капсула `component.button.phone` 40 (на 820/1280 — `md` 36), текст `button` 15/700, значок `button.glyph` 18; `primary` = `c.acc` + `c.onAcc`, рамка `c.accEdge`; `secondary` = `c.surf2` + слова `c.accText`.
Загрузка/ошибка/сеть: оба экрана читают только локальный стор `useStore()` (`src/data/store.tsx`); `store.loading` ни один из экранов не читает — своего состояния загрузки и ошибки загрузки нет. Без сети — общий `QueueLine` над таб-баром (его рисует `Screen`, `src/ui/surfaces.tsx`) и тост `offline.queued` у действий.

---

### 1. Главная — `src/app/(tabs)/today.tsx` (`Today`), шаблон `OverviewScreen` (`src/ui/templates/OverviewScreen.tsx`)

Между блоками тела `rhythm.blockGap` 20 (`OverviewScreen`, `View gap`). Поля экрана `rhythm.screen` 16.

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `OverviewScreen` → `Screen head={{kind:"root", kicker, mini, avatar}}`, `home` (по умолчанию `true`) | — | `features/AttentionCards.tsx:useHomeHeader`, `useGreeting` | — | — | нет |
| «Дальше» — строка кикера | `NowCard` (`src/ui/nowCard.tsx`) `kicker`, `soon`, `window`, `big`, `status` | кикер `T micro w=semibold` 12/600 `c.mut`, капсом, трекинг 0,04 em (`KICK_TRACKING`); «через 10 мин» — `StatusPill status="info"` (`chip.h` 24, значок `statusPill.icon` 13, слово 12/600, поля 7/9); окно `T caption` 13/500 `c.mut`, tabular. Карточка `Card`: `c.surf`, `radius.card` 22, поле `rhythm.cardPad` 16, линия сверху `hairline` 1 `c.hl` | кикер `t("todayR.next")` «Дальше» / идущий — `t("px1.now")` «Сейчас»; `soon` = `AttentionCards.tsx:startsIn` (только 0 < мин < 120); `window` = `planSlots.ts:plateHalves(time(v.start), time(schedule.ts:visitEnd(v)))` или «Весь день» (`plan5.allDay`); статус — `features/visitStatus.ts:visitStatus(v, members, now, scheduleSettings.ts:lateAfterOf(db), visitDue.ts:visitDueCents)` показывается только у идущего или без `soon`, `neutral` скрыт. Выезд `v` = `crewList.ts:crewNow(todayVisits(db) отфильтр. isOpenVisit и не прошедшее окно)` → `next ?? current` | при `status` окно не рисуется (`span && !status`) | пусто: нет `v` и нет глагола «Требует действия» → `NowCard empty` = «На сегодня выездов больше нет» (`T body` `c.mut`) | нет |
| «Дальше» — имя и строка | `NowCard title`, `sub` | имя `T title` 22/700, до 2 строк, отступ сверху `rhythm.headGap` 10 (`gapAt`: 10 − gap карточки 8); строка `T caption` 13/500 `c.mut`, 1 строка | имя `data/selectors.ts:visitContext().customer.name` → иначе `db.leads[].name` → «—»; строка = `job.title.split(":")[0]` · `property.address, property.place.city ?? city.split(",")[0]` | нет `job`/`property` — части выпадают из строки | — | нет |
| «Дальше» — прогресс словами | `ProgressBar` (`src/ui/controls.tsx`) `caption`, `value`, `max`, `label` | слева `T micro` 12/600 `c.mut`, справа `T body w=bold` 15/700; `gap` 12; отступ сверху `rhythm.rowGap` 12 | `v.checklist` (done / length); текст `controls.ts:progressText` → «3 из 5 · 60 %» (`w2a.ofN`) | нет чек-листа — строка не рисуется | — | нет |
| «Дальше» — тройка цифр | `NumberTrio` (`src/ui/figures.tsx`) `items` (look `cells`) | 3 ячейки `c.surf2`, `radius.inner` 14, поля 8/8, между `rhythm.cardGap` 8; цифра `T heading` 17/700, слово `T micro` 12/600 `c.mut`; отступ сверху 12 | 1) `duration(v.durationMin)` «на месте» (или «Весь день»); 2) идёт в дороге — `duration(мин с v.enRouteAt)` «в дороге», иначе долг > 0 — `moneyWhole(visitDueCents)` «к оплате», иначе «0 из 4» «чек-лист»; 3) имя первого назначенного (первое слово) «мастер» | 3-я ячейка «—» | — | нет |
| «Дальше» — пара кнопок | `ButtonPair` (`src/ui/pairs.tsx`) `main` (+`mainIcon`), `second`, `icon` | `Button primary` 40 «✓ В пути» + `Button secondary` 40 «Маршрут» (значок `pin`) + `IconButton` 40 `phone`; между `space[2]` 8; отступ сверху 14 (`BIG_PAIR_GAP` = 12+2); не влезает в ряд — столбец (`pairLayout.ts:buttonPairLayout`) | свой не начатый (`schedule.ts:isAssigned(v, db.me)`): `main` = «В пути» → `useEnRoute(v).go` (вопрос о геолокации, `advanceVisit`, SMS); `second` — есть адрес → `Linking` на `listCardLayout.ts:mapsUrl`; `icon` — есть `customer.phone` → `tel:`. Чужой/идущий: только `main` «Открыть выезд» → `/visit/:id` | нет телефона — без «☎»; нет адреса — без «Маршрут» | без сети: тост `offline.queued` вместо «В пути отмечено». pressed/disabled — см. выше (`main.disabled` экран не задаёт) | **да — единственная** (`main` = `primary` `c.acc`; «Маршрут» — `surf2` + `accText`, не заливка) |
| «Дальше» — вариант «день закончился» | `NowCard status`, `title`, `sub`, `main` (без пары) | одна `Button primary` по ширине слов + `StatusPill` справа в строке кикера; `big` нет | `features/attention.ts:buildAttention(db, role, undefined, {rejected: rejectedOps, mode})` → `AttentionCards.tsx:useAttentionNow().lines.find(x => x.verb)`; кнопка «{глагол} {имя}» (`proto.home.verbFor`) | нет глагола — пусто (см. выше) | — | **да — единственная** (та же `primary`) |
| «Требует действия» — заголовок | `ListGroup title all bare` (`src/ui/groupedList.tsx`) | `T heading` 17/700 `c.ink`; «Все ›» `T caption w=semibold` 13/600 `c.mut` + `chevronRight` 12; заголовок → содержимое `rhythm.headGap` 10 | `t("todayR.action")`, «Все» → `/triage` | все 4 плитки нулевые → заголовок и «Все ›» остаются над пустой сеткой (`groupRows` считает `StatGrid` одним ребёнком) | — | нет |
| «Требует действия» — плитки 2 × 2 | `StatGrid` + 4 × `StatTile dense icon label value unit onPress` (`src/ui/statTile.tsx`) | плитка `minHeight` 100 (`statTile.hSm` 92 + 8), поле 12, `radius.card` 22, `c.surf`, линия `c.hl`; круг `statTile.icon` 28 `c.surf2`, значок `statTile.glyph` 15; слово `T micro` 12/600 `c.mut` (до 2 строк); цифра `T title` 22/700; единица `T micro` 12/600 через `space[1]` 4; между плитками 8; крупный шрифт (`statColumns`) → 1 колонка | 1) «Лиды без ответа» `inbox`: `attention.filter(kind==="lead").length`, ед. «{m} мин ждёт» = max `params.m` → `/leads`; 2) «Сметы ждут» `doc`: `db.estimates` `status==="sent"`, ед. «до {n} дн» = max `schedule.ts:daysSince(sentAt)` → `/estimates`; 3) «Должны» `dollar`: `metrics.ts:periodNumbers().awaitingCents` (не зависит от периода), ед. «{n} просроч.» `unitTone="bad"` (`c.status.bad.text`) из `metrics.ts:awaitingCounts().overdue` → `/invoice?f=owed`; 4) «Получено сегодня» `chart`: `metrics.ts:receivedSoFar(receivedIndex(db.payments, zone), "today", today)`, ед. `tn("px1.payN")` → `/figures/received?period=today` | нулевая плитка не рисуется (`statTileLogic.ts:statShown`: 0, «$0»); единица без данных не рисуется | pressed (Press) | нет (ни одна не `accent`; комментарий today.tsx: «none is yellow — the Home's one yellow is «В пути»») |
| «Сегодня у бригад» — заголовок | `ListGroup title all bare` | как выше; «План ›» | `t("proto.home.crews")`, `t("plan.title")` → `/plan` | день без выездов → блок не рисуется целиком (`ListGroup` без строк → `null`) | пусто — блока нет | нет |
| «Сегодня у бригад» — сводка проблем | `FigureRow icon="alert" title onPress` | как строка ниже; значок `iconMd` 20 `c.ink` в квадрате 40 | `planSlots.ts:problemSummary(kinds)` — только при ≥ 2 опозданиях/пропусках; «{n} опаздывают · {n} пропущен» (`tn("w2a.lateN")`, `tn("w2a.missedN")`) → `/plan` | < 2 проблем — нет строки | — | нет |
| «Сегодня у бригад» — строки (≤ 6, `CREW_MAX`) | `FigureRow lead title line status onPress` (`src/ui/figures.tsx`) | карточка `minHeight` `figureRow.h` 64, `c.surf`, `radius.card` 22, поля 10/12, `gap` 12; квадрат `figureRow.icon` 40, радиус `iconRadius` 13, `c.surf2`, час `T caption w=bold` 13/700 (или значок `calendar` у «весь день»); имя `T body w=bold` 15/700; строка `T micro` 12/600 `c.mut`; справа `StatusPill` или `chevronRight` 20; между строками 8 | `visits.tsx:todayVisits(db).slice(0, 6)`; час `planFeed.ts:timeLead(time(x.start)).top`; имя `visitContext().customer.name` / лид / «—»; строка = [тихое слово] · `job.title` (или «Осмотр») · имена мастеров; статус `visitStatus(...)`: нет живых мастеров → `warn` «Без мастера»; опоздание → «Опаздывает»; `scheduled`+`neutral` — без статуса; `planSlots.ts:quietStatuses` — проблема плашкой только на первой строке, на остальных словом | нет работы — «Осмотр»; нет мастеров — без имён | pressed; → `/visit/:id` | нет |
| «Подробнее» — заголовок сворачивания | `Collapsible title open onToggle` (`src/ui/collapsible.tsx`) | строка `size.hitMin` 44, `T caption w=semibold` 13/600 `c.mut`, шеврон `iconSm` 16; свёрнуто по умолчанию | состояние `data/persist.ts:usePersistentState("octo.todayDetails.v1", false)` | — | — | нет |
| «Подробнее» — период | `Segmented value onChange items` (без `accent`) | высота `segmented.h` 36, внутр. `pad` 3, дорожка `c.surf`; выбранный `c.surf3`, слово `T caption w=semibold` 13/600; блоки внутри через `space[3]` 12 | `usePersistentState("octo.todayPeriod.v1", "today")`: «Сегодня · Неделя · Месяц» | — | disabled в режиме только чтения (`useReadOnly`) | нет (`surf3`) |
| «Подробнее» — «Получено» | `Card onPress` + `Columns` (`src/ui/charts.tsx`) | `gap` 12; заголовок `T caption` 13/500 `c.mut` + `wallet` 16; изменение `T caption` `c.mut`; сумма `T display w=semibold` 30/600; «Платежей: N» `T caption` `c.mut`; столбцы высота `chart.h` 120, радиус 8, дорожка `c.track`, текущий `c.ink`, прочие `c.mut` × 0,55, подписи `T micro` | `metrics.ts:receivedSoFar`, `receivedBuckets`, `prevReceivedCents`; подписи — `zone.ts:formatDayKey(weekday short)` или «1–7» в месяце | все 0 — VoiceOver «Появятся после первой оплаты»; изменение не рисуется, если прошлый 0 или разница 0 | → `/figures/received?period=` | нет |
| «Подробнее» — воронка | `ListGroup title inset={16}` + 3 × `GroupRow title subtitle value onPress` | строка от `listRow.h` 56, имя `T body w=semibold` 15/600, подпись `T caption` 13 `c.mut`, значение `T body w=semibold` tabular; линии `hairline` `c.bd` с отступом 16 | `periodNumbers(db, period, today)`: `leads`, `sent`, `signed`, `signedCents`; доли `metrics.ts:funnelShare` | доля не рисуется при базе 0 или > 100 % | → `/figures/{leads,sent,signed}?period=` | нет |
| Настройка компании | `CompanySetupCard` (`features/SetupCards.tsx`) → `ListGroup` + `GroupRow` | как группа | `companySetup` прогресс | всё сделано или нет компании → не рисуется | — | нет |
| Первые шаги | `FirstStepsCard` | `ListGroup` + `GroupRow`, «Скрыть» `compact` 40 | `firstSteps.ts` | скрыто/всё сделано → не рисуется | — | нет |
| **расхождение:** кикер даты | — | — | `useHomeHeader`: `formatDayKey(today, {weekday:"long", day, month:"long"}, "ru-RU")` → «пятница, 20 ноября»; в макете «Пт, 20 ноября» (у Плана `kickDay` даёт короткий день с заглавной) | — | — | причина не записана |
| **расхождение:** окно времени «Дальше» | — | — | код «8:30–12:30 PM» / «8:30 AM–1:30 PM», макет «8:30–12:30»; причина: `zone.ts` `timeLabel` — «en-US in every app language», `plateHalves` оставляет одно «PM» (комментарий today.tsx стр. 152) | — | — | — |
| **расхождение:** 2-я ячейка тройки | — | — | макет «12 мин в дороге» у не начатого; код — «в дороге» только при `step==="en_route"`, иначе «к оплате»/«чек-лист»; причина в комментарии today.tsx стр. 155–156: «the demo has no route time to the address (no geo of the properties)» (px1, отчёт 21.11) | — | — | — |
| **расхождение:** доли пары кнопок | — | `flex` 1 : 1 (`ButtonPair`), в макете `.by` 1.1 : `.bd2` 1 | — | — | — | причина не записана |
| **расхождение:** поля ячейки тройки | — | 8/8 (`space[2]`), в макете `.tri>div` 9/10 | — | — | — | причина не записана |
| **расхождение:** значки плиток | — | «Лиды» `inbox` (макет `i-lead`), «Получено сегодня» `chart` (макет `i-trend`, значок `trend` есть в `extraIcons.ts`) | — | — | — | причина не записана |
| **расхождение:** радиус строки бригады | — | `FigureRow` `radius.card` 22, в макете `.ln` 18 | — | — | — | причина не записана |
| **расхождение:** сводка проблем над строками | — | строка «⚠ N опаздывают · N пропущен» (≥ 2 проблем) — в макете нет | — | — | — | причина: комментарий today.tsx стр. 188–189 и `planSlots.ts` (audit 12 §2.3) |
| **расхождение:** блоки ниже «Сегодня у бригад» | — | «Подробнее», настройка компании, первые шаги — в макете нет | — | — | — | причина: комментарий today.tsx стр. 256 «the chart and the funnel are details (П9): folded by default» и шапка-комментарий `Today` (BUILD-SPEC §2.1) |

---

### 2. План, день (телефон) — `src/app/(tabs)/plan.tsx` (`Plan`), шаблон `CalendarScreen` (`src/ui/templates/CalendarScreen.tsx`)

Раскладка (`templateRules.ts:templateLayout("calendar")`): под шапкой прилипает полоса `tabs` = сегмент + пилюли (`View gap space[2]` 8); над ней на странице — `MonthPick` (только открыт) и `FilterBar`; тело — `View gap space[4]` 16: тело вида (`PlanDay`) или `empty`, затем «Не назначено · N», «Без даты · N». На 820/1280 день = `DayView` (доска по людям) — вне этой спецификации.

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `CalendarScreen` → `Screen head={{kind:"root", kicker, mini, titlePress, trailing}}` | — | `ui/dayStrip.tsx:useMonthHead`, `plan.tsx:kickDay` | — | — | нет |
| Открытый месяц (под «Ноябрь ⌄») | `MonthPick` → `features/DatePick.tsx` | `View gap space[3]` 12 с фильтрами | `useMonthHead().open`; выбор дня → `setDate`, закрыть | закрыт — не рисуется | — | нет (см. DatePick отдельно) |
| Поиск / фильтры (раскрытые) | `FilterBar header={fh.state}` (`src/ui/filterBar.tsx`) | на телефоне — значки шапки; панель поиска и лист «Фильтры» по нажатию | `useFilterHeader({search, groups})`; группы: «Мастер» (только планировщик, `single`, поиск), «Показать · Выполненные» (не в «День») | — | сброс `reset()` → «Все», выполненные выкл. | нет |
| Виды «День · Неделя · Месяц» | `Segmented value onChange full accent testID="plan-mode"` (`src/ui/controls.tsx`) | `segmented.h` 36, `pad` 3, дорожка `c.surf` + `c.hl`; выбранный — капсула `c.acc`, слово `c.onAcc`, прочие `c.mut`; `T caption w=semibold` 13/600; ширина экрана, равные доли; до пилюль 8 | `usePersistentState("octo.planMode.v1", "day")`; сохранённый `"feed"` → «Неделя» | — | disabled в режиме только чтения | **да — единственная** (комментарий plan.tsx стр. 150: «the Plan's one yellow fill is the chosen view») |
| Пилюли дней | `DayStrip head={false} days date loads onPick` → `DayCell pill` (`src/ui/dayStrip.tsx`) | пилюля `dayPill.w` 46 × `dayPill.h` 64, `radius.pill`, `c.surf`; между `dayPill.gap` 6; день `T micro` 12/600 `c.mut` (с заглавной), число `T heading` 17 — `w=bold` у выбранного/сегодня, иначе `semibold`; точка `dayPill.dot` 4 под числом (`gap` 2); выбранный: `c.tint` + рамка `checkbox.border` 1,5 `c.acc`, слова и точка `c.accText` (`dayStripLogic.ts:pillLook`/`pillDot`); прокрутка вбок, выбранный в середине (`stripOffset`) | `PlanParts`→`ui/dayStrip.ts:stripDays(date)` (4 недели вокруг дня); загрузка `planFeed.ts:dayLoads(items, members, personal)` | пустой день — без точки; точка `c.status.warn.text` — есть выезд без мастера | pressed; VoiceOver: «день, В плане: N, Не назначено · N, выходной» | нет — тон (tint) + рамка `acc` |
| Заголовок дня + счётчик | `PlanDay` (`features/PlanParts.tsx`) — свой `View` | `T heading` 17/700; ячейка счётчика `minWidth` 34 (`dayPill.w` − 12), высота `avatar.sm` 28, `radius.pill`, `c.surf`, `T body w=bold` 15/700 tabular; отступ сверху 8 (16 − gap 8), снизу 2 (10 − 8) + gap 8 | «Выезды сегодня» (`px1.plan.today`) или «Выезды · {dayOf}»; число = `String(rows.length).padStart(2,"0")`, `rows` = все элементы дня (`planFeed.ts:planItems(db, {from,to}, whoNow, role, {showDone: true в «День»})`, отфильтр. `matchPlanItem(q)`) — с задачами и событиями | — | проп `title` (`dayTitle`) в `PlanDay` не используется | нет |
| Сводка проблем | `StatusPill status label` | `chip.h` 24, значок 13, 12/600; `bad` если есть пропуск, иначе `warn` | `planSlots.ts:problemSummary` (≥ 2), `tn("w2a.lateN")` · `tn("w2a.missedN")` | < 2 проблем — нет | — | нет |
| Линия «сейчас» | `NowLine` (внутр. `features/PlanParts.tsx`) | время `T micro w=bold` 12/700 `c.accText` в колонке 44 + 10 − 4; точка 8 `c.acc`; линия `hairline` 1 `c.acc`, прозрачность 0,85 (`NOW_OPACITY`) | только сегодня; встаёт после последнего начавшегося элемента; `timeLead(time(now)).top` | не сегодня — нет | VoiceOver «Сейчас {time}» | нет (линия 1 и точка 8 цветом `acc`, как `.now` макета; не блок) |
| Слот выезда | `TimeSlot hour length from to near title line status right top oneLine onPress` (`src/ui/figures.tsx`) | колонка часа `timeSlot.timeW` 44: час `T body w=bold` 15/700, длительность `T micro` 12/600 `c.mut`; колонка → карточка 10; карточка `c.surf`, `radius.card` 22, `c.hl`, поля 10/12, `gap` 6; имя `T body w=semibold` 15/600; строка `T caption` 13/500 `c.mut`, 1 строка; между слотами 8 | `PlanDay`: час `timeLead(time(x.start)).top`; длительность `duration((end−start)/60000)`; имя `schedule.ts:visitWho().client`; строка = [тихое слово] · `job.title.split(":")[0]` (или «Осмотр»/«Работа») · имена (первое слово) — без имён, если никого (`liveAssignees`); статус `visitStatus(v, members, now, lateAfterOf(db))` (без `dueCents`) через `quietStatuses`; справа без плашки — `Avatar` 28 первого человека | «—» вместо клиента; «весь день» — без часа, плашка «Весь день» одной половиной | pressed; → `/visit/:id`; свайпа и долгого нажатия нет (назначение — «Не назначено · N», перенос — в выезде) | нет |
| Плашка интервала | `IntervalPlate from to near` | высота `timeSlot.interval` 26, `radius.pill`; 1-я половина `c.surf3`, 2-я `c.surf2`; ближайший — `c.tint2` / `c.tint`, слова `c.accText`; `T caption w=bold` 13/700; поля 10; между половинами слот `timeSlot.notch` 8 со значком `chevronRight` `iconXs` 12 | `plateHalves(time(start), time(end))`; ближайший = `planSlots.ts:nearIndex(rows, now)` (только сегодня) | нет конца — одна половина | — | нет — тон (tint) |
| Штриховка «в дороге» | `HatchPlate label` (`src/ui/figures.tsx`) | высота 30 (24 + 6), `radius.field` 12, рамка `hairline` `c.bd`, полосы 7 через 13 под 135° цветом `c.surf2`; `T micro` 12/600 `c.mut`; под ней 8 (2 + gap 6) | только `v.step==="en_route"` и `v.enRouteAt`: «в дороге · {duration}» (`px1.plan.road`) | нет `enRouteAt` — нет | — | нет |
| Слот задачи / события / выходного | `TimeSlot` (без `onPress` у события) | как слот выезда | задача: «Задача · имена», → объект задачи (`TASK_ROUTE`); событие/выходной: «Событие»/«Выходной» · имена или «Вся компания» | — | выполненная задача — `ok` «Сделано» | нет |
| Пустой день | `Empty icon="calendar" title action` (`src/ui/surfaces.tsx`) + `Button variant="secondary" size="sm" icon="plus"` | `Card` поля сверху/снизу `space[8]` 32, `gap` 12; круг 68 (`fab` 52 + 16) `c.surf2`, значок `iconLg` 24; заголовок `T heading` 17/700; кнопка `sm` 32 | `dayItems` (= `planRows(items, date, h)`) пуст | сегодня — «На сегодня ничего нет», иначе «Выездов нет»; кнопка «Выезд» только у планировщика (`canPlan`) → `PlanAddSheet` | пусто | нет (`secondary`) |
| «Не назначено · N» | `GroupedList` → `ListGroup inset={16}` → `GroupRow compact lead={{icon:"user"}}` (`src/ui/groupedList.tsx`) | строка `rowCompact` 40, круг 36 `c.surf2`, значок 20; `T body w=semibold` 15/600; `c.surf` карточка | `schedule.ts:unassignedSoon(db).length` (сегодня и завтра, не день страницы); только планировщик, не на доске 820/1280 | 0 — нет строки | → `UnassignedSheet` | нет |
| «Без даты · N» | то же, `lead={{icon:"calendar"}}` | то же | `schedule.ts:waitingJobs(db).length`; только планировщик | 0 — нет | → `WaitingSheet` | нет |
| **расхождение:** значок фильтров | — | `sliders` (`filterBar.tsx:useFilterHeader`, со счётчиком `info`), в макете `i-filter` (значок `filter` есть в `extraIcons.ts`) | — | — | — | причина не записана |
| **расхождение:** сегмент → пилюли | — | 8 (`space[2]`, `CalendarScreen` strip), в макете `.days margin-top` 12 | — | — | — | причина не записана |
| **расхождение:** ряд пилюль | — | 4 недели с прокруткой вбок (выбранный в середине), в макете неподвижные 7 дней | — | — | — | причина: комментарий plan.tsx стр. 84 «four weeks around the day»; `DayStrip` доку-комментарий |
| **расхождение:** вес числа пилюли | — | обычные дни 17/600, в макете `.dp b` 17/700 у всех | — | — | — | частично: `DayCell` — «today is bold» (жирные только сегодня/выбранный); прямой причины нет |
| **расхождение:** справа от «Выезды сегодня» | — | «41 mi · 1 ч 50» не рисуется | — | — | — | причина: комментарий `PlanDay` «the miles and the road time of the day are not in the data» |
| **расхождение:** время в колонке и плашке | — | код «1:30» / «1:30 ▸ 2:30 PM», «8:30 ▸ 12:30 PM»; макет «13:30» / «13:30 ▸ 14:30», «8:30 ▸ 12:30» | — | — | — | причина: `zone.ts` `timeLabel` «en-US in every app language»; `timeLead` отрезает AM/PM у часа, `plateHalves` оставляет одно «PM» |
| **расхождение:** радиус карточки слота | — | `radius.card` 22, в макете `.ev` 18 | — | — | — | причина не записана |
| **расхождение:** форма плашки интервала | — | значок «›» 12 в слоте 8 между половинами; в макете 1-я половина — стрелка (`clip-path`, выступ 8) | — | — | — | причина не записана |
| **расхождение:** выезд «в пути» | — | у `en_route` справа плашка «В пути» (`info`), аватара нет; в макете (Sarah, штриховка) — аватар без плашки | — | — | — | причина: `planSlots.ts:quietStatuses` — «the rest (in work, done) keep their pill»; противоречие макету не записано |
| **расхождение:** слово статуса работы | — | «Идёт работа» (`st.working`), в макете «В работе» | — | — | — | причина не записана |
| **расхождение:** сводка проблем | — | плашка «N опаздывают · N пропущен» над слотами при ≥ 2 — в макете нет | — | — | — | причина: доку-комментарий `PlanDay` (audit 12 §2.3) |

---

### Шапка этих экранов (подробно) (вид, заголовок, подзаголовок, справа)

| Экран | Вид | Заголовок 30/600 | Строка над ним 13/600 `c.mut` | Свёрнуто (`mini`) | Слева | Справа |
|---|---|---|---|---|---|---|
| Главная | `root` (`OverviewScreen` → `Screen`) | `useGreeting()`: «Доброе утро / Добрый день / Добрый вечер, {имя}» по часам компании (`zone.ts:minuteIn`: < 12:00, < 18:00) | дата «пятница, 20 ноября» + `DemoPlate` в демо | «Сегодня, 20 нояб.» (`hdr.today`) | аватар 40 (инициалы `me`) с кольцом `acc` 1,5 → `/more` (только телефон) | [облако/`wifiOff` с числом очереди — только при очереди или без сети] · поиск · колокольчик (не мастер; точка 8 при непрочитанных) · `SyncBadge compact` · «＋» меню `fabItems("home", role)` |
| План | `root` (`CalendarScreen` → `Screen`) | месяц «Ноябрь» (с годом, если не текущий) — нажимается, «⌄», открывает `MonthPick` | `kickDay(date)` «Пт, 20 ноября» · `tn("px1.visitsN", визиты дня)` «6 выездов» + `DemoPlate` | «План» | аватар по умолчанию `Screen` → `/more` | `trailing` в большом блоке: [«Сегодня» `Button sm secondary`, если день ≠ сегодня] ‹ › `IconButton size="card"` 32 (шаг 7 дней, в «Месяц» — месяц); ряд: поиск · `sliders` (телефон/планшет; на 1280 — нет) · «＋» меню «Выезд или осмотр / Событие / Выходной» (только планировщик) |

Прилипает под свёрнутой шапкой у Плана: сегмент + пилюли (`tabs`, `tabKey={view}`).

---

### Тексты экранов «Главная и План (день)» (как пишет код)

- Время: `useI18n().time` → `zone.ts:timeLabel` — `Intl` `{hour:"numeric", minute:"2-digit"}` по часам компании, **en-US на всех языках**: «8:30 AM», «1:30 PM».
  - окна/плашки: `planSlots.ts:plateHalves` — «8:30–12:30 PM» (общее «PM» один раз), иначе «11:30 AM–1:30 PM»;
  - колонка часа и квадрат строки бригады: `planFeed.ts:timeLead().top` — «8:30», «1:30» (AM/PM отброшен);
  - линия «сейчас»: «8:20».
- Длительность: `translate.ts:durationText` — «45 мин», «4 ч», «1 ч 30 мин».
- Деньги: `moneyWhole` (`i18n/index.tsx`, `Intl en-US USD maximumFractionDigits 0`) — «$12,400», «$2,800»; минус «−» (U+2212).
- Даты:
  - Главная кикер — `formatDayKey(…, {weekday:"long", day:"numeric", month:"long"}, "ru-RU")` → «пятница, 20 ноября»;
  - Главная свёрнуто — «Сегодня, 20 нояб.»;
  - План кикер — `plan.tsx:kickDay` (`weekday short, day, month long`, первая буква заглавная) → «Пт, 20 ноября»;
  - заголовок дня не сегодня — `dayOf` = `zone.ts:dayKeyLabel` (`weekday short, month short, day`) → «пт, 20 нояб.»;
  - месяц — `useMonthHead` → «Ноябрь» / «Ноябрь 2027»;
  - пилюли — `formatDayKey({weekday:"short"})` с заглавной → «Пт»; столбцы «Получено» — «пт» или «1–7».
- Относительное время: `AttentionCards.tsx:startsIn` — «через 10 мин» / «через 1 ч» (только < 2 ч).
- Счётчик дня: `padStart(2,"0")` → «06».
- Проценты: `progressText` «3 из 5 · 60 %» (неразрывности нет, пробел перед «%»); воронка «{n}% от лидов» (без пробела).
- Склонение: `useI18n().tn(base, n)` → `translate.ts:plural` через `Intl.PluralRules` (запасной путь — правило ru one/few/many). Используются: `px1.payN` («1 оплата / 2 оплаты / 5 оплат»), `w2a.lateN` («1 опаздывает / 3 опаздывают»), `w2a.missedN` («1 пропущен / 2 пропущено»), `px1.visitsN` («1 выезд / 2 выезда / 6 выездов»). Без склонения: «Платежей: {n}» (`today.nPayments`), «{n} просроч.», «до {n} дн», «{m} мин ждёт», «Не назначено · {n}», «Без даты · {n}».


---

## Часть 2. Клиент (обзор) и Выезд (в работе)

Источник: worktree `design-2344`, код `apps/mobile/src/**`, макет `design/gorix-ds/GORIX-DS.md §12.12` (`#m-client`, `#m-visit`), токены `packages/design-tokens/src/index.ts`, тема `themes.dark`.

Числа токенов, на которые ссылаются таблицы:
- `font.size`: display 30 · title 22 · heading 17 · body 15 · caption 13 · micro 12 (вес по умолчанию у `T`: display 600, title/heading 700, body 500, caption 500, micro 600 — `ui/primitives.tsx`).
- `space` 1=4 · 2=8 · 3=12 · 4=16 · 8=32; `spaceHalf` hair 2 · tight 6; `rhythm` screen 16 · cardGap 8 · cardPad 16 · rowGap 12 · blockGap 20 · headGap 10.
- `radius` card 22 · inner 14 · pill 999; `component.figureRow` h 64 / icon 40 / iconRadius 13 / colW 64; `roundButton` header 40 · card 32 · quick 44; `button.phone` 40, `button.sm` 32, `button.glyph` 18; `checkList` dot 20 · row 34 · line 1; `chip.h` 24; `statusPill` icon 13 · padL 7 · padR 9; `dimOpacity` 0.45; `motion.pressScale` 0.95.
- Цвета dark: `surf` #303237 · `surf2` #3A3C42 · `surf3` #44464D · `ink` #EEEFF1 · `mut` #B3B6BE · `bg` #26282C · `acc` #E2C15E / `onAcc` #1C1A12 · `accText` #E2C15E · `off` #4A4D54 · `dash` #8C9098 · `track` rgba(255,255,255,.10) · `hl` rgba(255,255,255,.05); `status.info` fill #182A2E / text #86C9D4, `ok` #1C2E23 / #86D3A0, `warn` #33281C / #E8B67F.

Общие состояния взаимодействия (`ui/primitives.tsx` `Press`): нажатие — масштаб 0.95 (`motion.pressScale`, без анимации при Reduce Motion); `disabled` — непрозрачность 0.45 (`component.dimOpacity`). Строка `GroupRow` при нажатии — фон `surf2`; пилюля `ViewTabs` под курсором (web) — `surf2`.

---

### 1. Клиент — обзор

Маршрут: `app/client/[id].tsx` → `ClientObject` (`features/client/ClientCard.tsx`) на шаблоне `ObjectScreen` (`ui/templates/ObjectScreen.tsx`). Раздел из `?tab=` (`clientSectionOf`), «Обзор» — без параметра. Данные: `useClientFacts(c)` (`features/client/ClientSections.tsx`).

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `ObjectScreen` `header` → `ObjectHeader` (kind `object`): `title`=`c.name`, `avatar`=инициалы, `kindWord`=`t("client.card")` «Клиент», `meta`=`headTags(...).slice(0,1)` (первая метка, «VIP»), `status`={`chip.s`, «Активный» (`w2b.client.active`), icon `clock` для active, `onPress` → `StatusPicker` (офис)}, `details`=`ClientDetails`, `contacts`=`ClientContacts` (панель «⌄»), `labels.expand` «Контакты». Справа «＋» (`create`, офис) и «⋯» (`more`: Изменить · Статус · Метки · Люди). | Имя `display` 30/600 (fit до ×0.75); строка 1 «Клиент · VIP», строка 2 «◷ Активный» 13/500 (`objectHeadSub`, `HeadStatus`). | `ClientCard.tsx:ClientObject`; `features/clients:clientStatusChip, tagsOf, tagLabel, noLateCallsNow` | Нет меток → строка 1 только «Клиент»; не офис → нет «＋», статус не нажимается, «⋯» пустое. | — | нет |
| Быстрые действия «Позвонить · SMS · Маршрут · Почта · Замер» | `IconRow` (variant `row`) из `ObjectScreen.actions`; элементы `quick: IconRowItem[]` c `disabled` + `reason` | Круг 44 (`roundButton.quick`) на `surf` + верхний блик `hl` 1; иконка 20 `ink`; подпись `T micro w=medium` 12/500 `mut`, до 2 строк, ячейка ≤64 (`quickAction.labelW`); между кругом и подписью 8 (`iconRow.gap`); до: 4 от большого блока (`space[1]`), после: 16 до карточки «Сейчас» (`space[4]`); ширина ряда ≤ `layout.formMax` 560 | `ClientCard.tsx:quick` (`cleanPhone(c.phone)`, `mailtoHref(c.email)`, `r.properties[0]`, `fabItems("client")`+`canServe`) | Нет телефона → «Позвонить»/«SMS» disabled (0.45), подсказка VoiceOver «Телефона нет — добавьте в «Изменить»»; нет адреса → «Маршрут» disabled «Адреса нет»; нет почты → «Почта» disabled; нет права/обслуживания → «Замер» не рисуется (4 круга) | pressed 0.95 · disabled 0.45 | нет |
| Карточка «Сейчас» — заголовок + плашка | `NowCard` `bare`, `status`=`jobPill(...)`, `title`=`jobName(job)`, `onPress` → `/visit/<id>` (заголовок — отдельный `Press` `client-now-open`, т.к. внутри кнопка) | `Card`: `surf`, radius 22, padding 16 (`rhythm.cardPad`), gap 8, блик сверху 1; заголовок `T body w=semibold` 15/600 `ink`, 1 строка; `StatusPill` 24, иконка 13, слово 12/600 (`ok`: #1C2E23 / #86D3A0 «✓ Смета принята»; `info` «Идёт») | `ClientSections.tsx:ClientNowCard` (ветка `working`/`scheduled`); `nextStep.ts:clientNowOf` | `f.now == null`: есть шаг → `NowCard` с kicker «Сейчас» + «Работ пока нет» / «Ничего не идёт — всё спокойно»; архив → «В архиве…» + «Вернуть в активные»; нет шага и state new/archived/noService → карточки нет; иначе пустая строка `empty` 15/500 `mut`. Другие ветки: `overdue` (плашка bad, «$… · INV-…»), `waiting`/`draft` (смета), `lead` (лид). | — | нет |
| «Смета ✓ · задаток ✓ · работа  3 из 5 · 62 %» | `ProgressWords` (`NowCard.words`) | Подпись `T micro` 12/600 `mut` слева; значение `T body w=bold` 15/700 справа; между ними 10 (`space[2]+hair`); до: 8 (gap карточки) | `ClientSections.tsx:ClientNowCard.words` ← `nextStep.ts:jobChain`, `workProgress` | Нет пунктов чек-листа и выездов → только подпись без числа; нет сметы → цепочка без «Смета»; нет задатка → без «задаток» | — | нет |
| Тройка «Смета · Оплачено · Остаток» | `NumberTrio` `look="plain"` (`NowCard.trio`, `trioLook="plain"`) | Три колонки flex 1, gap 8 (`rhythm.cardGap`); слово `T micro` 12/600 `mut`, число `T title w=semibold` 22/600 `ink`, табличные цифры; до: 8 | `ClientSections.tsx:ClientNowCard.figures` ← `nextStep.ts:jobFigures` (`contractStatement`), `moneyWhole` | Не офис (`f.office=false`) или у работы нет суммы → тройки нет; без сметы первая метка «Договор» (`w2b.job.contract`) | — | нет |
| Главный шаг «Выставить счёт» + причина | `Button` variant `primary` (или `secondary` при `outline`, для «Вернуть в активные»), рядом `T caption` причина (`NowCard.main`, ветка «main без second/icon») | Кнопка 40 (`button.phone`), padding-x 16, капсула, 15/700 `onAcc` на `acc` #E2C15E; причина `T caption` 13/500 `mut`, ≤2 строк, flex 1; ряд: marginTop 4 + gap карточки 8 = 12 от тройки | `ClientCard.tsx:mainStep` ← `ClientSections.tsx:clientStepOf` ← `nextStep.ts:clientNextStep`, `clientMainStep`; причина «bill»: `px2.cv.billWhyDeposit` при оплаченном задатке, иначе `w2b.client.billWhy` | Варианты по цепочке: «Взять оплату» · «Выставить счёт» · «Отправить смету» · «Новая смета» · «Вернуть в активные» (outline) · «В путь» (мастер) · «Напомнить про смету» · «Сообщить время»; «не обслуживаем» → шага нет | pressed 0.95; disabled — не используется (`main.disabled` не задаётся) | **да — единственная** |
| Полоса разделов | `ViewTabs` `look="chips"` (`ObjectScreen.sections`, `sectionsLook="chips"`), липнет под строкой шапки | Пилюля ≥32 (`button.sm`), padding-x 12, gap внутри 4, между пилюлями 6 (`spaceHalf.tight`), зона касания 44; слово `T caption w=semibold` 13/600: выбрана — фон `ink`, текст `bg`; остальные — `surf`, текст `mut`; число 13/600 (`dash`, у выбранной `surf3`); до: 12 (gap колонки `Screen`, `space[3]`) | `ClientCard.tsx:sections` ← `nextStep.ts:clientSectionKeys(role, f.hasMoney, r.properties.length>1)` | «Счета» только при деньгах (`hasMoney`); «Объекты» только при ≥2 адресах; мастер: «Обзор · Выезды · (Объекты) · Журнал»; число не рисуется, если 0 | pressed 0.95; hover (web) `surf2` | нет (выбранная — светлая `ink`) |
| **расхождение:** полоса в макете «Обзор · Работы 2 · Сметы 1 · Счета 2 · Выезды 2», в коде для офиса «Обзор · Работы 2 · Сметы 1 · Счета 2 · Объекты 2 · Журнал» (демо-клиент c1 имеет 2 адреса) | | | | | | |
| ↳ причина | Записана в комментариях: `ClientCard.tsx` (шапка файла: «Обзор · Работы · Сметы · Счета · Объекты · Журнал… (the tech: «Обзор · Выезды · Объекты · Журнал»)») и `nextStep.ts:clientSectionKeys` («Объекты» only with two places or more); выезды живут внутри «Работы» (`ClientSections.tsx` шапка: «Работы» (the jobs with their visits…)). | | | | | |
| Закреплённая заметка (тёплая плашка) | `FigureRow` `tone="warn"`, `icon="key"`, `onPress` → раздел «Журнал» | Высота ≥64, radius 22, padding 10/12, gap 12; фон `status.warn.fill` #33281C; квадрат 40 r13 фон `track`, иконка 20 `warn.text`; заголовок `T body w=bold` 15/700 `warn.text`, 1 строка; строка `T micro` 12/600 тон warn; до: 12 от полосы, между плашками/строками 8 (`space[2]`) | `ClientSections.tsx:ClientOverview.pinned` (`db.notes`, `pinned`, subject customer); первая строка `n.body.split("\n")[0]`; строка `px2.cv.pinnedTeam` «закреплено · видят мастера» / `px2.cv.pinnedMine` | Нет закреплённых — блока нет | — | нет |
| Код ворот / доступ объекта | `FigureRow` `tone="warn"`, `icon="key"` | как выше | `ClientOverview.place` (`r.properties.find(accessNotes \|\| gateCode)`), `features/properties:canSeeGateCode` | Нет кода и заметок доступа → нет блока; нет права → «Код ворот откроется позже»-вариант (`proto.client.gateLater`) | — | нет |
| «Сегодня 8:30–12:30 / Bathroom remodel · Alex  ◷ Скоро» | `FigureRow` `icon="calendar"`, `status` (только сегодня), `onPress` → `/visit/<id>` | Как FigureRow: фон `surf`, квадрат `surf2`, иконка `ink`; заголовок 15/700, строка 12/600 `mut`; `StatusPill info` «Скоро»/«Идёт», либо статус выезда (`visitStatus`: опоздание/пропуск); gap 8 | `ClientSections.tsx:AheadRow`; список `ahead` = 2 ближайших открытых выезда с сегодняшнего дня (`isOpenVisit`, `dayOffsetOf`) | Нет предстоящих — блока нет; один пункт scope → строка = пункт; иначе «работа · мастер» (`memberName`, первое слово) | — | нет |
| «Завтра 9:00 / Final walkthrough…  Длит. 1 ч» | `FigureRow` `cols=[{label "Длит.", value duration(v.durationMin)}]` | Колонка: слово `T micro w=medium` 12/500 `mut`, значение `T body w=bold` 15/700, выравнивание вправо | `AheadRow` (`duration` = `durationText`) | — | — | нет |
| **расхождение:** длительность и прогресс демо: «1 ч 30 мин» вместо «1 ч» (v7 `durationMin: 90`), «0 из 4 · 0 %» вместо «3 из 5 · 62 %» (чек-листы v1/v7 не отмечены), текст плашки — полная первая строка заметки «Gate code 4512. Small dog in the backyard — call before entering.» (обрезка «…»), а не «Gate code 4512 · small dog» | — | — | `data/seed.ts` (v1, v7, n1) | — | — | — |
| ↳ причина | причина не записана (данные демо, не код) | | | | | |
| Плитки 2×2 | `StatGrid` + `StatTile` | плитка `statTile` h 112 / hSm 92; фигура 26/700 | `ClientOverview.tile` ← `nextStep.ts:clientTileKeys`, минус покрытые карточкой «Сейчас» (`covered`), фильтр `statShown` | Рисуется только при ≥2 непустых плитках; у демо c1 (офис) остаётся максимум «Контакт» → сетки нет, как в макете | — | нет (`accent` не задан) |
| Дубликаты | `ClientDupCards` (features) | — | `features/client/ClientDuplicates.tsx` | Нет подозрений — ничего | — | нет |
| «В работе» (прочие работы + задачи) | `GroupedList` (gap 20 `blockGap`) → `ListGroup` title «В работе» → `GroupRow` lead icon `wrench`/`check`, `value`=сумма (офис) | Заголовок группы `T heading` 17/700, до строк 10 (`headGap`); строка ≥56 (`listRow.h`), иконка в круге 36 `surf2`, заголовок 15/600, строка 13/500 `mut`, сумма 15/600; разделители с отступом 64 | `ClientOverview.nowJobs` (живые работы, кроме работы карточки), `openTasks.slice(0,2)`; `jobVisitLine` «выезд 1 из 2» | Пустая группа не рисуется (`groupRows`) | pressed `surf2` | нет |
| «Последнее общение» + «Все ›» | `ListGroup` title, `all` → «Журнал»; `GroupRow` lead icon по каналу | как выше; «Все ›» 13/600 `mut` | `useClientFacts.talks` ← `features/clients:clientHistory` (phone/sms/mail), 2 последних; время `useAgo` | Нет разговоров → группа не рисуется | — | нет |
| Модули | `ModulePlaces place="client"` | — | `modules/ModulePlaces` | Модуль не включён — ничего | — | нет |
| **расхождение:** ниже кадра макета код может показать «В работе», «Последнее общение», дубликаты, модули, плитки — макет их не рисует | | | | | | |
| ↳ причина | Записана в шапке `ClientSections.tsx` («Обзор» … «В работе» без работы карточки, «Последнее общение», «Закрыто»); в демо c1 эти группы пусты/скрыты | | | | | |
| **расхождение:** тройка цифр — 22/600 (`T title w=semibold`), в макете `.num3 b` 20/600 | | | | | | |
| ↳ причина | причина не записана (в `ui/figures.tsx` `NumberTrio` комментарий лишь констатирует «the figure 22») | | | | | |
| **расхождение:** причина шага: «задаток оплачен, остаток не выставлен» (`px2.cv.billWhyDeposit`), в макете «задаток оплачен, работа идёт»; шрифт причины 13/500 (`T caption`), в макете `.c12` 12/600 | | | | | | |
| ↳ причина | причина не записана | | | | | |
| **расхождение:** ритм карточки «Сейчас»: между заголовком, словами прогресса и тройкой — 8 (gap `Card`), в макете 12 и 12; ряд кнопки — 4+8 = 12, в макете 14; padding-x кнопки 16, в макете 18 | | | | | | |
| ↳ причина | причина не записана (у `NowCard` `big` есть свой ритм v2 макета 1, но для `bare` он не применяется) | | | | | |
| **расхождение:** быстрые действия: подпись 12/500 (`w="medium"`), в макете `.qa div` 12/600; между кругом и подписью 8, в макете 5 | | | | | | |
| ↳ причина | причина не записана | | | | | |
| **расхождение:** строки «цифры справа» — radius 22 (`radius.card`), в макете `.ln` 18; квадрат иконки тёплой плашки — `track` rgba(255,255,255,.10), в макете rgba(232,182,127,.16) | | | | | | |
| ↳ причина | причина не записана | | | | | |
| **расхождение:** отступ полоса → первая плашка ≈12 (gap колонки `Screen` `space[3]`), в макете 10 (`margin-top:10px`); имя клиента 30 (`display`), в макете инлайн `font-size:28px` | | | | | | |
| ↳ причина | причина не записана | | | | | |

Состояния экрана целиком (`app/client/[id].tsx`):
- Клиент не найден / не виден роли (`visibleClients`) → `Screen` «Клиенты» + `Empty icon="user"` «Ничего не найдено».
- Карточка слита в другую (`mergedTarget`) → `Empty` «Карточка слита» + кнопка «Открыть <имя>» (`Button` primary).
- Загрузка: отдельного состояния нет — данные из локального стора (`useStore`) синхронно.
- Ошибка: отдельного состояния нет; действия — через тост `useToast` с «Отменить» (`setCustomerStatus` → «Статус сохранён»).
- Без сети: экран работает из стора; на этом экране своей подсказки «Без сети…» нет (в отличие от выезда).

---

### 2. Выезд — в работе (`step: "working"`)

Маршрут: `app/visit/[id].tsx` `VisitScreen` на `ObjectScreen` без разделов (`sections={[]}`), карточка работы передана в слот `now`, ряд статуса — в `lead`, заголовок справа от черты — `sub`.

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `ObjectScreen` `header`={`title` «Выезд» (`visit.title`), `meta`=[клиент], `status`, `amount`}, `sub`={`line1`=`whoLine` (клиент / имя лида / дата), `line2`=«[дата ·] 8:30–12:30 · Alex[ · $X]»}; kindWord не задан; справа «＋» (`fabItems("visit")`: фото · смета · лид · расход) и «⋯» (Изменить чек-лист · Свой пункт · Клиента нет дома · Вернуться к работе · Отменить выезд, красный) | Название `display` 30/600; строка 1 15/600, строка 2 13 `mut` (строкой, без плашки) | `[id].tsx:header`, `headSub`; время `bare()` = `plateHalves(time(iso), …)[0]`; `visitEnd`, `memberName` | Весь день → «Весь день» (`plan5.allDay`); не сегодня → дата впереди; на шаге `signed` с долгом → сумма | — | нет |
| Ряд статуса «◷ Идёт · ⚿ Код 4512 · собака · ☎ ✉ ◎» | `RowView` gap 8, minHeight 44: `StatusPill`, `TonePill tone="warn" icon="key"` (`onPress` → шторка доступа), распорка, 3× `IconButton size="card"` | `StatusPill` 24, иконка 13, 12/600; «Идёт» = `info` #182A2E / #86C9D4; `TonePill` 24, `warn` #33281C / #E8B67F, 12/600, обрезка «…»; круглые 32 (`roundButton.card`) на `surf2`, иконка 18; до: 4 от большого блока | `[id].tsx:lead`; статус `features/visits:visitStatus` (на on_site/working принудительно «Идёт», `px2.cv.going`); слово доступа `accessWord` ← `property.gateCode` + `canSeeGateCode`, `property.accessNotes`, иначе первая строка закреплённой заметки клиента (visibility team) | Нет кода/заметок → без `TonePill`; код закрыт → «код откроется позже» (`proto.job.gateLater`); нет телефона → нет ☎, нет телефона и контакта → нет ✉; нет адреса → нет ◎ | pressed 0.95 | нет |
| Карточка работы — заголовок | `Card` (по умолчанию) → `Press` `visit-job` (→ `/job/<id>`) → `RowView` gap 12: `IconButton` icon `wrench` (`clipboard` для осмотра), колонка: `T heading`, `T caption` | Карточка `surf`, radius 22, padding 16, gap 8; круг 40 (`roundButton.header`) `surf2`, иконка 20; название 17/700, 1 строка; «работа · выезд 2 из 3» 13/500 `mut`; до: 16 от ряда статуса (`space[4]` колонки `top`) | Название `est?.title \|\| job?.title \|\| v.scope[0]`; строка `px2.cv.visitOf` ← `nth` из `db.visits` работы, сортировка по `start` | Нет работы → «Выезд», без строки «выезд N из M», заголовок не нажимается | pressed 0.95 | нет |
| «Работа  3 из 5 · 62 %» | `ProgressWords` | 12/600 `mut` / 15/700; до: 8 | `nextStep.ts:workProgress(jobVisits)` | Нет работы или нечего считать → блока нет | — | нет |
| Ячейка «Чек-лист выезда  2 из 5 · 40 %» + пункты | `ChecklistCard cell` (`features/VisitChecklist.tsx`) → `Card inner` → `ProgressWords` + `ItemRow quiet` (`DoneCircle look="list"`) + общая линия | Ячейка `surf2`, radius 14, padding 12, gap 8; ряд 34, круг 20: пустой — пунктир 1.5 `dash`, отмеченный — светлый круг с тёмной галкой 13; слово 15/500, отмеченное `mut`; линия 1 `off` через центры (только если все пункты типа check и их >1) | `v.checklist`, `itemDone`, `itemKind`; клик → `store.toggleCheck` | Пустой чек-лист → ячейки нет (только таймер в `Card inner`, если есть); `folded` (⌃) → пункты скрыты; во время подписи/правки/добавления пункта ячейки нет | DoneCircle disabled при `!canTick(role, v, …)` (0.45); pressed 0.95 | нет |
| Таймер «⌛ 1:58:12 с 8:34 ⌃» (низ ячейки) | `VisitTimer` → `TimerLine` с `action` (`IconButton size="card"` chevronUp/Down) | Над чертой `hairline` 1 `bd`, paddingTop 8; песочные часы 20 `ink`; время `T heading` 17/700 табличное; «с 8:34» `T caption` 13/500 `mut`; круг 32 | `[id].tsx:VisitTimer` (тик раз в секунду), `clockText(now − enRouteAt)`, «с …» = `px2.cv.since` + `bare(v.enRouteAt)` | Нет `v.enRouteAt` → таймера нет; нет пунктов → нет «⌃» | — | нет |
| Ряд кнопок «✓ Завершить · Фото · ▢» | `RowView` gap 8: `Button primary icon="check" full` (flex 1.15), `Button secondary icon="camera" full` (flex 1), `IconButton icon="note"` | Кнопки 40, капсула, 15/700, иконка 18; «Завершить» — `acc` #E2C15E / `onAcc`; «Фото» — `surf2` с текстом `accText` #E2C15E; квадрат-круг 40 `surf2`; до: 8 (gap карточки) | `[id].tsx:step` (ветка `working && !signing` → «Завершить», `proto.visit.finish`; `onPress` → подпись); «Фото» → шторка камеры; заметки → шторка `NotesBlock` | Нет работы и лида → без кнопки заметок; во время подписи шаг «Подпись клиента» disabled (через `ButtonPair`) | pressed 0.95; disabled 0.45 (шаг «Подпись», `visit-main-sign`) | **да — единственная** («Завершить»); «Фото» — нет (жёлтый текст `accText` на `surf2`, без заливки) |
| «Позиции · 7 / по смете EST-0004 ›» | `FigureRow icon="doc"`, `onPress` → `/job/<id>` | 64, radius 22, `surf`, квадрат 40 r13 `surf2`; 15/700 + 12/600 `mut`; «›» 20 `mut`; до: 12 (gap колонки `Screen`), между строками 8 | `nLines` = `est.lines.length` либо `features/jobLines:linesOf`; строка `px2.cv.byEstimate` при `est.number`, иначе «по работе» (`proto.visit.linesHint`) | Нет работы → блока `visit-facts` нет | pressed 0.95 | нет |
| «Материалы / ABC Supply · вчера  Сумма $884» | `FigureRow icon="invoice"`, `cols=[{ "Сумма", money }]` | колонка 12/500 `mut` + 15/700 | Последний расход работы `db.expenses` (по `at`); категория `exp.cat.*`; «вчера» — `useAgo`; сумма видна при `nav/roles:canSeeProfit` или своём расходе (`memberId === db.me`) | Нет расходов → строки нет; нет права → без колонки «Сумма», со «›» | pressed 0.95 | нет |
| Ниже кадра макета (порядок кода) | `ListGroup` «Что сделать» (`GroupRow` по `v.scope`), `SectionTitle`+`PhotoStrip` «Фото до» и «Фото после» (+ `StatusNote warn` «Фото после работы: ещё N»), `WhenWho` и `OfficeLocation` (офис), `TechLocation`, `ModulePlaces`, `NotesBlock`, `RelatedBlock line` | группы: заголовок 17/700, строки 56; между блоками 12 (`Screen`) | `[id].tsx` (тело `ObjectScreen.children`) | Пустые не рисуются | Фото, не принятые облаком → блок «photoUp.title» с «Повторить» | нет |
| **расхождение:** справа в шапке макет рисует камеру + «⋯», в коде «＋» (фото · смета · лид · расход) + «⋯»; фото выезда — кнопка «Фото» в карточке | | | | | | |
| ↳ причина | Записана: `ui/templates/ObjectScreen.tsx` (шапка файла: «＋» if something is made from the object and «⋯» on the right) | | | | | |
| **расхождение:** карточка работы — padding 16 (`rhythm.cardPad`), в макете 12; отступ ряд статуса → карточка 16 (`space[4]`), в макете 12; карточка → «Позиции» 12 (gap `Screen`), в макете 8 | | | | | | |
| ↳ причина | причина не записана | | | | | |
| **расхождение:** таймер считает от `enRouteAt` (выехал), а не от прибытия; в демо у выезда «в работе» (v4) нет `enRouteAt` → таймера и «⌃» нет | | | | | | |
| ↳ причина | Записана: `[id].tsx:VisitTimer` — «the time since the tech left (the one step time the visit keeps, `enRouteAt`)»; отсутствие в демо — данные `data/seed.ts` (v4 без `enRouteAt`) | | | | | |
| **расхождение:** в макете «Фото «до»» и «Фото «после»» — пункты чек-листа с кружками; в коде фото — отдельные ленты «Фото до» / «Фото после» ниже карточки; пункт типа photo рисуется иконкой-камерой + `PhotoStrip` и отключает общую линию | | | | | | |
| ↳ причина | причина не записана | | | | | |
| **расхождение:** демо не содержит выезда Sarah Mitchell «в работе»: v1 (Sarah, 8:30, Alex) — `scheduled`; «в работе» только v4 (Maria Gonzalez, Deep clean after move-out, 9:00–12:00, Ivan), у его сметы e3 нет номера и позиций → «Позиции · 0 / по работе», чек-лист 0 из 4, расход «Материалы / Home Depot · Сегодня / $412.60» | | | | | | |
| ↳ причина | причина не записана (данные демо) | | | | | |

Состояния экрана целиком:
- Выезда нет (удалён/отменён) → `Empty icon="alert"` «Ничего не найдено»; после отмены сперва шторка «Сообщить клиенту об отмене?» (`CancelNotifySheet`).
- Чужой выезд мастера (`canSeeVisit` = false) → `Empty` «Этот раздел для вашей роли закрыт».
- Загрузка: нет — локальный стор.
- Ошибка: действия через тосты с «Отменить» (`store.advanceVisit`, `addPhoto`, `removePhoto`); «Закрыть выезд» при изменившейся сумме → тост `visit.dueChanged`.
- Без сети: работает (шапка файла «Works offline»); тосты шагов заменяются на «Без сети. Сохранено, отправится позже» (`queuedHint` → `offline.queued`); фото — «Повторить» (`retryPhoto`).
- Перед «Начать»/«Подпись» при незаполненном — шторка `MissingSheet` «Заполнить / Пропустить» (предупреждение, не блок).

---

### Тексты экранов «Клиент (обзор) и Выезд (в работе)» (как пишет код)

- Деньги: `useI18n().money` = `i18n/translate.ts:moneyText` — US-формат «$3,420», с центами «$412.60», минус «−» (U+2212); `moneyWhole` — округление до доллара «$3,078» (тройка «Сейчас», плитки, цифры «Счета»).
- Время: `useI18n().time` = `features/zone.ts:timeLabel` — всегда en-US `{hour:"numeric", minute:"2-digit"}` → «8:30 AM» в любом языке; в строках обзора и шапке выезда AM/PM срезаются: `bareTime`/`bare()` через `features/planSlots.ts:plateHalves` → «8:30–12:30». `useWhen` (`ClientSections.tsx`) — «Сегодня 8:30 AM» / «Завтра …» / дата + время (с AM/PM: карточка мастера, «Работы», задачи).
- Дата: `useI18n().day` = `zone.ts:dayLabel(iso, "ru-RU")` `{weekday:"short", month:"short", day:"numeric"}` → «пт, 20 нояб.»; день-ключ «ГГГГ-ММ-ДД» без сдвига зоны.
- Относительное: `ClientSections.tsx:useAgo` — «Сегодня» / «Вчера» / «N дн. назад» (<7) / дата.
- Длительность: `useI18n().duration` = `translate.ts:durationText` — «45 мин», «4 ч», «1 ч 30 мин».
- Таймер: `[id].tsx:clockText` — «1:58:12» (часы без нуля, мин/сек 2 цифры).
- Проценты: `px2.cv.ofPct` «{n} из {m} · {p} %» (`Math.round`, неразрывности нет — обычный пробел перед %).
- Телефон: выводится как хранится («(626) 555-0142») — форматера нет; `features/contactLinks.ts:cleanPhone` только для `tel:`/набора; почта — `mailtoHref`.
- Знак для чисел/процентов прибыли: `translate.ts:signedText` («−»), только на выезде в итоге `paid/done`.
- Плюрализация: на обоих экранах помощники `tn`/`plural` **не используются**; счётные слова построены без склонений: «Закрытые · {n}», «Лиды · {n}», «Позиции · {n}», «выезд {n} из {m}», «{n} дн. назад», «пунктов: {n}», «Фото и файлы · {n}», «Просрочен {d} дн», «Фото до работы: ещё {n}», «Осталось обязательных: {n}», «{n} эт.».

### Демо-маршруты для скриншотов

- Клиент: `/client/c1` (Sarah Mitchell, «Клиент · VIP / ◷ Активный», карточка «Сейчас» Bathroom remodel, шаг «Выставить счёт»).
- Выезд «в работе»: `/visit/v4` (Maria Gonzalez · Deep clean after move-out · 9:00–12:00 · Ivan). Выезд Sarah `/visit/v1` — в демо `scheduled` (шаг «В пути»), не «в работе».


---

## Часть 3. Смета (редактор) и Деньги

Источник правды — код ветки `design-2344` (apps/mobile). Макет — `design/gorix-ds/GORIX-DS.md §12.12`, «Макеты 390 × 844, демо», `#m-estimate` (№5) и `#m-money` (№6).
Токены — `packages/design-tokens/src/index.ts`. Цвета ниже — тёмная тема `themes.dark` (`c.acc` #E2C15E, `c.onAcc` #1C1A12, `c.surf` #303237, `c.surf2` #3A3C42, `c.surf3` #44464D, `c.mut` #B3B6BE, `c.ink` #EEEFF1, `c.bd` rgba(255,255,255,.07), `c.hl` rgba(255,255,255,.05)).
Варианты текста `T` (`font.size` + `defaultWeight` в `src/ui/primitives.tsx`): `display` 30/600 · `title` 22/700 · `heading` 17/700 · `body` 15/500 · `button` 15/700 · `caption` 13/500 · `micro` 12/600 · `figure` 26/700 · `figureSm` 18/700; `input` (поле) 16.

Маршруты:
- редактор с демо-сметой: **`/estimate/new?id=e6`** (EST-0006, Linda Alvarez, 7 позиций; так открывают e2e `08-layouts.cjs`, `261-tech-direct-address.cjs`, `457-texts-trunc.cjs`). У e6 в `src/data/seed.ts` `status: "sent"`, поэтому в строке состояния будет «Отправлена · …», а не «Черновик» (см. расхождение Е1). Пустой новый редактор: `/estimate/new?customerId=c2&propertyId=p2` (35 спеков), из шаблона — `/estimate/new?pick=templates`.
- «Деньги»: **`/finance`** (`src/nav/sections.ts`: таб `finance`; техник вместо него попадает на `/estimates`; e2e `521-money-overview.cjs`).

---

### 1. Смета (редактор) — `src/app/estimate/new.tsx` (`EstimateBuilder`)

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (функция / поле стора, file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `Screen head={{kind:"editor"}}`, `title`, `subtitle`, `back`, `right=<MoreButton items={moreList}>` (`ui/templates/parts`), `hintKey="estimate-builder"` | Строка `component.header.bar` 52: «×» 40 (`HeaderClose`), заголовок `heading` 17/700, строка состояния `micro` 12/600 `mut`; «Демо» добавляется словом в строку состояния (`screenHeader.tsx` `HeaderBar`: `[state, demo.word].join(" · ")`). После шапки `marginBottom: space[3]` 12 (`surfaces.tsx` `Screen`) | Заголовок: `[t("ue.title"), existing.number]` → «Смета EST-0006»; новая — `ue.newTitle` «Новая смета»; шаблон — `est.tpl.editTitle`. Состояние: `[t(estimateStatusView(status).l), savedWord]`, где `savedWord = t("px3.est.saved",{time})` из `doc.savedAt ?? savedAt ?? sentAt` (сегодня — `time()`, иначе `day()`); новая — `proto.est.autosave` «Черновик сохраняется сам» | Без номера — «Смета»; без отметки сохранения — только статус | Загрузка (`!key \|\| !drafts.ready`): `Screen` с «Новая смета» и пустым телом. Нет доступа: `Empty icon="invoice"` «Этот раздел для вашей роли закрыт» (`mny.noAccess`, testID `no-access`) | нет |
| Выход из «Экрана для клиента» (только когда он включён) | `Button label=t("est.client.off") icon="eye" variant="secondary" size="sm"`, `alignSelf:flex-start` | `button.sm` 32, 15/700, фон `c.surf2`, текст `c.accText` | `clientScreen` (state) | не рисуется | — | нет |
| Предупреждение об отправленной смете (`status !== "draft"`) | `StatusNote tone="warn"` | значок `size.iconSm` 16 `c.status.warn.text`, текст `body` 15 тон warn | `existing.status`; текст `proto.est.sentNote` «Уже отправлена — после правок отправьте снова» | не рисуется у черновика/новой | — | нет |
| Продолженный черновик | `RowView` · `Icon "note" s=16` · `T v="caption" tone="mut" numberOfLines={1}` · `Button variant="ghost" size="sm"` | 13/500 `mut`; кнопка 32, без фона | `findDraft(drafts.list, ctx, …)` (`features/estimateDraft`); `proto.est.draftBack`, `est.draft.restart` «Начать заново» | не рисуется | «Начать заново» → `Sheet` с `Button variant="danger"` / `secondary` | нет |
| Карточка клиента | `FigureRow testID="est-client-card" title line avatar={{initials,name}} \| icon="user" tone={missing==="client"?"warn"} onPress` | Мин. высота `figureRow.h` 64, радиус `radius.card` 22, фон `c.surf`, верхний блик 1 `c.hl`, отступы 10/12 (`space[2]+spaceHalf.hair` / `space[3]`), промежуток 12; инициалы — круг `avatar.md` 36 на пастели `pastels[theme][pastelOf(name)]`, `caption` 13/700; имя `body` 15/700, строка `micro` 12/600 `mut`; «›» `iconMd` 20 `mut` | `db.customers` по `customerId`, `db.properties` по `propertyId`; строка `[property.address, property.city.split(",")[0]]` → «2207 Ocean Park Blvd, Santa Monica»; инициалы — локальная `initials()` | Нет клиента: заголовок «Выберите клиента» (`ue.pickClient`), значок `user` в квадрате 40 | Ошибка (сохранение без клиента): фон `c.status.warn.fill`, текст warn, под карточкой `FieldError` «Выберите клиента», прокрутка к блоку (`RevealOnTick`), `haptics.warning()` | нет |
| Подпись «Название» + поле | `Labeled label=t("proto.est.titleLabel")` (`features/fields.tsx`) → `TextField plate type="title" value onChangeText placeholder=t("ue.jobTitle")` | Подпись `caption` 13/500 `mut`, промежуток до поля `space[1]` 4. Поле: высота `field.phone` 44 (с 820 — `field.h` 40), радиус `radius.field` 12, фон `c.surf`, верхний блик `c.hl`, без рамки, отступ `space[3]` 12, текст 16/600 (`font.size.input`, `families.semibold`). До блока — промежуток колонки `space[3]` 12 | `title` (state; из `existing.title` / черновика / шаблона) | Плейсхолдер «Название работ (необязательно)» | — | нет |
| Варианты (только если `doc.options.length > 1`) | `OptionsCard` (`features/estimate/OptionsCard.tsx`) | — | `doc.options`, `optionTotals` | при одном варианте не рисуется | `locked={signed}` | нет |
| Заголовок «Позиции» + счётчик + 4 круглые кнопки | `RowView gap=space[2]`: `T v="heading"` · `CountPill n` (`ui/figures`) · распорка · `IconButton size="card" icon="ruler"` (каталог) · `MenuIcon icon="copy"` (`IconButton`+`Menu`: раздел, вариант, раскладка) · `IconButton size="card" icon="note"` (шаблон) · `IconButton size="card" icon="plus"` (новая позиция) | `marginTop: space[3]` 12 + промежуток колонки 12 = 24 до блока; после — 12. Заголовок 17/700. `CountPill`: высота `chip.h` 24, мин. ширина 28, отступ 8, радиус pill, фон `c.surf`, `caption` 13/700 tabular. Кнопки: `roundButton.card` 32, фон `c.surf2`, значок `button.glyph` 18 `c.ink`, зона нажатия 44 | `activeLines(option.lines).length` (`@octo/estimating-engine`); пункты меню — `layerItems` | 0 позиций — `CountPill` не рисуется; `MenuIcon` пропадает, если меню пустое | Подписанная смета (`signed`): кнопок нет | нет |
| Список позиций (карточка) | `Card style={{paddingVertical:0, paddingHorizontal:14, gap:0}}` → `SortableList quietLines` → `LineRow` (`features/estimate/LineRow.tsx`), между строками `Divider`; строки в разделе — `paddingLeft: space[4]` 16 | Радиус 22, фон `c.surf`, отступ слева/справа `space[3]+spaceHalf.hair` 14. Свёрнутая строка «Кратко» (`DEFAULT_ROW_VIEW`): мин. высота `size.rowMin` 48, отступ по вертикали `spaceHalf.tight` 6; название `body` 15/600 (переносится, без «…»); вторая строка `micro` 12/600 `mut`, 1 строка; сумма справа `body` 15/600 tabular. Разделитель — `hairlineWidth` `c.bd` | `option.lines` → `viewRows()` (`features/sectionLayout`); сумма — `totals.lineTotals` → `rowSum()` (`estimate/rowLine.ts` = `fmtUsd`); вторая строка — `rowQtyLine()`: `«120 sq ft × $1.50»`, при количестве 1 — «1 ea»; позиция по выбору клиента — с префиксом `px3.est.optional` «по желанию клиента · …» и сумма `mut` | 0 строк: внутри карточки `T v="body" tone="mut"` «Позиций пока нет» (`est.row.empty`, testID `est-empty`) | Ошибка (сохранение без строк): рамка карточки `c.status.bad.fill`, под ней `FieldError` «Добавьте хотя бы одну строку с названием» (`ue.empty`) + прокрутка. Скрытая строка: штриховка `c.track`, сумма $0.00, метка «скрыта». Метки-чипы: `StatusChip` warn «нет цены» / info / warn «проверить цену». Открытая строка: «˄ Свернуть» (`Button ghost sm`), поля, `Toggle`. Свайп (телефон) / удержание / долгое нажатие открывают действия | нет |
| Заголовок раздела (нет в демо e6) | `SectionHeader` (`features/estimate/SectionHeader.tsx`) | Мин. высота 48; название `body` 15/600 1 строка; «Позиций: {n}» `caption` 13 `mut`; сумма `body` 15/600 tabular | `sectionSubtotals(option, s)` → `money()` (без копеек, если сумма целая) | — | Переименование на месте; «Без раздела» — `caption` 13/600 `mut` | нет |
| Итоговая карточка (ниже сгиба, в макете не показана) | `Card` → `SumRow` ×3–4 (локальная функция `SumRow`), `Divider`; «Итого» (`T v="title"` + `T v="display"`) — только где нет закреплённой панели (820/1280); `CaWarn`; на широких экранах `TotalsBreakdown` | `Card`: радиус 22, отступ `rhythm.cardPad` 16, промежуток 8. `SumRow`: мин. высота `hitMin` 44, слева `body` 15/500 `mut`, справа `body` tabular + «›» 16 у нажимаемых | `totals.subtotal / discount / tax / deposit` (`@octo/estimating-engine` через `optionTotals`); `money()`; «Скидка» без скидки — «Добавить», налог — `${money(tax)} · 9.5%`, «Выкл.»; депозит — `% · $…`, «Нет» | — | Подписанная: строки не нажимаются. Нажатие → `Sheet` с `Segmented full`, `PctField`/`MoneyField`/`RatePctField`, `Toggle disabled={exempt\|\|signed}`, `Button secondary full` «Понятно» | нет |
| Заметка и условия | `NotesTerms` (`features/estimate/NotesTermsView.tsx`) | — | `doc.note`, `doc.terms` (`store.estimateTerms`), язык — `docLanguageFor` | — | `locked/signed` | нет |
| «Отправит офис» (у техника) | `T v="caption" tone="mut" numberOfLines={1}` | 13/500 `mut` | `canSeeClientLink(role)` = false; `est2.bar.officeSends` | не рисуется у офиса | Техник не на месте: `caption` «est.tech.notHere» + тост при сохранении | нет |
| Закреплённая нижняя панель | `Screen footer` → `MainStep placement="bar" main={step} total={total}` (`ui/mainStep.tsx`) → `TotalPart` + `Button variant="primary"` по словам | Карточка: мин. высота `figureRow.h` 64, радиус 22, фон `c.surf2`, блик `c.hl`, тень темы, отступы слева 16 / справа 12, снизу `rhythm.cardGap` 8 над нижней зоной, по бокам 16 (`rhythm.screen`). Слева: «Итого» `caption` 13/500 `mut` + `chevronDown/Up` 16 `mut`; сумма `title` 22/700 tabular; «налог $…» `micro` 12/600 `mut`. Кнопка: высота `button.phone` 40, отступ `space[4]` 16, радиус pill, фон `c.acc`, текст `button` 15/700 `c.onAcc`, рамка `c.accEdge` (в тёмной прозрачная) | `total.value = rowSum(totals.total)` → «$772.36»; `sub = t("px3.est.tax",{sum: rowSum(totals.tax)})` → «налог $14.52» (если налог > 0). `step`: строк нет → `ue.addItem` «Добавить позицию» (каталог или новая строка), иначе `proto.est.done` «Готово» → `save(false)` | Без налога — без «налог …» | Без строк: кнопка «Добавить позицию». Ошибка: кнопка всегда активна, нажатие показывает, чего не хватает. Без сети: тост «Без сети. Сохранено, отправится позже» (`offline.queued`), иначе «Смета сохранена: {name}»; в тосте «Отменить» (`store.undoTogether`). Повторное нажатие гасится `savingRef`. «Итого ˅» открывает `Sheet` «Итого $…» с `TotalsBreakdown panel`. С 820 панели нет — та же строка стоит под итоговой карточкой. Шаблон: панели нет, вместо неё `Button full disabled={!title.trim()}` «Сохранить шаблон» | **да — единственная** (кнопка «Готово» / «Добавить позицию»; `oneAccent` — комментарий над «Понятно» в шторке настроек) |
| **расхождение Е1:** демо-маршрут `/estimate/new?id=e6` показывает «Отправлена · сохранено Thu, Nov 19» и `StatusNote` warn сверху, а в макете «Черновик · сохранено 8:19». У e6 в seed `status: "sent"`, а `savedAt` нет, поэтому берётся `sentAt` (вчера) → `day()`; причина не записана | | | | | | |
| **расхождение Е2:** время «8:19 AM» (`timeLabel`, `TIME_OPTS` en-US), в макете «8:19»; причина: `zone.ts` `timeLabel` — «en-US in every app language», `i18n/index.tsx` — «Money and dates are always US formats» | | | | | | |
| **расхождение Е3:** у карточки клиента (`FigureRow`) радиус 22 (`radius.card`), у `.ln` в макете 18; от шапки до карточки 12, в макете 10; причина не записана | | | | | | |
| **расхождение Е4:** подпись «Название» — `caption` 13/500, отступ до поля 4; в макете `.c12` 12/600 и 6; причина не записана | | | | | | |
| **расхождение Е5:** текст поля-плашки 16/600 (`font.size.input`), отступ 12; в макете `.fld` 15/600 и 14. В комментарии к пропу `plate` в `controls.tsx` написано «its text 15/600» — код с ним не совпадает; причина не записана | | | | | | |
| **расхождение Е6:** над «Позиции» 24 (промежуток колонки 12 + `marginTop` 12), под ним 12; в макете `margin:18px 0 10px`; причина не записана | | | | | | |
| **расхождение Е7:** значки круглых кнопок `copy` (разделы и варианты) и `note` (шаблон); в макете `#i-layers` и `#i-book` (обе иконки есть в `extraIcons.ts`); причина не записана | | | | | | |
| **расхождение Е8:** название позиции переносится на несколько строк, строка ≥ 48 + 6·2; в макете `.it` высотой 52 с «…». Причина в комментарии `LineRow.tsx`: «the name wraps, never «…» (DS §4.3, #1427)» | | | | | | |
| **расхождение Е9:** «Итого» в панели — `caption` 13/500, у кнопки отступ 16; в макете `.dock .tx span` 12/600 и `padding:0 26px`; причина не записана | | | | | | |

Состояния интерактивных элементов (используются): `Press` — нажатие = масштаб `motion.pressScale` 0.95 за `motion.durPress` (не анимируется при «уменьшении движения»), `disabled` = прозрачность `component.dimOpacity` 0.45. `Button` с вариантами `primary` (панель), `secondary` (выход из экрана клиента, «Понятно», «Открыть каталог», налог), `ghost` (свернуть строку, «Начать заново», последняя ставка налога), `danger` (удалить черновик); размер `sm`; `full`; `disabled` только у «Сохранить шаблон». `IconButton size="card"` (32). `TextField plate` — у названия; `big` не используется. `Toggle disabled` (налог для клиента без налога / подписанной сметы). `Segmented full` (скидка, депозит). `StatusChip` warn/info на строках. `Sheet`, `PickerSheet`, `Menu` (`MenuIcon`, меню строки), `MoreButton` («⋯»: «Сохранить и отправить» у офиса, раскладка, «Подробно» `selected`, экран клиента `selected`).

---

### 2. Деньги — `src/app/finance.tsx` (`Finance`)

| Блок | Компонент `src/ui` и пропсы | Токены (размер, шрифт v/w = px/weight, цвет, отступ до/после) | Источник данных (функция / поле стора, file:function) | Если данных нет | Состояния (пусто · загрузка · ошибка · без сети) | Жёлтая заливка? |
|---|---|---|---|---|---|---|
| Шапка → см. §Шапка | `Screen head={{kind:"root", kicker: month}} title=t("nav.money")`, `headerIcons=[search, {icon:"sliders", onPress:setLists(true)}]`, `right=<CreateButton create onCreate>` | Строка `header.row` 48: аватар (`HeaderAvatar`, только телефон), круглые кнопки 40 (`roundButton.header`). Большой блок `header.big` 64: строка над заголовком `caption` 13/600 `mut` + плашка `DemoPlate`; заголовок `display` 30/600, трекинг −0.02 em | `month` = `formatDayKey(todayKey(), {month:"long"}, loc)` с заглавной буквы + год → «Ноябрь 2026» (комментарий: без «г.» из Intl). «＋»: `useMoneyCreate()` (`features/moneyTabs.tsx`) — «Новая смета», «Из шаблона…» (→ `/estimate/new?pick=templates`), + «Расход» для `canSeePayments` | — | Значок «sliders» → `Sheet` «Списки денег» со строками `ListRow` (Сметы `/estimates`, Счета `/invoice`, Оплаты `/payments`, Расходы `/money`; два последних — только при `canSeePayments`) | нет |
| Большие плитки (2 в ряд) | `StatGrid testID="money-tiles"` → `StatTile icon="dollar" accent label value sub onPress` («Должны · счета») + `StatTile icon="doc"` («Сметы открыты») | Ряд с промежутком `rhythm.cardGap` 8. Плитка: мин. высота `statTile.h` 112, отступ `space[3]` 12, радиус 22, промежуток 6; значок 15 в круге 28 (`statTile.icon`/`glyph`); подпись `micro` 12/600 (2 строки), число `figure` 26/700 −0.01 em (1 строка), подстрока `micro` 12 (1 строка). Жёлтая: фон `c.acc`, рамка и блик `c.accEdge`, текст `c.onAcc`, подписи `c.onAccMut` rgba(28,26,18,.78), круг `c.onAccTint`. Обычная: фон `c.surf`, блик `c.hl`, круг `c.surf2`, подписи `c.mut` | `moneyOverview(db, shownEst)` (`features/payments/overview.ts`): `o.owed` = сумма `invoiceBalance().owesCents` по живым счетам (`owedGroup !== "paid"`), `o.estimates` = открытые сметы (`estimateGroup !== "done"`, `estimateListAmount`). Видимые сметы — `canSeeEstimate()`. Число — `moneyWhole()`. Подстрока: `[tn("px3.money.overdue", n), tn("todayR.invN", n)]` → «! 1 просрочен · 2 счёта»; `[tn("px3.money.estN"), tn("px3.money.waitN")]` → «6 смет · 3 ждут ответа» | Плитка с «$0» не рисуется (`statShown` в `statTileLogic.ts`), остальные остаются на своих местах (пустые ячейки `flex:1`) | Нажатие: «Должны» → `/invoice`, «Сметы» → `/estimates`. Шрифт ≥ 1.35 → одна колонка (`statColumns`). Загрузки и ошибки нет (локальный стор); без сети — те же данные из кэша | «Должны · счета» — **да — единственная** (`accent`); «Сметы открыты» — нет |
| Малые плитки (3 в ряд) | `StatGrid cols={3} testID="money-tiles-small"` → `StatTile icon="chart"` «Сегодня» · `StatTile icon="invoice"` «Расходы, нед.» (только при `pay`) · `StatTile icon="wallet"` «Задатки» | От больших 8 (`cardGap`). Мин. высота `statTile.hSm` 92, отступ 10 (`space[3]-spaceHalf.hair`), число `figureSm` 18/700, подпись 12/600 `mut`, фон `c.surf` | `o.today` = `paymentsIn(db,"today")` (`features/moneyLists`); `o.expensesWeek` = `db.expenses` за неделю компании (`periodRange("week")`, `dayKeyIn`); `o.deposits` = платежи по счетам `kind==="deposit"` за месяц; везде `moneyWhole()` | «$0» — плитка не рисуется | Нажатие: «Сегодня» и «Задатки» → `/payments` (без `pay` не нажимаются), «Расходы» → `/money` | нет |
| «К оплате» | `ListGroup bare title=t("px3.money.toPay") all={{label:t("proto.money.all"), onPress:→/invoice}}` → до `SHOWN`=3 × `FigureRow icon="doc" title line cols=[Срок, Сумма] onPress` | От плиток `rhythm.blockGap` 20. Заголовок `heading` 17/700; «Все» `caption` 13/600 `mut` + `chevronRight` 12; от заголовка до строк `rhythm.headGap` 10; между строками 8. Строка: мин. высота 64, радиус 22, фон `c.surf`, отступы 10/12, квадрат 40 радиус 13 (`figureRow.icon`/`iconRadius`) на `c.surf2`, значок 20; имя 15/700, строка 12/600 `mut`; колонки: подпись `micro` 12 `mut`, значение `body` 15/700; ширина колонки «Срок» `figureRow.colW` 64; просрочка — тон `bad` (`c.status.bad.text` #F09A90), без заливки | `o.toPay` (сначала просроченные, потом по сроку). Имя — `db.customers` по `customerId` (иначе «—»); строка `[inv.number, jobTitle(jobId) ?? inv.title]` → «INV-0101 · Kitchen faucet»; «Срок» — `dueWord(dueIn)`: «−9 дн» / «сегодня» / «3 дн» (`w2m.due.*`); «Сумма» — `moneyWhole(owesCents)` | Нет живых счетов: `ListGroup` возвращает `null` — блок вместе с заголовком и «Все ›» пропадает | Нажатие строки → `/invoice/{id}`; «Все ›» → `/invoice` | нет |
| «Оплачены сегодня» (только при `canSeePayments`) | `ListGroup bare title=t("px3.money.paidToday") note={String(o.paidToday.length)}` → до 3 × `FigureRow icon="check" iconTone="ok" title line cols=[Способ, Сумма] onPress` | Как у «К оплате»; справа от заголовка число `caption` 13/600 `mut`; значок `c.status.ok.text` #86D3A0 | `o.paidToday` (платежи со счётом, `paymentsIn(db,"today")`); строка `[inv.number, t("pay."+method).toLowerCase(), time(x.at)]` → «INV-0104 · карта · 9:12 AM»; «Способ» — `t("pay."+method)` «Карта»; «Сумма» — `money(amountCents)` (с копейками, если они есть) | Нет оплат за сегодня: блок пропадает (`ListGroup` → `null`). В `note` общее число, даже если показано 3 | Нажатие → `/receipt/{id}` | нет |
| Панель вкладок | стандартная `Screen` (корень вкладки) | `tabBar.icon` 22, подпись 12, `size.tabbarH` 56 | `src/nav/sections.ts` | — | — | нет |
| **расхождение Д1:** второй значок шапки `sliders`, открывает шторку «Списки денег»; в макете `#i-filter` (иконка `filter` есть в `extraIcons.ts`). В комментарии к файлу описано только, что значок открывает списки («search · the lists · «＋»»), почему иконка другая — причина не записана | | | | | | |
| **расхождение Д2:** значки малых плиток `chart` («Сегодня») и `invoice` («Расходы, нед.»); в макете `#i-trend` и `#i-rcpt` (`trend` и `receipt` есть в `extraIcons.ts`); причина не записана | | | | | | |
| **расхождение Д3:** у строк `FigureRow` радиус 22 (`radius.card`); в макете `.ln` 18; причина не записана (тот же компонент, что в Е3) | | | | | | |
| **расхождение Д4:** вторая строка оплаты всегда «номер · способ · время» («… · 9:12 AM»); в макете у второй строки «INV-0105 · задаток» без времени, а время «9:12» без AM. Формат времени — en-US (см. Е2), «задаток» код не выводит; причина не записана | | | | | | |
| **расхождение Д5:** суммы «Оплачены сегодня» идут через `money()` (с копейками, когда они не нулевые), суммы «К оплате» и плиток — через `moneyWhole()`; в макете везде целые ($678, $342); причина не записана | | | | | | |

Состояния интерактивных элементов (используются): `StatTile` с `onPress` = `Press` (масштаб 0.95, роль `button`; `selected` здесь не задан, поэтому роль не `tab`); плитки без `onPress` (у ролей без `pay`) — простой `View`. `FigureRow` с `onPress` — `Press`, роль `button`. «Все ›» — `Press` с ролью `link`, `visibleHeight` 20 (зона нажатия 44). `CreateButton` (меню «＋»), `Sheet` + `ListRow` (списки). Состояний `disabled` на экране нет. `TextField` на экране нет.

---

### Тексты экранов «Смета (редактор) и Деньги» (как пишет код)

**Деньги — формат (`src/i18n/index.tsx`, `src/i18n/translate.ts`):**
- `moneyWhole(cents)` — `Intl.NumberFormat("en-US", USD, maximumFractionDigits: 0)` после `roundCents(dec(cents)/100)`: «$2,800»; минус — «−» (U+2212). Им выводятся все плитки и «Сумма» в «К оплате».
- `money(cents)` = `moneyText`: «$1,234», если сумма целая, иначе «$1,234.56»; минус «−». Им выводятся «Оплачены сегодня» в «Деньгах», а в смете — итоговая карточка, суммы разделов, шторки, заголовок шторки «Итого $…».
- `rowSum` = `fmtUsd` (`packages/estimating-engine/src/decimal.ts`): всегда с копейками, «$150.00», «$1,234.56», минус «−». Им выводятся сумма строки сметы, вторая строка («× $1.50»), «Итого» и «налог $14.52» в панели.
- `time(iso)` = `timeLabel` — часы компании (`getZone()`), en-US «8:19 AM» на любом языке приложения. `day(iso)` = `dayLabel` — «Thu, Nov 19» (`weekday short, month short, day numeric`, локаль языка приложения). Месяц в шапке «Деньги» — `formatDayKey(todayKey(), {month:"long"}, loc)` с заглавной буквы + `todayKey().slice(0,4)` («Ноябрь 2026»).
- Срок: `dueWord()` → `w2m.due.late` «−{d} дн» (U+2212), `w2m.due.today` «сегодня», `w2m.due.in` «{d} дн».
- Обрезка «…» (`numberOfLines={1}`): строка состояния и заголовок шапки, имя и вторая строка `FigureRow`, значения колонок, число и подстрока `StatTile` (подпись — до 2 строк), заголовок блока `ListGroup`, вторая строка позиции сметы, подсказка о черновике, «Итого»/сумма/налог в панели. **Без обрезки:** название позиции сметы (переносится, DS §4.3, #1427).

**Склонение (`tn` → `plural()` в `translate.ts`):** ключ `base.{one|few|many|other}` по `Intl.PluralRules` языка (если их нет — своё правило для ru). Ключи «Денег»: `px3.money.overdue` («! 1 просрочен / ! 2 просрочены / ! 5 просрочено»), `todayR.invN` («1 счёт / 2 счёта / 5 счетов»), `px3.money.estN` («1 смета / 2 сметы / 6 смет»), `px3.money.waitN` («1 ждёт ответа / 3 ждут ответа»). В редакторе сметы `tn` не используется: числа без склонения — «Вариантов: {n}» (`est.tpl.options`), «Позиций: {n}» (`est.sec.count`), счётчик `CountPill`.


---

## Шапка

Шапка одна на все экраны: `ui/templates/screenHeader.tsx` и `headerMath.ts`. Все её числа, четыре вида (`root`, `object`, `editor`, `sheet`), порядок, в котором части исчезают при прокрутке, и «⌄» у Клиента записаны в **GORIX-DS.md §12.13**. Здесь — что каждый экран передаёт в шапку.

| Экран | Вид | Заголовок | Строка 13/600 над заголовком или под ним | Свёрнуто | Справа |
|---|---|---|---|---|---|
| Главная | `root` | приветствие по часам компании (`useGreeting`): «Добрый день, Alex» | «пятница, 20 ноября» + `DemoPlate` | «Сегодня, 20 нояб.» | поиск · колокольчик (точка 8) · «＋» |
| План | `root` | «Ноябрь ⌄» (`titlePress` → `MonthPick`) | «Пт, 20 ноября · 6 выездов» | «План» | ‹ › 32 (`MonthArrows`), «Сегодня», если выбран другой день; поиск · `sliders` · «＋» |
| Клиент | `object` | имя 30/600 + «⌄» (панель `ClientContacts`) | «Клиент · VIP» 15/600 и `HeadStatus` 13/500 | «← Sarah Mitchell ⌄ · ⋯» | «＋» · «⋯» |
| Выезд | `object` | имя клиента | «Выезд · …» и статус `HeadStatus` | «← имя · ⋯» | «＋» · «⋯» (в макете камера — см. расхождения Выезда) |
| Смета | `editor` | 17/700 по центру | состояние 12/600 «Черновик · сохранено 8:19 · Демо» | не сворачивается | «⋯» |
| Деньги | `root` | «Деньги» | «Ноябрь 2026» | «Деньги» | `sliders` (в макете `filter`) · «＋» |

Высоты: развёрнута 156 (у Клиента 236 — с быстрыми действиями), свёрнута 96 (DS §12.13). Визуальный сторож снимает шапку развёрнутой на всех экранах, а у Главной и Клиента — ещё и свёрнутой (прокрутка 320).

---

## Правила текста

Это правила для всех экранов, не только для шести. В скобках — функция, которая так пишет. Свой формат в экране не собирать: нужного формата нет — сначала функция в `src/i18n` и её тест.

**Время** (правило 7: формат США)
- Время суток всегда en-US на любом языке приложения, по часам компании (`zone.ts:timeLabel`, `useI18n().time`): «8:30 AM», «1:30 PM». В макете v2 время 24-часовое («13:30»). Это расхождение макета с правилом 7: верно правило, макет перерисовать.
- Промежуток — через «–» (U+2013) без пробелов. Если обе части до полудня или обе после, «AM» или «PM» пишется один раз: «8:30–12:30 PM». Иначе — у каждой части: «11:30 AM–1:30 PM» (`planSlots.ts:plateHalves`).
- Голые часы без AM/PM — только там, где рядом стоит столбец часов или плашка промежутка: колонка часа Плана «8:30», квадрат строки бригады, плашка в обзоре Клиента (`planFeed.ts:timeLead`, `bareTime`).
- Длительность — «45 мин», «4 ч», «1 ч 30 мин» (`translate.ts:durationText`). Таймер выезда — «1:58:12»: часы без нуля впереди, минуты и секунды двумя цифрами (`clockText`).
- Относительное время — «через 10 мин», «через 1 ч» (только меньше 2 ч, `startsIn`) и «Сегодня», «Вчера», «N дн. назад» (меньше 7 дней, `useAgo`). Дальше — дата.

**Даты** (по часам компании, ключ дня «ГГГГ-ММ-ДД» без сдвига зоны)
- Короткая — «пт, 20 нояб.» (`zone.ts:dayLabel`, `useI18n().day`).
- Строка над заголовком Главной — «пятница, 20 ноября». Плана — «Пт, 20 ноября». Свёрнутая шапка Главной — «Сегодня, 20 нояб.».
- Месяц — «Ноябрь» (текущий год) или «Ноябрь 2027» (`useMonthHead`). Шапка «Денег» — «Ноябрь 2026».
- Ввод даты в поле — MM/DD/YYYY (`inputFormat.ts:formatDateUS`).
- Срок счёта — «−9 дн» (минус U+2212), «сегодня», «через 3 дн» (`dueWord`).

**Деньги** (целые центы, считает `@octo/estimating-engine`, правило 8)
- Плитки, сводки и тройки цифр — **целыми долларами**: «$12,400» (`moneyWhole`).
- Суммы документов и оплат — «$1,234», если сумма целая, и «$1,234.56» с центами, если нет (`money` → `translate.ts:moneyText`).
- Строки сметы, «Итого» и налог в панели сметы — **всегда с центами**: «$150.00» (`fmtUsd`).
- Минус — «−» (U+2212), не дефис. Ноль на плитке не рисуется: плитки с нулём нет (`statShown`).
- Проценты — «62 %» с пробелом. «3 из 5 · 62 %» (`progressText`, `px2.cv.ofPct`). Исключение (долг): воронка «{n}% от лидов» без пробела.
- Телефон США — «(626) 555-0142» (`inputFormat.ts:formatPhoneUS` при вводе; выводится как хранится).

**Обрезка и перенос**
- По умолчанию строка детали — одна, конец обрезается «…» (`numberOfLines={1}`). Так обрезаются имя и вторая строка `FigureRow`, значения колонок, число и подпись `StatTile`, заголовок `ListGroup`, строка состояния и заголовок шапки, `TonePill`.
- Переносятся, а не обрезаются:
  - название позиции сметы (DS §4.3, #1427);
  - вторая строка `TimeSlot` — 2 строки («Bathroom remodel: vanity, toilet, tile · Alex» не режется, аудит 12 §2.1); с `oneLine` — одна;
  - слово плитки `StatTile` — до 2 строк;
  - заголовок `NowCard` — до 2 строк;
  - причина шага рядом с кнопкой — до 2 строк.
- Крупный заголовок шапки 30 не переносится и сразу не обрезается: `FitTitle` сжимает его до 0,75 (22,5), и только дальше ставится «…» (DS §12.13).
- Обрезанный текст целиком слышит VoiceOver (`accessibilityLabel` у детали). Где обрезанное важно — нажатие открывает целиком (`TonePill onPress` → шторка с заметкой).

**Склонение**
- Число со словом — только через `useI18n().tn(base, n)` (`translate.ts:plural`, `Intl.PluralRules` языка; ключи `base.one|few|many|other`). Например: «1 оплата / 2 оплаты / 5 оплат» (`px1.payN`), «1 выезд / 6 выездов» (`px1.visitsN`), «1 счёт / 5 счетов» (`todayR.invN`), «2 просрочены» (`px3.money.overdue`).
- Где склонить нельзя, число стоит после двоеточия или точки: «Позиций: 7», «Фото и файлы · 3», «Лиды · 4». Так нельзя писать «7 позиций» без `tn`.
- Долг, по тексту агентов-сверщиков 21.11: «{n} просроч.», «до {n} дн», «{m} мин ждёт» на Главной, «{n} дн. назад» у Клиента — сокращения без склонения. Записаны как есть, переводить на `tn` отдельной задачей.

---

## Визуальный сторож

- Запуск (из корня): `npm run check:visual`. Он собирает сайт (`expo export`), отдаёт его на порту 8095 и снимает 16 кадров: 6 экранов × 2 темы, плюс Главная и Клиент прокрученными. Каждый кадр сверяется с эталоном `apps/mobile/e2e/visual/ref/<экран>-<тема>[-scrolled].png`.
- Быстрее, если сайт уже собран: `cd apps/mobile && node e2e/visual/visual.cjs --no-build [home client …]`.
- Отчёт с картинками «эталон · сейчас · разница» — `apps/mobile/e2e/visual/out/report.html`. На картинке разницы изменённые пиксели красные.
- Порог: пиксель считается изменённым, если один из каналов сдвинулся больше чем на 24 из 255. Кадр красный, если изменённых больше 0,5 %. Сдвиг кнопки на 4 pt даёт 4–10 % — сторож его видит.
- Одинаковый вход каждый раз:
  - окно 390 × 844, масштаб 1, en-US, зона Los Angeles;
  - часы на 20.11.2026 12:00 по LA (`VISUAL_NOW`); демо засевается от «сегодня», поэтому данные тоже одни и те же;
  - демо-компания, язык ru, роль директор;
  - движение уменьшено, CSS-анимации, переходы и курсор выключены;
  - перед снимком дожидается загрузки шрифтов.
- Маршруты:
  - `/today`, `/plan` (вид «День»), `/finance`;
  - `/client/c1` (Sarah Mitchell);
  - `/visit/v4` — единственный выезд «в работе» в демо (Maria Gonzalez). Выезд Sarah `/visit/v1` в демо запланирован.
  - `/estimate/new?id=e6` (EST-0006, у неё статус «Отправлена»).
  Поэтому данные на снимках местами не совпадают с макетом. Это записано в расхождениях экранов.
- Когда обновлять эталон — `docs/ai/CHECKS.md` §11.

---

## Что ещё не записано

1. **Ширины 820 и 1280.** Макетов v2 для планшета и десктопа нет. Экраны там собраны по правилам DS §12.10 (планшет) и §12.8 (маршрут → шаблон), без утверждённой картинки. Таблиц для 820/1280 и эталонов сторожа тоже нет. Ждём макеты v2 820/1280, потом таблицы и эталоны.
2. **Значки.** Часть значков в коде не та, что в макете: смета — `copy`/`note` вместо `layers`/`book`, «Деньги» — `sliders` вместо `filter`, `chart`/`invoice` вместо `trend`/`receipt`, у Выезда «＋» вместо камеры. Сам набор значков (сетка, толщина линии) ждёт выбора основателя (DS §18.1). Пока выбора нет, значки макета не переносим и расхождения не закрываем.
3. **Время в макете 24-часовое**, в приложении — формат США (правило 7). Макет нужно перерисовать, а не код.
4. **Демо-данные не совпадают с макетом.** Нет выезда Sarah «в работе», нет черновика сметы, другой прогресс и тексты. Эталоны сторожа сняты с демо как оно есть. Если основатель захочет «точно как на картинке», нужна правка сида (зона данных, `src/data/seed.ts`, общий файл).
5. **Остальные экраны.** Таблицы есть только у шести экранов с макетами. Остальные (Работа, Счёт, Лид, списки, настройки) описаны шаблонами DS §12.3 без поблочной таблицы. Каждому новому макету — своя таблица здесь.
6. **Загрузка и ошибка на экранах.** Экраны читают локальный стор, и состояний «загружается» и «ошибка загрузки» у них нет. Скелетоны (DS §13 «Загрузка списка», Н-49) и «Повторить» не сделаны. Когда появятся, записать их в столбец «Состояния».
7. **Сторож в CI не включён.** Почему и что нужно — `docs/ai/CHECKS.md` §11.
8. **Движение шапки между кадрами** записано числами в DS §12.13, но сторож снимает только концы: развёрнута и свёрнута. Промежуточные кадры проверяет `headerMath.test.ts`.
9. **Расхождения без записанной причины** (по таблицам выше их около 30) ждут решения руководителя: исправить код или записать причину. Отдельной задачей на каждый экран.
