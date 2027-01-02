# Расхождения: PDF-документы

## Самые заметные (4)

Отобрано скриптом по коду: отступления от самого частого варианта, сначала главные экраны и кнопки с надписями. Глазами не проверено.

1. «Карточка клиента» и другие — margin (margin): здесь **$**, чаще всего **0** (9 из 10, «margin») — `features/docSheet.ts:104`
2. «Карточка клиента» и другие — padding (padding): здесь **0**, чаще всего **$** (8 из 10, «padding») — `features/docSheet.ts:120`
3. «Gutters: замер» — padding (padding): здесь **0**, чаще всего **$** (8 из 10, «padding») — `modules/gutters/view/shop/sheet.ts:288`
4. «Нижняя полоса и меню» и другие — fill: здесь **v.fill**, чаще всего **g.color** (2 из 3, «цвет (свойство)») — `features/docPages.ts:111`

## Отступы

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|
| margin-top | 16 | 1 | $ | 16 | 0 |
| margin | 10 | 2 | 0 | 9 | 1 |
| padding | 10 | 2 | $ | 8 | 2 |
| column-gap | 8 | 1 | $ | 8 | 0 |
| padding-top | 5 | 2 | $ | 3 | 2 |
| margin-bottom | 4 | 1 | $ | 4 | 0 |
| padding-left | 3 | 2 | $ | 2 | 1 |
| gap | 2 | 1 | $ | 2 | 0 |
| margin-right | 2 | 1 | $ | 2 | 0 |
| padding-right | 2 | 2 | $ | 1 | 1 |
| padding-bottom | 1 | 1 | $ | 1 | 0 |
| margin-left | 1 | 1 | $ | 1 | 0 |
| row-gap | 1 | 1 | $ | 1 | 0 |

### Отступы: margin

Частый: **0** (9 из 10). Выбиваются:
- $ — 1: features/docSheet.ts:104

### Отступы: padding

Частый: **$** (8 из 10). Выбиваются:
- 0 — 2: features/docSheet.ts:120, modules/gutters/view/shop/sheet.ts:288

### Отступы: padding-top

Частый: **$** (3 из 5). Выбиваются:
- 0 — 2: features/docSheet.ts:138, features/docSheet.ts:180

### Отступы: padding-left

Частый: **$** (2 из 3). Выбиваются:
- 0 — 1: features/docSheet.ts:192

### Отступы: padding-right

Частый: **$** (1 из 2). Выбиваются:
- 0 — 1: features/docSheet.ts:193

## Значения оформления

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|
| положение и слой | 8 | 1 | 0 | 8 | 0 |
| размер | 6 | 6 | P.page.wMm / MM_PER_PT | 1 | 5 |
| цвет (свойство) | 3 | 2 | g.color | 2 | 1 |

### Значения оформления: размер

Частый: **P.page.wMm / MM_PER_PT** (1 из 6). Выбиваются:
- P.page.hMm / MM_PER_PT — 1: features/estimatePdf.ts:31
- page.width — 1: features/estimatePdf.ts:258
- page.height — 1: features/estimatePdf.ts:258
- pagePt.width — 1: modules/gutters/view/shop/savePdf.ts:13
- pagePt.height — 1: modules/gutters/view/shop/savePdf.ts:13

### Значения оформления: цвет (свойство)

Частый: **g.color** (2 из 3). Выбиваются:
- v.fill — 1: features/docPages.ts:111

## Кнопки, поля, плашки, окна

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|

## Вписано руками

| файл:строка | свойство | значение |
|---|---|---|

