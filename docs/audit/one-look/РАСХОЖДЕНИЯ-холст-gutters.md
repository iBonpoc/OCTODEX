# Расхождения: холст Gutters

## Самые заметные (9)

Отобрано скриптом по коду: отступления от самого частого варианта, сначала главные экраны и кнопки с надписями. Глазами не проверено.

1. «Gutters: чертёж» и другие — gap (gap): здесь **4 px**, чаще всего **8 px** (46 из 100, «gap») — `modules/gutters/draw/AttrPanel.tsx:113`
2. «Gutters: чертёж» и другие — gap (gap): здесь **16 px**, чаще всего **8 px** (46 из 100, «gap») — `modules/gutters/draw/AttrPanel.tsx:253`
3. «Gutters: чертёж» — «фут»: здесь **type=integer**, чаще всего **type=number** (6 из 14, «TextField») — `modules/gutters/draw/CornerSketch.tsx:127`
4. «Gutters: чертёж» и другие, окно «Адрес клиента {name}» / «Выберите клиента» / «Привязать замер» — «Поиск: имя или адрес»: здесь **type=search**, чаще всего **type=number** (6 из 14, «TextField») — `modules/gutters/draw/LinkSheet.tsx:176`
5. «Gutters: чертёж» — paddingHorizontal (paddingHorizontal): здесь **12 px**, чаще всего **8 px** (4 из 6, «paddingHorizontal») — `modules/gutters/draw/DrawScreen.tsx:3427`
6. «/module/gutters/bench» и другие — bottom: здесь **a.bottom**, чаще всего **0** (44 из 154, «положение и слой») — `modules/gutters/canvas/attrs.ts:297`
7. «/module/gutters/bench» и другие — left: здесь **-pad**, чаще всего **0** (44 из 154, «положение и слой») — `modules/gutters/canvas/SvgPainter.tsx:176`
8. «Gutters: чертёж» и другие, окно «Адрес клиента {name}» / «Выберите клиента» / «Привязать замер» — «Создать заявку и привязать»: здесь **по умолчанию**, чаще всего **variant=серая маленькая** (4 из 31, «Button») — `modules/gutters/draw/LinkSheet.tsx:185`
9. «Gutters: чертёж», окно «Новый чертёж» — «Начать»: здесь **панельная во всю ширину=true**, чаще всего **variant=серая маленькая** (4 из 31, «Button») — `modules/gutters/draw/NewDrawingAsk.tsx:52`

## Отступы

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|
| gap | 100 | 8 | 8 px | 46 | 54 |
| paddingVertical | 7 | 2 | 4 px | 4 | 3 |
| paddingHorizontal | 6 | 2 | 8 px | 4 | 2 |
| paddingRight | 5 | 2 | 8 px | 3 | 2 |
| padding | 4 | 3 | 12 px | 2 | 2 |
| paddingBottom | 3 | 2 | 16 px | 2 | 1 |
| paddingLeft | 3 | 2 | ins.left + space[3] | 2 | 1 |
| columnGap | 2 | 2 | rows.length > 2 ? space[1] : space[2] | 1 | 1 |
| paddingTop | 2 | 2 | ins.top + space[2] | 1 | 1 |

### Отступы: gap

Частый: **8 px** (46 из 100). Выбиваются:
- 4 px — 21: modules/gutters/draw/AttrPanel.tsx:113, modules/gutters/draw/AttrPanel.tsx:132, modules/gutters/draw/AttrPanel.tsx:147, modules/gutters/draw/AttrPanel.tsx:174, modules/gutters/draw/AttrPanel.tsx:278, modules/gutters/draw/AttrPanel.tsx:531, modules/gutters/draw/AttrPanel.tsx:631, modules/gutters/draw/AttrPanel.tsx:667, modules/gutters/draw/AttrPanel.tsx:668, modules/gutters/draw/AttrPanel.tsx:711, modules/gutters/draw/AttrPanel.tsx:712, modules/gutters/draw/AttrPanel.tsx:767, modules/gutters/draw/CornerSketch.tsx:124, modules/gutters/draw/DrawScreen.tsx:1675, modules/gutters/draw/DrawScreen.tsx:3108, modules/gutters/draw/DrawScreen.tsx:3265, modules/gutters/draw/DrawScreen.tsx:3267, modules/gutters/draw/LengthBody.tsx:173, modules/gutters/draw/LengthBody.tsx:173, modules/gutters/draw/LengthBody.tsx:202, modules/gutters/draw/RulerCheck.tsx:28
- 12 px — 17: modules/gutters/draw/BarNumber.tsx:48, modules/gutters/draw/BarNumber.tsx:49, modules/gutters/draw/ChecksSheet.tsx:121, modules/gutters/draw/CornerSheet.tsx:49, modules/gutters/draw/CornerSheet.tsx:101, modules/gutters/draw/DsFlag.tsx:34, modules/gutters/draw/EmptyHelp.tsx:31, modules/gutters/draw/EmptyHelp.tsx:36, modules/gutters/draw/EmptyHelp.tsx:39, modules/gutters/draw/InputWindow.tsx:83, modules/gutters/draw/LengthBody.tsx:283, modules/gutters/draw/LengthBody.tsx:284, modules/gutters/draw/MaterialQuestions.tsx:97, modules/gutters/draw/MaterialQuestions.tsx:105, modules/gutters/draw/PhotoDim.tsx:32, modules/gutters/draw/RulerCheck.tsx:27, modules/gutters/draw/SameSheet.tsx:36
- 16 px — 12: modules/gutters/draw/AttrPanel.tsx:253, modules/gutters/draw/AttrPanel.tsx:475, modules/gutters/draw/AttrPanel.tsx:694, modules/gutters/draw/AttrPanel.tsx:827, modules/gutters/draw/AttrPanel.tsx:832, modules/gutters/draw/DrawScreen.tsx:1674, modules/gutters/draw/DrawScreen.tsx:3565, modules/gutters/draw/DrawScreen.tsx:3584, modules/gutters/draw/EndSheet.tsx:41, modules/gutters/draw/MaterialQuestions.tsx:95, modules/gutters/draw/NewDrawingAsk.tsx:55, modules/gutters/draw/OpenChoicesSheet.tsx:49
- gap — 1: modules/gutters/canvas/checks.ts:337
- dt.labelGap — 1: modules/gutters/canvas/fitDrawing.ts:72
- small(h.gapIn ?? 0) — 1: modules/gutters/draw/hintText.ts:32
- 2 px — 1: modules/gutters/draw/LengthBody.tsx:69

### Отступы: paddingVertical

Частый: **4 px** (4 из 7). Выбиваются:
- 8 px — 3: modules/gutters/draw/DrawScreen.tsx:3427, modules/gutters/draw/DrawScreen.tsx:3474, modules/gutters/draw/PhotoDim.tsx:26

### Отступы: paddingHorizontal

Частый: **8 px** (4 из 6). Выбиваются:
- 12 px — 2: modules/gutters/draw/DrawScreen.tsx:3427, modules/gutters/draw/DrawScreen.tsx:3474

### Отступы: paddingRight

Частый: **8 px** (3 из 5). Выбиваются:
- ins.right + space[3] + panelSide — 2: modules/gutters/draw/DrawScreen.tsx:3262, modules/gutters/draw/DrawScreen.tsx:3456

### Отступы: padding

Частый: **12 px** (2 из 4). Выбиваются:
- 16 px — 1: modules/gutters/draw/EmptyHelp.tsx:31
- NEST_OUTERS.inputWindow.pad — 1: modules/gutters/draw/InputWindow.tsx:79

### Отступы: paddingBottom

Частый: **16 px** (2 из 3). Выбиваются:
- ins.bottom + space[3] — 1: modules/gutters/draw/DrawScreen.tsx:3456

### Отступы: paddingLeft

Частый: **ins.left + space[3]** (2 из 3). Выбиваются:
- 16 px — 1: modules/gutters/draw/PhotoDim.tsx:26

### Отступы: columnGap

Частый: **rows.length > 2 ? space[1] : space[2]** (1 из 2). Выбиваются:
- 16 px — 1: modules/gutters/draw/EmptyHelp.tsx:31

### Отступы: paddingTop

Частый: **ins.top + space[2]** (1 из 2). Выбиваются:
- insets.top + space[6] — 1: modules/gutters/draw/InputWindow.tsx:66

## Значения оформления

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|
| цвет (свойство) | 198 | 50 | "none" | 50 | 148 |
| размер | 156 | 48 | 2 | 26 | 130 |
| положение и слой | 154 | 56 | 0 | 44 | 110 |
| линия и тень | 83 | 42 | component.hairline | 13 | 70 |
| скругление | 31 | 11 | radius.badge | 7 | 24 |
| прозрачность | 25 | 14 | on3 ? 0 : 1 | 5 | 20 |
| шрифт | 14 | 10 | FS | 2 | 12 |
| время | 4 | 3 | motion.durBase | 2 | 2 |

### Значения оформления: цвет (свойство)

Частый: **"none"** (50 из 198). Выбиваются:
- c.bd — 14: modules/gutters/canvas/GridLayer.tsx:41, modules/gutters/canvas/GridLayer.tsx:42, modules/gutters/draw/CornerSketch.tsx:78, modules/gutters/draw/DrawScreen.tsx:3393, modules/gutters/draw/DrawScreen.tsx:3406, modules/gutters/draw/DrawScreen.tsx:3427, modules/gutters/draw/DrawScreen.tsx:3474, modules/gutters/draw/DrawScreen.tsx:3562, modules/gutters/draw/DsFlag.tsx:31, modules/gutters/draw/EmptyHelp.tsx:31, modules/gutters/draw/HandPoint.tsx:45, modules/gutters/draw/PhotoDim.tsx:26, modules/gutters/draw/RulerCheck.tsx:27, modules/gutters/draw/Tape.tsx:413
- color — 13: modules/gutters/canvas/PickFlash.tsx:54, modules/gutters/canvas/SightMark.tsx:19, modules/gutters/canvas/SightMark.tsx:20, modules/gutters/canvas/SightMark.tsx:21, modules/gutters/canvas/SightMark.tsx:35, modules/gutters/canvas/SightMark.tsx:40, modules/gutters/canvas/SvgPainter.tsx:63, modules/gutters/canvas/SvgPainter.tsx:95, modules/gutters/canvas/SvgPainter.tsx:100, modules/gutters/canvas/SvgPainter.tsx:101, modules/gutters/canvas/SvgPainter.tsx:118, modules/gutters/draw/AimLayer.tsx:123, modules/gutters/draw/AimLayer.tsx:125
- c.bg — 12: modules/gutters/canvas/Loupe.tsx:73, modules/gutters/canvas/Loupe.tsx:73, modules/gutters/canvas/RulerLine.tsx:24, modules/gutters/canvas/SvgPainter.tsx:189, modules/gutters/canvas/SvgPainter.tsx:192, modules/gutters/canvas/SvgPainter.tsx:193, modules/gutters/draw/DrawScreen.tsx:3192, modules/gutters/draw/DrawScreen.tsx:3222, modules/gutters/draw/DsFlag.tsx:22, modules/gutters/draw/DsFlag.tsx:31, modules/gutters/draw/HandPoint.tsx:24, modules/gutters/draw/HandPoint.tsx:45
- c.ink — 11: modules/gutters/canvas/SvgPainter.tsx:182, modules/gutters/draw/CornerSketch.tsx:95, modules/gutters/draw/CornerSketch.tsx:96, modules/gutters/draw/CornerSketch.tsx:103, modules/gutters/draw/CornerSketch.tsx:108, modules/gutters/draw/DrawScreen.tsx:2813, modules/gutters/draw/DrawScreen.tsx:3108, modules/gutters/draw/DrawScreen.tsx:3108, modules/gutters/draw/DrawScreen.tsx:3441, modules/gutters/draw/DsFlag.tsx:23, modules/gutters/draw/HandPoint.tsx:25
- look.node — 10: modules/gutters/canvas/SvgPainter.tsx:38, modules/gutters/canvas/SvgPainter.tsx:54, modules/gutters/canvas/SvgPainter.tsx:58, modules/gutters/canvas/SvgPainter.tsx:90, modules/gutters/canvas/SvgPainter.tsx:91, modules/gutters/canvas/SvgPainter.tsx:114, modules/gutters/canvas/SvgPainter.tsx:128, modules/gutters/canvas/SvgPainter.tsx:140, modules/gutters/canvas/SvgPainter.tsx:141, modules/gutters/canvas/SvgPainter.tsx:185
- look.bg — 10: modules/gutters/canvas/SvgPainter.tsx:52, modules/gutters/canvas/SvgPainter.tsx:59, modules/gutters/canvas/SvgPainter.tsx:65, modules/gutters/canvas/SvgPainter.tsx:68, modules/gutters/canvas/SvgPainter.tsx:75, modules/gutters/canvas/SvgPainter.tsx:94, modules/gutters/canvas/SvgPainter.tsx:100, modules/gutters/canvas/SvgPainter.tsx:117, modules/gutters/canvas/SvgPainter.tsx:141, modules/gutters/canvas/SvgPainter.tsx:142
- c.ov — 9: modules/gutters/draw/CornerSketch.tsx:78, modules/gutters/draw/DrawScreen.tsx:3393, modules/gutters/draw/DrawScreen.tsx:3406, modules/gutters/draw/DrawScreen.tsx:3427, modules/gutters/draw/DrawScreen.tsx:3474, modules/gutters/draw/DrawScreen.tsx:3562, modules/gutters/draw/EmptyHelp.tsx:31, modules/gutters/draw/RulerCheck.tsx:37, modules/gutters/draw/Tape.tsx:413
- c.drawing — 7: modules/gutters/canvas/Loupe.tsx:79, modules/gutters/canvas/RulerLine.tsx:25, modules/gutters/draw/AimLayer.tsx:127, modules/gutters/draw/DrawScreen.tsx:1291, modules/gutters/draw/DrawScreen.tsx:1291, modules/gutters/draw/DrawScreen.tsx:3216, modules/gutters/draw/DrawScreen.tsx:3223
- edge — 5: modules/gutters/draw/AimLayer.tsx:103, modules/gutters/draw/AimLayer.tsx:122, modules/gutters/draw/AimLayer.tsx:125, modules/gutters/draw/AimLayer.tsx:126, modules/gutters/draw/AimLayer.tsx:127
- ink — 4: modules/gutters/canvas/SvgPainter.tsx:155, modules/gutters/canvas/SvgPainter.tsx:159, modules/gutters/draw/AimLayer.tsx:104, modules/gutters/draw/AimLayer.tsx:126
- run.color — 3: modules/gutters/canvas/attrs.ts:226, modules/gutters/draw/AttrPanel.tsx:205, modules/gutters/draw/materialAnswers.ts:63
- part.ds — 3: modules/gutters/canvas/SvgPainter.tsx:180, modules/gutters/canvas/SvgPainter.tsx:180, modules/gutters/canvas/SvgPainter.tsx:189
- "white" — 2: modules/gutters/canvas/model.ts:46, modules/gutters/canvas/model.ts:56
- look.guard — 2: modules/gutters/canvas/SvgPainter.tsx:69, modules/gutters/canvas/SvgPainter.tsx:70
- look.old — 2: modules/gutters/canvas/SvgPainter.tsx:76, modules/gutters/canvas/SvgPainter.tsx:77
- "color" — 2: modules/gutters/canvas/undecided.ts:30, modules/gutters/canvas/undecided.ts:31
- paint — 2: modules/gutters/canvas/undecided.ts:74, modules/gutters/canvas/undecided.ts:78
- OPEN_COLOR — 2: modules/gutters/canvas/undecided.ts:159, modules/gutters/canvas/undecided.ts:165
- v — 2: modules/gutters/draw/AttrPanel.tsx:207, modules/gutters/draw/materialAnswers.ts:59
- c.mut — 2: modules/gutters/draw/CornerSketch.tsx:107, modules/gutters/draw/LengthBody.tsx:72
- LATER — 2: modules/gutters/draw/materialAnswers.ts:20, modules/gutters/draw/materialAnswers.ts:20
- c.surf — 2: modules/gutters/draw/PhotoDim.tsx:26, modules/gutters/draw/RulerCheck.tsx:27
- attrs.color — 1: modules/gutters/canvas/edit.ts:1000
- stroke as string — 1: modules/gutters/canvas/Loupe.tsx:48
- themes.dark.bg — 1: modules/gutters/canvas/SvgPainter.tsx:39
- themes.dark.ink — 1: modules/gutters/canvas/SvgPainter.tsx:40
- hollow ? look.bg : color — 1: modules/gutters/canvas/SvgPainter.tsx:129
- src.dim ? look.node : hollow ? color : look.bg — 1: modules/gutters/canvas/SvgPainter.tsx:129
- hollow ? color : look.bg — 1: modules/gutters/canvas/SvgPainter.tsx:130
- plate — 1: modules/gutters/canvas/SvgPainter.tsx:153
- of(ofStory(r.src.story), r.src) — 1: modules/gutters/canvas/SvgPainter.tsx:181
- of(part.fitting, k.src) — 1: modules/gutters/canvas/SvgPainter.tsx:183
- of(ofStory(k.src.story), k.src) — 1: modules/gutters/canvas/SvgPainter.tsx:184
- of(d.src.outlet ? part.fitting : part.ds, d.src) — 1: modules/gutters/canvas/SvgPainter.tsx:188
- c.status — 1: modules/gutters/canvas/SvgPainter.tsx:192
- inkOf(l) — 1: modules/gutters/canvas/SvgPainter.tsx:196
- String(s) — 1: modules/gutters/draw/AimLayer.tsx:124
- colorLabel — 1: modules/gutters/draw/AttrPanel.tsx:199
- c.ink c.mut — 1: modules/gutters/draw/CornerSketch.tsx:79
- c.surf2 — 1: modules/gutters/draw/CornerSketch.tsx:88
- x.key === "total" ? undefined : x.key === "remove" || x.key  — 1: modules/gutters/draw/DrawLegend.tsx:25
- c.acc — 1: modules/gutters/draw/DrawScreen.tsx:3255
- c.accEdge — 1: modules/gutters/draw/DrawScreen.tsx:3257
- c.page — 1: modules/gutters/draw/RulerCheck.tsx:35
- c.tape c.ink — 1: modules/gutters/draw/Tape.tsx:331
- c.tape c.mut c.ink — 1: modules/gutters/draw/Tape.tsx:343
- c.mut c.ink — 1: modules/gutters/draw/Tape.tsx:359
- c.tape — 1: modules/gutters/draw/Tape.tsx:374
- `url(#${testID}-fade)` — 1: modules/gutters/draw/Tape.tsx:435

### Значения оформления: размер

Частый: **2** (26 из 156). Выбиваются:
- w — 11: modules/gutters/canvas/Loupe.tsx:41, modules/gutters/canvas/Loupe.tsx:45, modules/gutters/canvas/Loupe.tsx:58, modules/gutters/canvas/RulerLine.tsx:20, modules/gutters/draw/CornerSketch.tsx:85, modules/gutters/draw/phoneStrips.ts:27, modules/gutters/draw/RulerAim.tsx:24, modules/gutters/draw/RulerAim.tsx:25, modules/gutters/draw/Tape.tsx:358, modules/gutters/draw/Tape.tsx:425, modules/gutters/draw/Tape.tsx:435
- size.w — 10: modules/gutters/canvas/CanvasView.tsx:341, modules/gutters/canvas/CanvasView.tsx:343, modules/gutters/canvas/CanvasView.tsx:348, modules/gutters/canvas/GridLayer.tsx:38, modules/gutters/canvas/GridLayer.tsx:39, modules/gutters/canvas/UnderlayLayer.tsx:28, modules/gutters/draw/AimLayer.tsx:118, modules/gutters/draw/AimLayer.tsx:119, modules/gutters/draw/DrawScreen.tsx:3210, modules/gutters/draw/DrawScreen.tsx:3221
- size.h — 10: modules/gutters/canvas/CanvasView.tsx:341, modules/gutters/canvas/CanvasView.tsx:343, modules/gutters/canvas/CanvasView.tsx:348, modules/gutters/canvas/GridLayer.tsx:38, modules/gutters/canvas/GridLayer.tsx:39, modules/gutters/canvas/UnderlayLayer.tsx:28, modules/gutters/draw/AimLayer.tsx:118, modules/gutters/draw/AimLayer.tsx:119, modules/gutters/draw/DrawScreen.tsx:3210, modules/gutters/draw/DrawScreen.tsx:3221
- 100% — 10: modules/gutters/draw/DsFlag.tsx:21, modules/gutters/draw/DsFlag.tsx:21, modules/gutters/draw/EmptyHelp.tsx:30, modules/gutters/draw/EmptyHelp.tsx:32, modules/gutters/draw/EmptyHelp.tsx:36, modules/gutters/draw/EmptyHelp.tsx:47, modules/gutters/draw/HandPoint.tsx:23, modules/gutters/draw/HandPoint.tsx:23, modules/gutters/draw/InputWindow.tsx:75, modules/gutters/draw/PhotoDim.tsx:26
- UNDERLAY_BOX — 8: modules/gutters/canvas/Loupe.tsx:42, modules/gutters/canvas/Loupe.tsx:42, modules/gutters/canvas/Loupe.tsx:43, modules/gutters/canvas/Loupe.tsx:43, modules/gutters/canvas/UnderlayLayer.tsx:29, modules/gutters/canvas/UnderlayLayer.tsx:29, modules/gutters/canvas/UnderlayLayer.tsx:30, modules/gutters/canvas/UnderlayLayer.tsx:30
- h — 7: modules/gutters/canvas/Loupe.tsx:41, modules/gutters/canvas/Loupe.tsx:45, modules/gutters/canvas/Loupe.tsx:58, modules/gutters/canvas/RulerLine.tsx:20, modules/gutters/draw/RulerAim.tsx:24, modules/gutters/draw/RulerAim.tsx:25, modules/gutters/draw/RulerCheck.tsx:35
- H — 7: modules/gutters/draw/CornerSketch.tsx:85, modules/gutters/draw/Tape.tsx:358, modules/gutters/draw/Tape.tsx:413, modules/gutters/draw/Tape.tsx:418, modules/gutters/draw/Tape.tsx:419, modules/gutters/draw/Tape.tsx:425, modules/gutters/draw/Tape.tsx:435
- 0 — 7: modules/gutters/draw/DrawLegend.tsx:23, modules/gutters/draw/DrawScreen.tsx:3267, modules/gutters/draw/DrawScreen.tsx:3273, modules/gutters/draw/DrawScreen.tsx:3277, modules/gutters/draw/EmptyHelp.tsx:38, modules/gutters/draw/EmptyHelp.tsx:41, modules/gutters/draw/LengthBody.tsx:173
- component.rowOption — 3: modules/gutters/draw/CornerSheet.tsx:79, modules/gutters/draw/PhotoDim.tsx:33, modules/gutters/draw/PhotoDim.tsx:33
- component.modalW — 3: modules/gutters/draw/DrawScreen.tsx:3484, modules/gutters/draw/PhotoDim.tsx:26, modules/gutters/draw/RulerCheck.tsx:27
- row.h — 3: modules/gutters/draw/dropFrame.ts:77, modules/gutters/draw/dropFrame.ts:83, modules/gutters/draw/dropFrame.ts:84
- "large" — 3: modules/gutters/draw/LinkSheet.tsx:153, modules/gutters/draw/NewDrawingAsk.tsx:48, modules/gutters/draw/OpenChoicesSheet.tsx:42
- S — 2: modules/gutters/canvas/Loupe.tsx:73, modules/gutters/canvas/Loupe.tsx:73
- ring — 2: modules/gutters/canvas/SvgPainter.tsx:128, modules/gutters/canvas/SvgPainter.tsx:128
- size.hitMin — 2: modules/gutters/draw/ActionRow.tsx:21, modules/gutters/draw/ActionRow.tsx:42
- side2 — 2: modules/gutters/draw/DrawScreen.tsx:3216, modules/gutters/draw/DrawScreen.tsx:3216
- savedW — 2: modules/gutters/draw/DrawScreen.tsx:3298, modules/gutters/draw/DrawScreen.tsx:3301
- component.hairline — 2: modules/gutters/draw/DrawScreen.tsx:3415, modules/gutters/draw/DrawScreen.tsx:3415
- twin ? lay.current.tbW : undefined — 2: modules/gutters/draw/DrawScreen.tsx:3495, modules/gutters/draw/DrawScreen.tsx:3507
- col.w — 2: modules/gutters/draw/dropFrame.ts:79, modules/gutters/draw/dropFrame.ts:80
- col.h — 2: modules/gutters/draw/dropFrame.ts:79, modules/gutters/draw/dropFrame.ts:80
- sizes.hitMin — 2: modules/gutters/draw/LengthBody.tsx:69, modules/gutters/draw/LengthBody.tsx:69
- PHOTO_LONG_SIDE — 2: modules/gutters/draw/phoneStrips.ts:20, modules/gutters/draw/phoneStrips.ts:20
- Z — 2: modules/gutters/draw/RulerEnds.tsx:43, modules/gutters/draw/RulerEnds.tsx:43
- stripW — 2: modules/gutters/draw/Tape.tsx:418, modules/gutters/draw/Tape.tsx:419
- l.w — 1: modules/gutters/canvas/SvgPainter.tsx:153
- l.h — 1: modules/gutters/canvas/SvgPainter.tsx:153
- g.box.x1 - g.box.x0 — 1: modules/gutters/canvas/SvgPainter.tsx:180
- g.box.y1 - g.box.y0 — 1: modules/gutters/canvas/SvgPainter.tsx:180
- half + half — 1: modules/gutters/draw/AimLayer.tsx:114
- component.countRowLabelW — 1: modules/gutters/draw/AttrPanel.tsx:342
- tw — 1: modules/gutters/draw/CornerSketch.tsx:78
- th — 1: modules/gutters/draw/CornerSketch.tsx:78
- side ? sizes.hitMin : sizes.iconMd — 1: modules/gutters/draw/DrawScreen.tsx:2812
- side ? sizes.iconMd : sizes.hitMin — 1: modules/gutters/draw/DrawScreen.tsx:2812
- component.panelW — 1: modules/gutters/draw/DrawScreen.tsx:3562
- "medium" — 1: modules/gutters/draw/DrawScreen.tsx:3786
- row.w — 1: modules/gutters/draw/dropFrame.ts:77
- layout.formMax component.modalW — 1: modules/gutters/draw/EmptyHelp.tsx:30
- component.modalW space[8] — 1: modules/gutters/draw/InputWindow.tsx:75
- inputRoom(winH, insets.top, kb) — 1: modules/gutters/draw/InputWindow.tsx:79
- component.qtyFieldW — 1: modules/gutters/draw/LengthBody.tsx:173
- font.size.caption font.lineHeight.body — 1: modules/gutters/draw/LengthBody.tsx:205
- part.h — 1: modules/gutters/draw/phoneStrips.ts:27
- picked.width — 1: modules/gutters/draw/planPick.ts:30
- picked.height — 1: modules/gutters/draw/planPick.ts:30
- 50% 100% — 1: modules/gutters/draw/RulerCheck.tsx:27

### Значения оформления: положение и слой

Частый: **0** (44 из 154). Выбиваются:
- -pad — 10: modules/gutters/canvas/GridLayer.tsx:38, modules/gutters/canvas/GridLayer.tsx:38, modules/gutters/canvas/PickFlash.tsx:50, modules/gutters/canvas/PickFlash.tsx:50, modules/gutters/canvas/RulerLine.tsx:21, modules/gutters/canvas/RulerLine.tsx:21, modules/gutters/canvas/SvgPainter.tsx:176, modules/gutters/canvas/SvgPainter.tsx:176, modules/gutters/canvas/UnderlayLayer.tsx:28, modules/gutters/canvas/UnderlayLayer.tsx:28
- true — 10: modules/gutters/draw/AttrPanel.tsx:78, modules/gutters/draw/AttrPanel.tsx:148, modules/gutters/draw/AttrPanel.tsx:235, modules/gutters/draw/AttrPanel.tsx:812, modules/gutters/draw/colorChoices.ts:21, modules/gutters/draw/colorChoices.ts:22, modules/gutters/draw/MaterialQuestions.tsx:60, modules/gutters/draw/MaterialQuestions.tsx:82, modules/gutters/draw/MaterialQuestions.tsx:82, modules/gutters/draw/MaterialQuestions.tsx:109
- space[2] — 10: modules/gutters/draw/DrawScreen.tsx:3371, modules/gutters/draw/DrawScreen.tsx:3371, modules/gutters/draw/DrawScreen.tsx:3375, modules/gutters/draw/DrawScreen.tsx:3375, modules/gutters/draw/DrawScreen.tsx:3405, modules/gutters/draw/DrawScreen.tsx:3529, modules/gutters/draw/DrawScreen.tsx:3562, modules/gutters/draw/dropFrame.ts:83, modules/gutters/draw/RulerCheck.tsx:37, modules/gutters/draw/RulerCheck.tsx:37
- space[3] — 7: modules/gutters/draw/DrawScreen.tsx:3405, modules/gutters/draw/DrawScreen.tsx:3405, modules/gutters/draw/DrawScreen.tsx:3426, modules/gutters/draw/DrawScreen.tsx:3426, modules/gutters/draw/DrawScreen.tsx:3529, modules/gutters/draw/DrawScreen.tsx:3562, modules/gutters/draw/DrawScreen.tsx:3562
- 2 — 7: modules/gutters/draw/DrawScreen.tsx:3426, modules/gutters/draw/ghostChip.ts:32, modules/gutters/draw/ghostChip.ts:32, modules/gutters/draw/HandPoint.tsx:45, modules/gutters/draw/HandPoint.tsx:45, modules/gutters/draw/RulerEnds.tsx:43, modules/gutters/draw/RulerEnds.tsx:43
- space[6] — 4: modules/gutters/draw/DrawScreen.tsx:3371, modules/gutters/draw/DrawScreen.tsx:3371, modules/gutters/draw/DrawScreen.tsx:3375, modules/gutters/draw/DrawScreen.tsx:3375
- a.bottom — 3: modules/gutters/canvas/attrs.ts:297, modules/gutters/canvas/attrs.ts:372, modules/gutters/canvas/attrs.ts:390
- ins.top — 3: modules/gutters/draw/DrawScreen.tsx:1290, modules/gutters/draw/DrawScreen.tsx:3255, modules/gutters/draw/DrawScreen.tsx:3415
- drawing.edgeW — 2: modules/gutters/canvas/Loupe.tsx:74, modules/gutters/canvas/Loupe.tsx:74
- { kind: "none" } — 2: modules/gutters/canvas/model.ts:57, modules/gutters/draw/AttrPanel.tsx:440
- z — 2: modules/gutters/draw/DrawScreen.tsx:3216, modules/gutters/draw/DrawScreen.tsx:3216
- ins.left — 2: modules/gutters/draw/DrawScreen.tsx:3255, modules/gutters/draw/DrawScreen.tsx:3415
- z.dragged — 2: modules/gutters/draw/DrawScreen.tsx:3262, modules/gutters/draw/DrawScreen.tsx:3456
- baseline - row.h — 2: modules/gutters/draw/dropFrame.ts:77, modules/gutters/draw/dropFrame.ts:84
- baseline - col.h — 2: modules/gutters/draw/dropFrame.ts:79, modules/gutters/draw/dropFrame.ts:80
- up — 2: modules/gutters/draw/flagAt.ts:27, modules/gutters/draw/flagAt.ts:30
- mid — 2: modules/gutters/draw/flagAt.ts:30, modules/gutters/draw/flagAt.ts:35
- s.bottom ?? { kind: "none" } — 1: modules/gutters/canvas/edit.ts:980
- x — 1: modules/gutters/canvas/localStore.ts:38
- w - x — 1: modules/gutters/canvas/localStore.ts:38
- h - y — 1: modules/gutters/canvas/localStore.ts:38
- y — 1: modules/gutters/canvas/localStore.ts:38
- x - R — 1: modules/gutters/canvas/Loupe.tsx:73
- y - R — 1: modules/gutters/canvas/Loupe.tsx:73
- { kind: "extension" as const } — 1: modules/gutters/canvas/model.ts:87
- x - M — 1: modules/gutters/canvas/SightMark.tsx:17
- y - M — 1: modules/gutters/canvas/SightMark.tsx:17
- at[0] - half — 1: modules/gutters/draw/AimLayer.tsx:114
- at[1] + off — 1: modules/gutters/draw/AimLayer.tsx:114
- size.h — 1: modules/gutters/draw/AimLayer.tsx:114
- key === "none" — 1: modules/gutters/draw/AttrPanel.tsx:106
- b === "none" — 1: modules/gutters/draw/AttrPanel.tsx:564
- bottomPicked(ds.bottom, kind, ch.ds.bottomLenFt) — 1: modules/gutters/draw/AttrPanel.tsx:564
- h === "none" — 1: modules/gutters/draw/AttrPanel.tsx:565
- 12 — 1: modules/gutters/draw/AttrPanel.tsx:677
- !key — 1: modules/gutters/draw/AttrPanel.tsx:799
- [act] — 1: modules/gutters/draw/ChecksSheet.tsx:109
- space[8] space[6] — 1: modules/gutters/draw/DrawScreen.tsx:3126
- panelSide — 1: modules/gutters/draw/DrawScreen.tsx:3196
- space[2] component.button.phone — 1: modules/gutters/draw/DrawScreen.tsx:3245
- ins.right + panelSide — 1: modules/gutters/draw/DrawScreen.tsx:3255
- ins.bottom — 1: modules/gutters/draw/DrawScreen.tsx:3255
- floatR + panelSide — 1: modules/gutters/draw/DrawScreen.tsx:3544
- floatB — 1: modules/gutters/draw/DrawScreen.tsx:3545
- colLeft — 1: modules/gutters/draw/dropFrame.ts:79
- colRight - col.w — 1: modules/gutters/draw/dropFrame.ts:80
- p.left — 1: modules/gutters/draw/DsFlag.tsx:31
- p.top — 1: modules/gutters/draw/DsFlag.tsx:31
- l — 1: modules/gutters/draw/flagAt.ts:33
- low — 1: modules/gutters/draw/flagAt.ts:35
- <Icon name="unlink" /> — 1: modules/gutters/draw/LinkSheet.tsx:169
- <Icon name="inbox" /> — 1: modules/gutters/draw/LinkSheet.tsx:189
- <Icon name="users" /> — 1: modules/gutters/draw/LinkSheet.tsx:199
- <Icon name="user" /> — 1: modules/gutters/draw/LinkSheet.tsx:208
- { ...d, runs: d.runs.filter((r) => !ids.has(r.id)), downspou — 1: modules/gutters/draw/otherPhoto.ts:19

### Значения оформления: линия и тень

Частый: **component.hairline** (13 из 83). Выбиваются:
- 2 — 12: modules/gutters/canvas/SvgPainter.tsx:59, modules/gutters/canvas/SvgPainter.tsx:129, modules/gutters/canvas/SvgPainter.tsx:189, modules/gutters/canvas/SvgPainter.tsx:192, modules/gutters/draw/AimLayer.tsx:103, modules/gutters/draw/AimLayer.tsx:122, modules/gutters/draw/CornerSketch.tsx:96, modules/gutters/draw/CornerSketch.tsx:107, modules/gutters/draw/DrawScreen.tsx:3222, modules/gutters/draw/DrawScreen.tsx:3439, modules/gutters/draw/DsFlag.tsx:22, modules/gutters/draw/HandPoint.tsx:24
- drawing.edgeW — 6: modules/gutters/canvas/Loupe.tsx:73, modules/gutters/canvas/Loupe.tsx:79, modules/gutters/canvas/SvgPainter.tsx:140, modules/gutters/canvas/SvgPainter.tsx:141, modules/gutters/canvas/SvgPainter.tsx:142, modules/gutters/canvas/SvgPainter.tsx:182
- S.pick — 3: modules/gutters/canvas/SvgPainter.tsx:91, modules/gutters/canvas/SvgPainter.tsx:128, modules/gutters/canvas/SvgPainter.tsx:185
- dt.runW — 3: modules/gutters/draw/AimLayer.tsx:123, modules/gutters/draw/CornerSketch.tsx:95, modules/gutters/draw/CornerSketch.tsx:103
- dt.edgeW — 3: modules/gutters/draw/AimLayer.tsx:125, modules/gutters/draw/AimLayer.tsx:126, modules/gutters/draw/AimLayer.tsx:127
- drawing.runW — 2: modules/gutters/canvas/GridLayer.tsx:41, modules/gutters/canvas/GridLayer.tsx:42
- drawing.rulerW — 2: modules/gutters/canvas/RulerLine.tsx:25, modules/gutters/canvas/SightMark.tsx:35
- drawing.sightW — 2: modules/gutters/canvas/SightMark.tsx:19, modules/gutters/canvas/SightMark.tsx:20
- w — 2: modules/gutters/canvas/SvgPainter.tsx:40, modules/gutters/canvas/SvgPainter.tsx:95
- S.crossW — 2: modules/gutters/canvas/SvgPainter.tsx:77, modules/gutters/canvas/SvgPainter.tsx:193
- S.dsRibW — 2: modules/gutters/canvas/SvgPainter.tsx:101, modules/gutters/canvas/SvgPainter.tsx:130
- drawSign.flagW — 2: modules/gutters/draw/DsFlag.tsx:23, modules/gutters/draw/HandPoint.tsx:25
- sw as number — 1: modules/gutters/canvas/Loupe.tsx:48
- sw — 1: modules/gutters/canvas/PickFlash.tsx:54
- drawing.rulerW drawing.edgeW — 1: modules/gutters/canvas/RulerLine.tsx:24
- w + edge — 1: modules/gutters/canvas/SvgPainter.tsx:39
- (held ? w + S.halo : w) + EDGE — 1: modules/gutters/canvas/SvgPainter.tsx:52
- drawing.liftScale — 1: modules/gutters/canvas/SvgPainter.tsx:54
- frame — 1: modules/gutters/canvas/SvgPainter.tsx:58
- off ? S.oldW : w — 1: modules/gutters/canvas/SvgPainter.tsx:63
- S.run2Gap — 1: modules/gutters/canvas/SvgPainter.tsx:65
- EDGE — 1: modules/gutters/canvas/SvgPainter.tsx:68
- mix(S.meshW, near) — 1: modules/gutters/canvas/SvgPainter.tsx:69
- S.meshW[0] — 1: modules/gutters/canvas/SvgPainter.tsx:70
- S.crossW + EDGE — 1: modules/gutters/canvas/SvgPainter.tsx:75
- S.oldW — 1: modules/gutters/canvas/SvgPainter.tsx:76
- drawing.labelGap — 1: modules/gutters/canvas/SvgPainter.tsx:90
- w + EDGE — 1: modules/gutters/canvas/SvgPainter.tsx:94
- mix(S.shieldW, near) — 1: modules/gutters/canvas/SvgPainter.tsx:100
- drawing.labelGap drawing.runW — 1: modules/gutters/canvas/SvgPainter.tsx:114
- S.capW + EDGE — 1: modules/gutters/canvas/SvgPainter.tsx:117
- S.capW * s — 1: modules/gutters/canvas/SvgPainter.tsx:118
- iconMeta.stroke — 1: modules/gutters/canvas/SvgPainter.tsx:159
- S.frameW — 1: modules/gutters/canvas/SvgPainter.tsx:180
- S.leadW — 1: modules/gutters/canvas/SvgPainter.tsx:196
- dt.rulerW — 1: modules/gutters/draw/AimLayer.tsx:104
- Number(w) — 1: modules/gutters/draw/AimLayer.tsx:124
- 1 — 1: modules/gutters/draw/CornerSketch.tsx:78
- drawSign.ring — 1: modules/gutters/draw/DrawScreen.tsx:3216
- dt.runWSel — 1: modules/gutters/draw/DrawScreen.tsx:3223
- dt.modeW — 1: modules/gutters/draw/DrawScreen.tsx:3255

### Значения оформления: скругление

Частый: **radius.badge** (7 из 31). Выбиваются:
- radius.card — 5: modules/gutters/draw/DrawScreen.tsx:3255, modules/gutters/draw/DrawScreen.tsx:3406, modules/gutters/draw/DrawScreen.tsx:3427, modules/gutters/draw/DrawScreen.tsx:3442, modules/gutters/draw/DrawScreen.tsx:3562
- radius.chip — 4: modules/gutters/canvas/Loupe.tsx:73, modules/gutters/canvas/Loupe.tsx:79, modules/gutters/canvas/SvgPainter.tsx:90, modules/gutters/canvas/SvgPainter.tsx:114
- radius.canvasLabel — 4: modules/gutters/canvas/SvgPainter.tsx:141, modules/gutters/canvas/SvgPainter.tsx:153, modules/gutters/canvas/SvgPainter.tsx:180, modules/gutters/draw/CornerSketch.tsx:78
- radius.checkbox — 3: modules/gutters/canvas/SvgPainter.tsx:128, modules/gutters/canvas/SvgPainter.tsx:185, modules/gutters/draw/AimLayer.tsx:127
- r — 3: modules/gutters/draw/EmptyHelp.tsx:31, modules/gutters/draw/PhotoDim.tsx:26, modules/gutters/draw/RulerCheck.tsx:27
- box.r — 1: modules/gutters/canvas/PickFlash.tsx:54
- plateR — 1: modules/gutters/draw/DrawScreen.tsx:3474
- NEST_OUTERS.inputWindow.r — 1: modules/gutters/draw/InputWindow.tsx:79
- radius.inner — 1: modules/gutters/draw/RulerCheck.tsx:35
- nestField — 1: modules/gutters/draw/Tape.tsx:413

### Значения оформления: прозрачность

Частый: **on3 ? 0 : 1** (5 из 25). Выбиваются:
- component.dimOpacity — 3: modules/gutters/draw/AimLayer.tsx:103, modules/gutters/draw/DrawScreen.tsx:2906, modules/gutters/draw/DrawScreen.tsx:3562
- planDim — 3: modules/gutters/draw/DrawScreen.tsx:1290, modules/gutters/draw/DrawScreen.tsx:3129, modules/gutters/draw/DrawScreen.tsx:3480
- o — 2: modules/gutters/canvas/SightMark.tsx:35, modules/gutters/canvas/SightMark.tsx:40
- near — 2: modules/gutters/canvas/SvgPainter.tsx:70, modules/gutters/canvas/SvgPainter.tsx:101
- box.w ? 1 : 0 — 2: modules/gutters/draw/DsFlag.tsx:19, modules/gutters/draw/HandPoint.tsx:45
- o.value — 1: modules/gutters/canvas/PickFlash.tsx:45
- S.hatchDark — 1: modules/gutters/canvas/SvgPainter.tsx:39
- pale("guard") — 1: modules/gutters/canvas/SvgPainter.tsx:67
- pale("old") — 1: modules/gutters/canvas/SvgPainter.tsx:74
- S.frameFill — 1: modules/gutters/canvas/SvgPainter.tsx:180
- 0 — 1: modules/gutters/canvas/UnderlayLayer.tsx:22
- ghostChip.w ? 1 : 0 — 1: modules/gutters/draw/DrawScreen.tsx:3391
- 1 — 1: modules/gutters/draw/RulerCheck.tsx:36

### Значения оформления: шрифт

Частый: **FS** (2 из 14). Выбиваются:
- LABEL_FONT — 2: modules/gutters/draw/DrawScreen.tsx:1357, modules/gutters/draw/DrawScreen.tsx:1390
- fs — 2: modules/gutters/draw/Tape.tsx:341, modules/gutters/draw/Tape.tsx:359
- font.families.bold font.families.medium — 2: modules/gutters/draw/Tape.tsx:342, modules/gutters/draw/Tape.tsx:359
- l.fs — 1: modules/gutters/canvas/SvgPainter.tsx:155
- font.families.medium font.families.semibold — 1: modules/gutters/canvas/SvgPainter.tsx:155
- font.families.semibold font.families.medium — 1: modules/gutters/draw/CornerSketch.tsx:79
- font.families.semibold — 1: modules/gutters/draw/CornerSketch.tsx:108
- font.size.title font.size.heading — 1: modules/gutters/draw/Tape.tsx:374
- font.families.bold — 1: modules/gutters/draw/Tape.tsx:374

### Значения оформления: время

Частый: **motion.durBase** (2 из 4). Выбиваются:
- 3 — 1: modules/gutters/canvas/PickFlash.tsx:41
- 2 3 — 1: modules/gutters/canvas/PickFlash.tsx:41

## Кнопки, поля, плашки, окна

| группа | мест | вариантов | самый частый | его мест | выбивается |
|---|---:|---:|---|---:|---:|
| Button | 31 | 19 | variant=secondary size=sm | 4 | 27 |
| TextField | 14 | 8 | type=number | 6 | 8 |
| Sheet | 14 | 1 | по умолчанию | 14 | 0 |
| FieldRow | 11 | 1 | по умолчанию | 11 | 0 |
| StatusChip | 10 | 3 | status=warn soft=true | 8 | 2 |
| IconButton | 9 | 1 | по умолчанию | 9 | 0 |
| ActionRow | 6 | 1 | по умолчанию | 6 | 0 |
| StatusNote | 6 | 2 | tone=warn | 5 | 1 |
| Banner | 4 | 4 | tone=info | 1 | 3 |
| FieldError | 3 | 1 | по умолчанию | 3 | 0 |
| Empty | 2 | 1 | по умолчанию | 2 | 0 |
| Press | 2 | 1 | по умолчанию | 2 | 0 |
| HelpButton | 1 | 1 | по умолчанию | 1 | 0 |
| ButtonPair | 1 | 1 | по умолчанию | 1 | 0 |
| OpenChoicesSheet | 1 | 1 | по умолчанию | 1 | 0 |
| LinkSheet | 1 | 1 | по умолчанию | 1 | 0 |
| ChecksSheet | 1 | 1 | по умолчанию | 1 | 0 |
| SameSheet | 1 | 1 | по умолчанию | 1 | 0 |
| DeleteMeasurementSheet | 1 | 1 | по умолчанию | 1 | 0 |
| EndSheet | 1 | 1 | по умолчанию | 1 | 0 |
| CornerSheet | 1 | 1 | по умолчанию | 1 | 0 |
| Modal | 1 | 1 | по умолчанию | 1 | 0 |
| Scrim | 1 | 1 | по умолчанию | 1 | 0 |
| PropertySheet | 1 | 1 | по умолчанию | 1 | 0 |

### Кнопки, поля, плашки, окна: Button

Частый: **variant=secondary size=sm** (4 из 31). Выбиваются:
- variant=over size=size1 — 3: modules/gutters/draw/ActionRow.tsx:24, modules/gutters/draw/ActionRow.tsx:25, modules/gutters/draw/ActionRow.tsx:28
- по умолчанию — 3: modules/gutters/draw/BarNumber.tsx:63, modules/gutters/draw/LengthBody.tsx:298, modules/gutters/draw/LinkSheet.tsx:185
- variant=primary size=bar — 2: modules/gutters/draw/ActionRow.tsx:44, modules/gutters/draw/RulerCheck.tsx:46
- variant=ghost — 2: modules/gutters/draw/BarNumber.tsx:62, modules/gutters/draw/LengthBody.tsx:297
- variant=over — 2: modules/gutters/draw/DrawScreen.tsx:3531, modules/gutters/draw/DrawScreen.tsx:3552
- variant=secondary — 2: modules/gutters/draw/LinkSheet.tsx:244, modules/gutters/draw/PhotoDim.tsx:44
- size=bar full=true — 2: modules/gutters/draw/NewDrawingAsk.tsx:52, modules/gutters/draw/OpenChoicesSheet.tsx:46
- variant=over size=bar — 1: modules/gutters/draw/ActionRow.tsx:43
- variant=over size=sm — 1: modules/gutters/draw/AimLayer.tsx:132
- variant=over size=phone — 1: modules/gutters/draw/DrawScreen.tsx:3274
- variant=outline size=phone — 1: modules/gutters/draw/DrawScreen.tsx:3279
- variant=winShown || acts /* a part is picked: what is done now is in size=bar — 1: modules/gutters/draw/DrawScreen.tsx:3298
- variant=winShown || acts || !drawing.runs.length /* nothing drawn ye size=bar — 1: modules/gutters/draw/DrawScreen.tsx:3301
- variant=ghost size=sm — 1: modules/gutters/draw/DrawScreen.tsx:3330
- variant=secondary tone=bad — 1: modules/gutters/draw/PhotoDim.tsx:45
- variant=secondary size=phone — 1: modules/gutters/draw/PlanStart.tsx:10
- variant=secondary size=bar — 1: modules/gutters/draw/RulerCheck.tsx:45
- variant=secondary full=true — 1: modules/gutters/draw/SameSheet.tsx:50

### Кнопки, поля, плашки, окна: TextField

Частый: **type=number** (6 из 14). Выбиваются:
- type=integer — 2: modules/gutters/draw/CornerSketch.tsx:127, modules/gutters/draw/CornerSketch.tsx:128
- type=text — 1: modules/gutters/draw/AttrPanel.tsx:635
- type=frac ? "fraction" : "integer" — 1: modules/gutters/draw/LengthBody.tsx:174
- type=search — 1: modules/gutters/draw/LinkSheet.tsx:176
- type=phone — 1: modules/gutters/draw/LinkSheet.tsx:182
- type=email — 1: modules/gutters/draw/LinkSheet.tsx:183
- type=name — 1: modules/gutters/draw/LinkSheet.tsx:184

### Кнопки, поля, плашки, окна: StatusChip

Частый: **status=warn soft=true** (8 из 10). Выбиваются:
- status=ok soft=true — 1: modules/gutters/draw/CornerSketch.tsx:198
- status=held ? "ok" : "neutral" — 1: modules/gutters/draw/HandPoint.tsx:47

### Кнопки, поля, плашки, окна: StatusNote

Частый: **tone=warn** (5 из 6). Выбиваются:
- tone=ok — 1: modules/gutters/draw/ChecksSheet.tsx:144

### Кнопки, поля, плашки, окна: Banner

Частый: **tone=info** (1 из 4). Выбиваются:
- tone=warn — 1: modules/gutters/draw/DrawScreen.tsx:3320
- tone=warn compact=true — 1: modules/gutters/draw/DrawScreen.tsx:3338
- tone=info compact=true — 1: modules/gutters/draw/DrawScreen.tsx:3359

## Вписано руками

| файл:строка | свойство | значение |
|---|---|---|
| modules/gutters/canvas/GridLayer.tsx:38 | width | 2 |
| modules/gutters/canvas/GridLayer.tsx:38 | height | 2 |
| modules/gutters/canvas/GridLayer.tsx:39 | width | 2 |
| modules/gutters/canvas/GridLayer.tsx:39 | height | 2 |
| modules/gutters/canvas/GridLayer.tsx:41 | strokeWidth | 4 |
| modules/gutters/canvas/GridLayer.tsx:42 | strokeWidth | 2 |
| modules/gutters/canvas/PickFlash.tsx:41 | duration | 3 |
| modules/gutters/canvas/PickFlash.tsx:41 | duration | 2 3 |
| modules/gutters/canvas/PickFlash.tsx:51 | width | 2 |
| modules/gutters/canvas/PickFlash.tsx:51 | height | 2 |
| modules/gutters/canvas/PickFlash.tsx:54 | width | 2 |
| modules/gutters/canvas/PickFlash.tsx:54 | height | 2 |
| modules/gutters/canvas/RulerLine.tsx:21 | width | 2 |
| modules/gutters/canvas/RulerLine.tsx:21 | height | 2 |
| modules/gutters/canvas/RulerLine.tsx:24 | strokeWidth | 2 |
| modules/gutters/canvas/SightMark.tsx:17 | width | 2 |
| modules/gutters/canvas/SightMark.tsx:17 | height | 2 |
| modules/gutters/canvas/SightMark.tsx:19 | strokeWidth | 2 |
| modules/gutters/canvas/SightMark.tsx:20 | strokeWidth | 2 |
| modules/gutters/canvas/SightMark.tsx:35 | strokeWidth | 2 |
| modules/gutters/canvas/SvgPainter.tsx:59 | strokeWidth | 2 |
| modules/gutters/canvas/SvgPainter.tsx:89 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:89 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:90 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:90 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:91 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:91 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:114 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:114 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:114 | strokeWidth | 2 |
| modules/gutters/canvas/SvgPainter.tsx:116 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:116 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:129 | strokeWidth | 2 |
| modules/gutters/canvas/SvgPainter.tsx:141 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:141 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:176 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:176 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:185 | width | 2 |
| modules/gutters/canvas/SvgPainter.tsx:185 | height | 2 |
| modules/gutters/canvas/SvgPainter.tsx:189 | strokeWidth | 2 |
| modules/gutters/canvas/SvgPainter.tsx:192 | strokeWidth | 2 |
| modules/gutters/canvas/UnderlayLayer.tsx:28 | width | 2 |
| modules/gutters/canvas/UnderlayLayer.tsx:28 | height | 2 |
| modules/gutters/draw/AimLayer.tsx:103 | strokeWidth | 2 |
| modules/gutters/draw/AimLayer.tsx:122 | strokeWidth | 2 |
| modules/gutters/draw/AimLayer.tsx:127 | width | 2 |
| modules/gutters/draw/AimLayer.tsx:127 | height | 2 |
| modules/gutters/draw/AimLayer.tsx:127 | rx | 2 |
| modules/gutters/draw/AttrPanel.tsx:677 | bottom | 12 |
| modules/gutters/draw/CornerSketch.tsx:96 | strokeWidth | 2 |
| modules/gutters/draw/CornerSketch.tsx:107 | strokeWidth | 2 |
| modules/gutters/draw/DrawScreen.tsx:3222 | strokeWidth | 2 |
| modules/gutters/draw/DrawScreen.tsx:3426 | top | 2 |
| modules/gutters/draw/DrawScreen.tsx:3439 | borderWidth | 2 |
| modules/gutters/draw/DsFlag.tsx:21 | width | 100% |
| modules/gutters/draw/DsFlag.tsx:21 | height | 100% |
| modules/gutters/draw/DsFlag.tsx:22 | strokeWidth | 2 |
| modules/gutters/draw/EmptyHelp.tsx:30 | width | 100% |
| modules/gutters/draw/EmptyHelp.tsx:32 | width | 100% |
| modules/gutters/draw/EmptyHelp.tsx:36 | width | 100% |
| modules/gutters/draw/EmptyHelp.tsx:47 | width | 100% |
| modules/gutters/draw/ghostChip.ts:32 | left | 2 |
| modules/gutters/draw/ghostChip.ts:32 | top | 2 |
| modules/gutters/draw/HandPoint.tsx:23 | width | 100% |
| modules/gutters/draw/HandPoint.tsx:23 | height | 100% |
| modules/gutters/draw/HandPoint.tsx:24 | strokeWidth | 2 |
| modules/gutters/draw/HandPoint.tsx:45 | left | 2 |
| modules/gutters/draw/HandPoint.tsx:45 | top | 2 |
| modules/gutters/draw/InputWindow.tsx:75 | width | 2 2 |
| modules/gutters/draw/InputWindow.tsx:75 | maxWidth | 100% |
| modules/gutters/draw/LengthBody.tsx:173 | width | 2 |
| modules/gutters/draw/PhotoDim.tsx:26 | width | 100% |
| modules/gutters/draw/RulerCheck.tsx:27 | width | 50% 100% |
| modules/gutters/draw/RulerEnds.tsx:43 | left | 2 |
| modules/gutters/draw/RulerEnds.tsx:43 | top | 2 |
| modules/gutters/draw/Tape.tsx:331 | strokeWidth | 2 |
| modules/gutters/draw/DrawLegend.tsx:23 | View | 2 |
