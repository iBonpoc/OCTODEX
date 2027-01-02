# Замер: один путь целиком

Gutters → «Замеры» → карточка замера → вкладки → всё, что открывает каждая кнопка. Веб-сборка демо (`apps/mobile/dist`), роль директор, язык ru.

- Обзорные листы: `sheet.png` (390 тёмная), `sheet-light.png` (390 светлая), `sheet-820.png` (820 тёмная).
- Кадры: `390-dark/`, `390-light/`, `820-dark/` (`NN-<шаг>-before|after[-scrollK].png`), рядом `data.json` (кнопка, адрес, заголовок).
- Повтор: `node docs/audit/all-screens/path-measurement.cjs [390-dark 390-light 820-dark]`.
- Красная рамка на кадре «до» нарисована скриптом, в приложении её нет.
- Данные: замер `gm-demo-1` клиента Sarah Mitchell (1420 Oak Grove Ave), дом обведён по фото, одно фото объекта, смета из замера (черновик). Номер `EST-0007` вписан скриптом: у демо-черновика номера нет, и тогда на карточке стоит «Прикреплено к смете» и «Смета» без номера.

## Таблица (номера и файлы — 390 тёмная; 390 светлая нумеруется так же)

«+NN» — дополнительные кадры после прокрутки. В колонке 820 — номер кадра «после» в `820-dark/`.

| № до → после | Какая кнопка нажата | Куда ведёт (адрес) | Снимки | Что видно | № на 820 |
|---|---|---|---|---|---|
| 01 → 02 | нижняя вкладка «Gutters» | список «Замеры» `/module/gutters/list` | 01-tab-gutters-before.png → 02-tab-gutters-after.png | экран; Gutters | 02 |
| 03 → 04 (+05) | карточка замера в списке | карточка замера `/module/gutters/view?m=gm-demo-1` | 03-list-card-before.png → 04-list-card-after.png | экран; Sarah Mitchell | 04 |
| 06 → 07 | «?» у имени | окно «Sarah Mitchell» `/module/gutters/view?m=gm-demo-1` | 06-help-before.png → 07-help-after.png | окно; Sarah Mitchell | 06 |
| 08 → 09 | адрес под именем | Google Maps (новая вкладка) `maps` | 08-address-before.png → 09-address-after.png | экран; Sarah Mitchell | 08 |
| 10 → 11 | кнопка маршрута справа от адреса | Google Maps (новая вкладка) `maps` | 10-route-before.png → 11-route-after.png | экран; Sarah Mitchell | 10 |
| 12 → 13 | «Открыть смету» (Сейчас) | редактор сметы EST-0007 `/estimate/new?id=<id>` | 12-open-estimate-before.png → 13-open-estimate-after.png | экран; Смета EST-0007 | 12 |
| 14 → 15 | «×» в открывшейся смете | карточка замера `/module/gutters/view?m=gm-demo-1` | 14-open-estimate-close-before.png → 15-open-estimate-close-after.png | экран; Sarah Mitchell | 14 |
| 16 → 17 | карандаш «Править чертёж» | холст чертежа `/module/gutters/draw?m=gm-demo-1` | 16-pencil-before.png → 17-pencil-after.png | экран | 16 |
| 18 → 19 | «‹» назад | список «Замеры» `/module/gutters/list` | 18-back-before.png → 19-back-after.png | экран; Gutters | 18 |
| 20 → 21 | слово «Gutters» в шапке | список «Замеры» `/module/gutters/list` | 20-parent-before.png → 21-parent-after.png | экран; Gutters | 20 |
| 22 → 23 | «⋯» | меню «⋯» (7 пунктов) `/module/gutters/view?m=gm-demo-1` | 22-more-before.png → 23-more-after.png | меню; Править чертёж · Открыть клиента · Привязать к другому · Отвязать (в черновики) · Документы бригады · Дублировать · Удалить замер | 22 |
| 24 → 25 | «⋯» → «Править чертёж» | холст чертежа `/module/gutters/draw?m=gm-demo-1` | 24-more-edit-before.png → 25-more-edit-after.png | экран | 24 |
| 26 → 27 | «⋯» → «Открыть клиента» | карточка клиента `/client/c1` | 26-more-client-before.png → 27-more-client-after.png | экран; Sarah Mitchell | 26 |
| 28 → 29 | «⋯» → «Привязать к другому» | окно «Привязать замер» `/module/gutters/view?m=gm-demo-1` | 28-more-relink-before.png → 29-more-relink-after.png | окно; Привязать замер | 28 |
| 30 → 31 | «⋯» → «Отвязать (в черновики)» | замер стал «Черновик», тост «Вернуть» `/module/gutters/view?m=gm-demo-1` | 30-more-unlink-before.png → 31-more-unlink-after.png | экран; Черновик; тост: Замер отвязан — он в черновиках · Вернуть | 30 |
| 32 → 33 | «⋯» → «Документы бригады» | окно «Документы бригады» `/module/gutters/view?m=gm-demo-1` | 32-more-crew-before.png → 33-more-crew-after.png | окно; Документы бригады | 32 |
| 34 → 35 | строка документа бригады | просмотр «Раскрой для бригады Sarah Mitchell» `/module/gutters/view?m=gm-demo-1` | 34-crew-doc-before.png → 35-crew-doc-after.png | просмотр документа; Раскрой для бригады Sarah Mitchell · Печать / PDF · Увеличить | 34 |
| 36 → 37 | «⋯» → «Дублировать» | карточка копии, тост «Вернуть» `/module/gutters/view?m=<id>` | 36-more-copy-before.png → 37-more-copy-after.png | экран; Sarah Mitchell; тост: Копия создана · Вернуть | 36 |
| 38 → 39 | «⋯» → «Удалить замер» | окно «Удалить замер?» `/module/gutters/view?m=gm-demo-1` | 38-more-delete-before.png → 39-more-delete-after.png | окно; Удалить замер? | 38 |
| 40 → 41 (+42) | вкладка «Обзор» | карточка, вкладка «Обзор» `/module/gutters/view?m=gm-demo-1` | 40-tab-overview-before.png → 41-tab-overview-after.png | экран; Sarah Mitchell | 40 |
| 43 → 44 | «Показать» (Проверка чертежа) | окно «Проверка чертежа» на холсте `/module/gutters/draw?m=gm-demo-1&checks=1` | 43-overview-checks-before.png → 44-overview-checks-after.png | окно; Проверка чертежа | 42 |
| 45 → 46 (+47, 48) | «Чертёж ⌄» (развернуть) | раскрылось на месте `/module/gutters/view?m=gm-demo-1` | 45-overview-fold-before.png → 46-overview-fold-after.png | экран; Sarah Mitchell | 44 |
| 49 → 50 (+51) | строка «Gutter · 5″» (Что на доме) | раскрылось на месте `/module/gutters/view?m=gm-demo-1` | 49-overview-house-before.png → 50-overview-house-after.png | экран; Sarah Mitchell | 47 |
| 52 → 53 | вкладка «Фото» | карточка, вкладка «Фото» `/module/gutters/view?m=gm-demo-1` | 52-tab-photos-before.png → 53-tab-photos-after.png | экран; Sarah Mitchell | 50 |
| 54 → 55 | снимок объекта | окно «Фото объекта» `/module/gutters/view?m=gm-demo-1` | 54-photo-open-before.png → 55-photo-open-after.png | окно; Фото объекта | 52 |
| 56 → 57 | плитка «+ Фото» | системный выбор файла `/module/gutters/view?m=gm-demo-1` | 56-photo-add-before.png → 57-photo-add-after.png | экран; Sarah Mitchell | 54 |
| 58 → 59 | вкладка «История» | карточка, вкладка «История» `/module/gutters/view?m=gm-demo-1` | 58-tab-history-before.png → 59-tab-history-after.png | экран; Sarah Mitchell | 56 |
| 60 → 61 (+62) | вкладка «Сметы» | карточка, вкладка «Сметы» `/module/gutters/view?m=gm-demo-1` | 60-tab-estimates-before.png → 61-tab-estimates-after.png | экран; Sarah Mitchell | 58 |
| 63 → 64 (+65, 66) | строка «Смета EST-0007» | страница сметы EST-0007 `/estimate/<id>` | 63-att-estimate-before.png → 64-att-estimate-after.png | экран; Gutters — 1420 Oak Grove Ave, Pasadena, CA 91103 | 61 |
| 67 → 68 | «⌄» у названия сметы | окно «Сведения» `/estimate/<id>` | 67-est-fold-before.png → 68-est-fold-after.png | окно; Сведения | 65 |
| 69 → 70 | «Сведения» → «Чертёж» | карточка замера `/module/gutters/view?m=gm-demo-1` | 69-est-fold-drawing-before.png → 70-est-fold-drawing-after.png | экран; Sarah Mitchell | 67 |
| 71 → 72 | строка «Чертёж» (значок карандаша) | просмотр «Gutter drawing Sarah Mitchell» `/module/gutters/view?m=gm-demo-1` | 71-att-drawing-before.png → 72-att-drawing-after.png | просмотр документа; Gutter drawing Sarah Mitchell · Печать / PDF · Увеличить | 69 |
| 73 → 74 | «Увеличить» в просмотре чертежа | просмотр «Gutter drawing Sarah Mitchell», крупно `/module/gutters/view?m=gm-demo-1` | 73-doc-zoom-before.png → 74-doc-zoom-after.png | просмотр документа; Gutter drawing Sarah Mitchell · Печать / PDF · Весь лист | нет |
| 75 → 76 | «Печать» в просмотре чертежа | просмотр «Gutter drawing Sarah Mitchell», крупно, вызвана печать `/module/gutters/view?m=gm-demo-1` | 75-doc-print-before.png → 76-doc-print-after.png | просмотр документа; Gutter drawing Sarah Mitchell · Печать / PDF · Весь лист | 71 |
| 77 → 78 | «×» просмотра чертежа | карточка замера `/module/gutters/view?m=gm-demo-1` | 77-doc-close-before.png → 78-doc-close-after.png | экран; Sarah Mitchell | 73 |
| 79 → 80 | строка «Заказ материалов» | просмотр «Material order Sarah Mitchell» `/module/gutters/view?m=gm-demo-1` | 79-att-order-before.png → 80-att-order-after.png | просмотр документа; Material order Sarah Mitchell · Печать / PDF · Увеличить | 75 |
| 81 → 82 (+83) | «Чертёж ⌄» на вкладке «Сметы» | раскрылось на месте `/module/gutters/view?m=gm-demo-1` | 81-est-fold-tab-before.png → 82-est-fold-tab-after.png | экран; Sarah Mitchell | 77 |
| 84 → 85 | карточка в «Сметы по замеру» | страница сметы EST-0007 `/estimate/<id>` | 84-est-list-card-before.png → 85-est-list-card-after.png | экран; Gutters — 1420 Oak Grove Ave, Pasadena, CA 91103 | 80 |

## Какие кнопки ведут в одно и то же место

Проверено по тому, что реально открылось (адрес и окно).

| Место | Кнопки | Замечание |
|---|---|---|
| Google Maps, один и тот же запрос | адрес под именем (09); кнопка маршрута справа (11) | две кнопки рядом |
| Холст `/module/gutters/draw?m=gm-demo-1` | карандаш в «Сейчас» (17); «⋯» → «Править чертёж» (25) | полный дубль. «Показать» (44) ведёт туда же и открывает окно «Проверка чертежа» |
| Список «Замеры» | «‹» (19); слово «Gutters» рядом (21) | |
| Смета EST-0007, **два разных экрана** | «Открыть смету» (13) → **редактор** `/estimate/new?id=…`; строка «Смета EST-0007» (64) и карточка в «Сметы по замеру» (85) → **страница** `/estimate/…` | три кнопки на одну смету, шапки разные: «× Смета EST-0007 ⋯» и «‹ Sarah Mitchell ✎ ⋯» |
| Карточка замера | «×» редактора (15); «Сведения» → «Чертёж» (70); «×» просмотра чертежа (78) | «Чертёж» в «Сведениях» сметы открывает карточку замера, а не чертёж |

Одно слово «Чертёж» ведёт в разные места: строка в «Прикреплено» открывает документ (72); «Чертёж ⌄» ниже разворачивает картинку на месте (46, 82; есть на «Обзоре», «Фото», «Сметах»); «Чертёж» в «Сведениях» возвращает на карточку (70). На странице сметы есть ещё «Чертёж для клиента» (это другое окно, в этом пути не нажималось).

## Что бросается в глаза

- 390: меню «⋯» обрезано снизу, «Удалить замер» виден наполовину (кадр 38).
- Просмотр чертежа: в шапке только «×», название и «Печать / PDF», ниже «Увеличить» (на 820 «Увеличить» нет: лист помещается). «Отправить» и «Сохранить» нет.
- Название документа в шапке просмотра обрезается («Раскрой для бригады Sarah …», кадр 35).
- 390: подпись строки «Чертёж» обрезана, «· EN» не видно (кадр 61).
- После «Отвязать» карточка называется «Черновик», но всё ещё пишет «Смета из замера готова · Открыть смету» (кадр 31).
- У копии замера слово в шапке «Sarah Mitchell», а у исходного «Gutters» (кадр 37).

## Чего нет в демо или вебе

| Что | Причина |
|---|---|
| «Отправить» в строках «Чертёж» и «Заказ материалов» | только телефон: `ViewScreen.tsx`, `DocRow` — `send = onSend && Platform.OS !== "web"` |
| «Отправить / Сохранить» в просмотре документа | веб-просмотр (`ui/docViewer.tsx`) даёт только «Печать / PDF»; на телефоне открывается системное окно печати с кнопкой «Поделиться» (`features/estimatePdf`), здесь не снято |
| Нижняя кнопка «Замер» на вкладке «Сметы» | на этом экране такой кнопки нет ни на 390, ни на 820: под блоком только «Чертёж ⌄» и «Сметы по замеру» |
| Системное окно печати | в безголовом браузере не показывается; проверено, что «Печать» вызывает `window.print` один раз |
| Выбор файла по «+ Фото» | системное окно; проверено, что открывается |
| Сами Google Maps | внешний сайт; перехвачен адрес, который открывается |
