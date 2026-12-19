# Шаблон карточки и одна форма — решение основателя 18.12.2026

Статус: действует · 18.12.2026 · #4692, #4694.

Основатель: «Хорошо, давай переделывать вот так.» · «Да, мастер может принимать оплату.» Задачи: #4692 (карточка), #4694 (одна форма, статусы ярче). Снимки: screens-1.png, screens-2.png, parts.png, statusy.png. Опись капсул и кругов: INVENTORY-shapes.md.

Дополнение: мастер на объекте принимает оплату — видит долг и «Collect $X» у работы и счёта; прибыль и общие суммы клиента — нет. Нижняя панель приложения на экране списка (screens-2, экран 8) нарисована для примера — остаётся наша.

# GoRix — итоговый шаблон (после design- и crm-ревью), для отрисовки

UI language in mockups: ENGLISH only (no Russian inside phones). Captions above phones: Russian, plain, ≤2 lines.
Canvas 390×844 per phone. Tokens: dark bg #26282C, surf #303237, surf2 #3A3C42, line #3B3E44, text #EEEFF1, muted #A9ACB3; light bg #D6D7D1, surf #E3E4DE, surf2 #CDCEC8, line #C4C5BF, text #17181B, muted #42454B. One yellow main button #E2C15E, text #1C1A12. Icons: line SVG 1.8 stroke (no unicode glyphs, no emoji). No gradients, glow, decorative chips.

## Shape (role-based radius)
- Buttons, fields, search, icon buttons, stepper, toast, bottom-bar buttons (40–52 high): radius 12.
- Chips/filters, view tabs, segmented inner, status badge (≤36 high): radius 8. Filter row: all items 36 high, 44 tap zone.
- Tiny (checkbox 22): 6. Cards and list groups: 16. Sheet: 24 top corners.
- Round only: avatar, status dot, unread count badge, radio, checklist done circle, iOS switch 51×31 (our yellow on-tint).
- Same radius regardless of where a control sits (screen, sheet, card).

## Status colours (bright)
Icon/dot/fill colour — dark: ok #32D74B, info #4FA3FF, warn #FF9F0A, bad #FF6961; light: ok #006B2C, info #0046F0, warn #934300, bad #C00012.
Badge fill: dark ~22 % of colour, light ~15 %. WORD colour inside a filled badge = separate on-token, tuned so contrast ≥ 4.5:1 against the composited fill (dark: lighter tint of the hue; light: darker shade; light bad ≤ #B00010). Plain status word in rows (no fill) must be ≥ 4.5:1 on surf. Compute and print the contrast values in a small table on the sheet.

## Card template (lead, client, estimate, job, invoice)
- Nav: ‹ Back · Edit · ⋯ (44 zones). Edit only here.
- Kicker: object number (LEA-0001 / EST-0042 · client name / JOB-0107 / INV-0019), 13/600 muted, not caps.
- Title: name (lead/client) or job name (estimate/job/invoice) 28/700 + ⌄. Tapping the whole name zone opens the ⌄ sheet.
- Status: filled badge (icon + word + ⌄, radius 8) — opens status menu over content. Then a short muted line (source · time / amount · "opened 2× · 3 days ago").
- No address row, no phone on the card.
- Tabs at top (pills radius 8, edge fade): lead Overview · Chat · Estimates · Files (Tasks moved into Overview as "Next task"); client Overview · Jobs · Estimates · Invoices · Files; estimate segmented Lines · Activity · Files; job Overview · Checklist · Photos · Files; invoice segmented Lines · Payments · Activity. Counter only for unread (badge).
- Bottom action bar (app tab bar hidden on cards): one-line hint above; Call · Text · Route (icon+label, 52 high, ~60 wide) + yellow main (flex). Main label: verb + first name only if it fits, else verb.
- Route: several addresses → asks which; no address → greyed, tap = "Add address".
- ⌄ sheet over content (dim behind): Contacts (each number own Text + Call buttons), Addresses (each own Route), Related (only objects without own tab: measurement, parent client/lead), Details (source, owner). No Edit in the sheet.

## Main button by status (real statuses)
Lead: new → Book visit (hint "Waiting 4 min · first 15 min decide"); replied → Book visit; booked (not visit day) → Create estimate; booked on visit day → On my way → Start measurement → Create estimate; estimate_sent → Remind <name>; won → Schedule job; lost/declined → none (Reopen in ⋯).
Estimate: draft → Send; sent → Remind <name> (line shows "opened 2× · 3 days ago"); awaiting_countersign → Sign; approved → deposit required & unpaid → Collect $248, else Schedule job; declined → Revise.
Job: unscheduled → Schedule; visit today → On my way → Arrived → Start; in_progress → Finish visit (tech) / Mark done (owner); done → Create invoice (or Collect $X if invoice exists). Overview: access notes pinned (gate code, pets), next visit, crew, checklist N/M.
Invoice: balance > 0 → Collect $X; overdue → Remind <name>; paid → none (Send receipt in ⋯); void → none.
Client: visit in next 2 h → On my way; else debt → Collect $X; else New estimate. Debt/lifetime/profit never shown to a tech.
Status menu: all statuses can be set by hand (nothing removed); Lost/Declined ask a reason; every manual change → 5 s "Undo" toast. Main button is the fast path forward.

## Screens to draw (each 390 wide)
1 Lead new — dark. 2 Lead ⌄ sheet open — dark. 3 Lead status menu open over content — dark. 4 Estimate sent — dark. 5 Job, visit today ("On my way") — dark. 6 Invoice overdue — dark. 7 Client — dark. 8 Leads list with filter row + search — dark. 9 Lead new — light. 10 Estimate sent — light.
Plus a small component strip (dark + light): buttons, icon button, field, chips, tabs, segmented, status badges ×4, switch, checkbox, radio, stepper, with the contrast table.

## Вёрстка шаблона (размеры с макета, 390 pt; основатель 18.12: «чтобы все это было сделано так, как ты мне прислал на скриншотах»)
Источник размеров — `source/final.html` + `source/style.css` (макет, по которому сняты screens-1/2). Шрифт — Inter (основатель 18.12: «Перейти на Inter»; было Manrope). Каждое число ниже — через токены `space` / `size` / `font`; нет токена — сначала токен.
- Поля экрана 16; между группами 12; заголовок группы 13/600 `mut`, отступы 14 сверху и 6 снизу, не капсом.
- Навигация 44: «‹ Назад» слева, справа «Edit» и «⋯», зоны 44×44.
- Номер объекта 13/600 `mut`, отступ сверху 4. Название 28/700, высота строки ≥ 44, «⌄» 22 `mut` через 6. Строка статуса ≥ 44: бейдж 32 (r 8, отступы 8/6, значок 16, слово 14/600, «⌄» 14) + через 8 короткая строка 13 `mut`.
- Вкладки: пилюли 36 (r 8, отступы 12, 14/500, активная `surf2` 600), шаг 6, затухание у края; счётчик непрочитанных 18 (круг, обратные цвета). Переключатель 44 (r 12, отступ 4; сегменты 36, r 8).
- Группа строк: `surf`, r 16; строка ≥ 48 (в шторке ≥ 56), отступы 9/14, разделитель 1 `line`; значок строки 36 (r 10, `surf2`); цифры табличные.
- Нижняя панель: `surf`, верхняя линия 1, отступы 8 / 16 / 30 (под домашней полоской); подсказка 13 `mut` по центру, значок 15, отступ 8; кнопки 52: три по 60 (r 12, `surf2`, значок 20 + подпись 12/500, шаг 8) и главная — остаток, r 12, 16/700.
- Шторка «⌄»: верх 96 от края, r 24, ручка 36×5; заголовок 22/700 и кнопка «✕» 44; у строк контакта кнопки 44×44 (r 12).
- Меню статуса: поверх, r 16, `surf2`, строки 44, тень; внизу «можно вернуть 5 с».
- Тост: 48, r 12, «Undo» зона 44, над нижней панелью.
- Список: заголовок 32/700, высота 56, «＋» 44 (r 12, жёлтая); поиск 44 (r 12); строка фильтров 36 (r 8, рамка 1), кнопка фильтра 36; строка списка — аватар 40, имя 600, справа время 13 и цветное слово статуса 13/600.
- **Проверка:** снимки приложения 390×844 (тёмная, светлая) накладываются на screens-1/2 из этой папки; расхождение отступа, высоты или радиуса больше 2 pt — правка, не «примерно так».
