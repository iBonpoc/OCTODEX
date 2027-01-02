/**
 * OCTODEX design tokens (from the founder's "Naryad" design system) — single source of truth for the app (iOS, Android, tablet, web).
 * Mirrors design/gorix-ds/tokens/{foundation,components,theme,status}.css one to one.
 * Rule: no component may use a value that is not here. Change a token → it changes everywhere.
 */
export * from "./icons";
export { extraIcons } from "./extraIcons";

/* ---------- foundation.css ---------- */
export const font = {
  /** founder 18.12 (#4694): «Перейти на Inter» — was Manrope (21.11, #2350); Inter has Cyrillic, tabular figures, and reads at 13 */
  family: "Inter",
  /** RN needs one family per weight (custom fonts ignore fontWeight on Android). */
  families: {
    regular: "Inter_400Regular",
    medium: "Inter_500Medium",
    semibold: "Inter_600SemiBold",
    bold: "Inter_700Bold",
  },
  /** visual language v2 (design/gorix-ds/GORIX-DS.md §12.12 «Визуальный язык числами», founder 21.11): the screen title 30/600, a tile's figure
   *  26/700 (two in a row) and `figureSm` 18/700 (three in a row), a card 17/700, text 15/500–600, the second line 13/500, a caption 12/600;
   *  not more than five sizes on one screen */
  size: { display: 30, title: 22, heading: 17, body: 15, button: 15, caption: 13, micro: 12, input: 16, figure: 26, figureSm: 18 },
  /** letter spacing as a share of the size (em): the screen title −0.02 em, a figure −0.01 em (DS) */
  tracking: { display: -0.02, figure: -0.01 },
  lineHeight: { tight: 1.15, body: 1.45, snug: 1.35 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700" },
  /** Minimum readable text size (DS rule 6). */
  minSize: 12,
  /** Dynamic Type: small labels that sit in a fixed shape (tab labels, StatusPill, QuickActions, a day pill) grow at most this much (BUILD-SPEC §0) */
  labelMaxScale: 1.5,
  /** a one-line screen title (`T fit`): shrinks to at most this part of its size before it is cut (30 → 22,5; the founder 21.11, #2350) */
  fitMinScale: 0.75,
  /** #4593 (founder 17.12, #4588 п.5 А): an object's big title wraps to this many lines at full size before it shrinks */
  fitLines: 2,
  /** … and to this many with a large system text size (from `fitLinesLargeFrom`) */
  fitLinesLarge: 3,
  fitLinesLargeFrom: 1.3,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;
/** half steps (foundation.css --space-hair / --space-tight): label↔value inside a tile, gap in a chip */
export const spaceHalf = { hair: 2, tight: 6 } as const;
/** the rhythm of a screen (DS §12.12, founder 21.11): the screen's side padding 16, between cards 8, inside a card 16 (its rows 12),
 *  between blocks 12, a block's title → its content 8 (#5113: less than between blocks, so a title stays with its own block) */
export const rhythm = { screen: 16, cardGap: 8, cardPad: 16, rowGap: 12, blockGap: 12, headGap: 8 } as const;

/** #4694, #4710 (founder 18–19.12.2026: «одна форма», «весь дизайн в токенах по ролям, меняется в одном месте»): a corner is the
 *  token of its ROLE, never a number, a pill or a height / 2 in a component — the shape changes here, once. One radius per role,
 *  wherever the part sits (screen, sheet, card): the nesting rule (§6.1а) no longer applies to controls. Values — SPEC 18.12 «Shape». */
export const radius = {
  /** controls 40–52 high: buttons, the bottom bar's buttons, «＋» */
  button: 12,
  /** fields, search, the stepper, the % · $ field */
  field: 12,
  /** an icon button (the header's ‹ ⋯, a row's icon button) */
  iconButton: 12,
  fab: 12,
  toast: 12,
  /** ≤ 36 high: filters / chips, view tabs, a segment and its inner choice, a status badge, a tooltip */
  filter: 8,
  tab: 8,
  segment: 8,
  badge: 8,
  tip: 8,
  /** the checkbox 22 */
  checkbox: 6,
  /** #4789: a word's plate on a drawing, ≤ 20 high (a run's length, a corner's degrees) — a bigger corner makes it a capsule */
  canvasLabel: 4,
  /** a surface inside a card (a tile, an icon square, an inner block) */
  inner: 12,
  /** cards and list groups */
  card: 16,
  /** a sheet's top corners */
  sheet: 24,
  /** round only — a circle at any side (DS §6.1): avatar, status dot, unread count, radio, the done circle (the switches are rounded squares, #5349) */
  round: { avatar: 999, dot: 999, count: 999, radio: 999, done: 999 },
  /** a legacy capsule — only the niche module's own canvas and `src/nav/**` until their own PRs (#4694; the guard `radiusRoles.test.ts`) */
  pill: 999,
  /** legacy — the same: the niche module moves to `filter` in its PR (7857753905) */
  chip: 999,
  /** DS §6.1а (#4045): a nested surface's corner is never sharper than this — the formula's floor (the shift lead, 10.12.2026) */
  nestMin: 4,
} as const;

/** DS §6.1а (founder 10.12.2026, #4044, #4045; craft.gustavofior.com/nested-border-radius): a surface inside another one rounds
 *  by the outer radius minus the gap between their edges (the padding + the outer frame), not under `radius.nestMin`.
 *  Capsules and circles (`radius.pill`, h / 2) are not under it: they have no corner. */
export function nestedRadius(outer: number, pad: number, border = 0): number {
  return Math.max(radius.nestMin, outer - pad - border);
}

export const size = {
  controlSm: 28,
  controlMd: 32,
  field: 34,
  hitMin: 44,
  /** Android touch target (Google Play / Material 48 dp) */
  hitMinAndroid: 48,
  /** visible button on a phone (--control-lg / --control-md-phone) */
  /** founder 21.11 (#2350): «кнопку 50 я бы не делал» — compact 40, the touch zone stays 44 */
  controlLg: 40,
  controlMdPhone: 36,
  fieldPhone: 44,
  // #2350: основной размер значков 24 (основатель 21.11.2026: «измени на 24, не 22»); всё ×1,2 от прежних 12/16/20/24
  iconXs: 14,
  iconSm: 18,
  iconMd: 25,
  iconLg: 28,
  iconStroke: 1.75,
  statusbarH: 44,
  tabbarH: 56,
  safeBottom: 34,
  fab: 52,
  /** list rows (clients, dropdown items, price list) — not buttons */
  rowMin: 48,
  rowMax: 60,
} as const;

export const motion = {
  durFast: 160,
  durBase: 220,
  durSlow: 350,
  /** a press held this long is a long press (iOS 0.5 s): the canvas takes an end or a corner by it (founder 12.11, #818) */
  longPressMs: 500,
  /** #4864 (DS Б6): the hover tip waits this long under a mouse before it shows (a keyboard focus shows it at once) */
  tipDelayMs: 500,
  /** a second tap on the same object within this is a double tap (app-only like longPressMs; = the toast's arm time): the canvas opens properties by it (spec 33, #1273) */
  doubleTapMs: 300,
  /** a downspout just put blinks this many beats (off, on, …) and only then its sheet opens (founder 16.11, #1763: «вначале
   *  моргнул, помигал, а потом открылось меню… полсекунды»); app-only like doubleTapMs; reduce motion — no blink, the sheet at once */
  blinkSteps: 4,
  /** one beat of that blink, ms: blinkSteps × blinkStepMs = 0.5 s */
  blinkStepMs: 125,
  durChart: 900,
  /** DS §14 (Ш III-1): a press shrinks the control this fast, ms (the release is the spring) */
  durPress: 80,
  easeOut: [0.2, 0.8, 0.2, 1] as const,
  /** DS §18.2 (#1394): a fade-out that starts gently and ends at full speed — the launch layer leaving */
  easeIn: [0.4, 0, 1, 1] as const,
  /** components.css --ease-spring (overrides foundation's .3,1.4,.5,1) */
  easeSpring: [0.3, 1.25, 0.5, 1] as const,
  easeLiquid: [0.3, 1.35, 0.5, 1] as const,
  /** DS §14.2 (#brand): the mark's own curves — a symmetric ease for the loop and the dot's way; the way of a quick launch; the fold */
  easeInOut: [0.45, 0, 0.55, 1] as const,
  easeBrandWay: [0.4, 0, 0.6, 1] as const,
  easeBrandFold: [0.45, 0, 0.35, 1] as const,
  liquidStretch: 160,
  liquidSettle: 420,
  pressScale: 0.95,
  /** DS §14.6 (Н-28): a lifted card / row grows to this scale and tilts by `liftTilt` degrees */
  liftScale: 1.05,
  liftTilt: -2,
  /** DS §14 (Н-10): a menu grows from this scale to 1 when it opens */
  menuScale: 0.96,
  /** DS §14 (Н-11): a dialog shrinks from this scale to 1 when it opens */
  alertScale: 1.06,
  /** DS §14.2 (Н-26): one pulse of a skeleton, ms */
  skeletonCycle: 1800,
  /** DS §13 (#5132): a skeleton once shown stays at least this long, ms — data that comes right after does not blink it */
  skeletonMinMs: 500,
  /** Reanimated spring roughly equal to the CSS spring curve above. */
  spring: { damping: 16, stiffness: 220, mass: 0.9 },
  toastUndoMs: 5000,
  /** DS §15.2 (Н-02): a plain toast stays this long, ms */
  toastInfoMs: 2600,
  /** DS Б8 (Н-06): a toast with an action stays this long for a screen-reader user */
  toastUndoA11yMs: 10000,
  /** DS §13 (Н-07): a spinner / skeleton shows only after this delay, so a fast load does not flash */
  spinnerDelayMs: 300,
  /** DS §7.4 (Н-37): a button in loading says «failed» after this long */
  actionTimeoutMs: 10000,
  /** app-only: «Отменить» on a toast ignores taps this long after it shows — the second tap of a double tap
   *  must not undo what the first one made (reduced motion shows the toast at once, under the finger) */
  toastArmMs: 300,
  /** #5562 (rule 5): a button for money or for good that comes up where the finger has just pressed («Далее» → «Вернуть») takes no
   *  press for this long: the second tap of a double one never reaches it */
  stepArmMs: 500,
  /** app-only (DS §14.1, #5132): a tab press waits for the native side, and the stack stays without its slide, no longer than this, ms —
   *  a guard, not a length anyone sees (both usually end within a frame or two) */
  tabJumpGuardMs: 1000,
  /** app-only (spec 24 A4): delay between columns / bars growing one after another */
  chartStagger: 40,
  /** DS §14.2 (#brand): the GoRix mark's splash, ms — longer than a chart's growth (durChart), only here */
  durBrand: 1600,
  /** DS §18.2 (#1156): the short launch on GR (the dot drives in), the dot fading at the ends of the wait's loop,
   *  the intro's pause and its fold GoRix → GR — only the brand */
  durBrandQuick: 600,
  durBrandEdge: 120,
  durBrandPause: 150,
  durBrandFold: 450,
  /** DS §18.2 (#1394): the launch keeps the mark still this long; only a longer load shows the wait with its word */
  durBrandHold: 1000,
  /** DS §18.2 (#1394): the launch layer's mark grows to this while it fades into the first screen */
  brandExitScale: 1.06,
  /** DS §18.2 v4.4 (#1394): the layer's fade waits this long after the mark starts growing — the growth is seen */
  brandExitFadeDelay: 60,
  /** DS §18.2 v4.4: the dot's one soft bounce on its place (up, down, a light squash); the lift — a share of the dot's
   *  diameter, the squash — of its size */
  durBrandBounce: 380,
  brandBounceLift: 0.6,
  brandBounceSquash: 0.15,
  /** DS §18.2 v4.4: the first launch after install (the dot along the G, the bounce, the exit) takes no longer */
  durBrandFirstMax: 1200,
  /** DS §18.2 v4.4: a wait once shown stays at least this long — the word does not flash */
  durBrandWaitMin: 500,
} as const;

export const z = { /** DS §14.6: the plain level — under its neighbours */ under: 0, /** just above its neighbours (a layer that covers, a dragged row's siblings) */ over: 1, /** DS §14.6: the row in a hand, above `over` */ dragged: 2, nav: 2, fab: 4, scrim: 5, sheet: 6, modal: 7, toast: 8, /** DS §14.6 (Н-27): a lifted card — above the neighbours, below the chrome */ lift: 3 } as const;

/** DS §14.6 (Н-28, Н-87): the numbers of a drag — app-only tokens (not in the DS css) */
export const gesture = {
  /** a finger holds a folded card / row this long to lift it (otherwise it is a scroll) */
  dragHoldMs: 230,
  /** a finger stands this long on the canvas and then draws; going at once it moves the drawing (#5707) — shorter than `motion.longPressMs`, which picks a part up */
  drawHoldMs: 250,
  /** a mouse (or a handle) moves this far to start a drag, px */
  dragStart: 5,
  /** near the top / bottom edge of the screen this wide the page scrolls while a row is held, px */
  autoScrollEdge: 64,
  /** the fastest the page scrolls at the very edge while a row is held, px a frame (the speed grows with the depth squared) — DS §14.6 */
  autoScrollMax: 18,
  /** a held row's place changes only once its middle is this far past a neighbour's middle (no flicker between two places), px */
  slotHysteresis: 6,
  /** a finger moves this far and the gesture is «taken» (swipe of a row, sheet body, back swipe), px — DS §14.6, Н-19 */
  slop: 10,
  /** a full row swipe, once armed, is let go only this far back inside its line (no flicker on the line), px — DS Б13 п.2 */
  swipeFullHysteresis: 10,
  /** a row swipe starts no closer than this to the left edge of the screen: nearer is the system «back», px — DS Б13 п.2 */
  edgeGuard: 24,
} as const;

/* ---------- components.css ---------- */
export const component = {
  /** DS §12.12: the phone's capsule 40, the icon in it `glyph` 22 */
  button: { sm: 32, md: 36, phone: 40, hit: 44, glyph: 22 },
  field: { h: 40, phone: 44 },
  /** #3430 (founder 02.12, #3478 «подпись поля уезжает вверх»; «делаем 44», «смещение должно уходить за поле»): the label sits inside
   *  the field and, on focus / value, goes onto the frame's top line at `labelScale`; the frame is cut under it with `notchPad` of air
   *  each side; the focus frame `focusW` wide, in the theme colour `focus`. The field keeps 44 / 40. */
  floatField: { labelScale: 0.75, notchPad: 4, focusW: 2 },
  chip: { h: 24, px: 10 },
  /** DS §12.12: the segment 36 high, radius 18 (a pill), the track 3 inside; the chosen one is a 15-radius pill (`h / 2 − pad`), text 13/600 */
  segmented: { h: 36, pad: 3 },
  /** DS §8.7а (founder 23.11, MAP §12 п.8): a totals row «Скидка / Налог / Депозит» — the value field right in the row, `fieldW` wide; the sum a right-aligned column `sumW` (the fields of the rows stand in one column) */
  modeRow: { fieldW: 96, sumW: 80, titleW: 112 },
  /** DS §8.7а (#2954, founder 26.11: «маленький переключатель… как тоггловый: процент влево, вправо доллар, по центру серый
   *  выключенный»): the totals row's switch as a toggle — a track of `cell` per position, `h` high, the knob `knob`; the whole
   *  toggle answers (each position a zone `cell` × 44); one line on 390: word (flex, ≥ `titleMinW`) · toggle · field `fieldNarrowW` · sum */
  modeToggle: { cell: 30, h: 30, knob: 24, dot: 4, titleMinW: 64, fieldNarrowW: 80, sumMinW: 60 },
  /** a tab of a screen (pill); `fadeW` — the row of view tabs fades this wide at an edge that has more tabs past it (DS §9 А1п, #1343) */
  tab: { h: 30, fadeW: 32 },
  /** #5644: the count circle after the word of a tab or a filter chip (`ui/countCircle`) */
  count: { h: 18 },
  /** DS §9 А5 (spec 56 §3.3, wave 1а): the knob 18 (was 16), pad 2 inside the 1-px edge */
  switch: { w: 42, h: 24, knob: 18 },
  help: { visible: 18, icon: 11 },
  tip: { fs: 13, px: 8, py: 4, radius: radius.tip, max: 220, gap: 6, /** mouse events this soon after a touch are the browser's emulation of the tap, not a mouse */ touchIgnoreMs: 800 },
  fab: 52,
  dockBtn: 40,
  /** the canvas toolbar that folds out (DS §19а, #5559): an option's `word` 11 on a line `wordLine` 12 (`wordTrack`, em) under its picture's place `pic` high —
   *  the one word of the app under 12: the longest one («Corrugated») stands whole in the plate's 60, and the whole name is said in the plate above;
   *  `bar` — the storey's colour under «Эт N»; `mark` — the corner on a cell whose press folds the row out */
  toolbar: { word: 11, /** a column at a side of the screen is 60 inside: «Corrugated» with its frame stands at this size only */ wordCol: 10, wordLine: 12, wordTrack: -0.02, pic: 24, /** an option: the picture and its word in one square, the frame round both */ cell: 56, bar: { w: 24, h: 3, r: 2 }, mark: 7 },
  /** a module's tape measure: px between two marks, 1/16″ or 1 mm — stretched over a real tape so a finger can hit a mark (founder 13.11.2026, #1315: «чуть растянутая, ничего страшного») */
  tapeTick: 16,
  sheetRadius: radius.sheet,
  modalW: 380,
  /** DS Б3 (Н-04): the confirm dialog's max width */
  alertMaxW: 340,
  /** DS Б1 (Н-08): a sheet of medium height is this share of the screen */
  sheetMediumRatio: 0.5,
  /** DS Б6 (Н-09): a popover's width */
  popoverW: 360,
  panelW: 360,
  /** side menu on 820/1280 (docs/specs/13 §2.5): icon rail with labels / the open menu. Not in the DS css yet (BACKLOG). */
  navRail: 72,
  navMenu: 232,
  paletteW: 560,
  avatar: { sm: 28, md: 36 },
  /** company logo preview (settings, client page, PDF) */
  logo: 96,
  stepDot: 10,
  /* ---- app-only tokens (not in the DS css yet; same style, keep here so components never use raw numbers) ---- */
  /** company logo stored size, px (image processing) */
  logoPx: 256,
  /** a signature stroke, px (the pad, the full-screen pad, the preview) */
  signStroke: 2.4,
  /** app-only (#2215): the smooth pen — the stroke's width from the finger's speed (segment length per sample, in field px):
   *  ≤ `slow` px → `thick` × signStroke, ≥ `fast` px → `thin` × signStroke; the width follows by `follow` per sample (no jumps)
   *  and is drawn in `levels` steps (one path per step) */
  signInk: { thin: 0.6, thick: 1.3, slow: 2, fast: 24, follow: 0.35, levels: 5 },
  /** «Ещё» on 820/1280: one column of menu rows, not wider than the palette (spec 25) */
  menuListMax: 560,
  /** charts of «Сегодня» (spec 24 A3; «Наряд» prototype column bars r8 / min 4 / muted .55, track 8; height 130 → 120 for the phone) */
  chart: { h: 120, barRadius: 8, barMin: 4, track: 8, mutedOpacity: 0.55 },
  /** compact row (lines of an estimate, small lists) */
  rowCompact: 40,
  /** signature pad, receipt photo */
  mediaH: 160,
  /** scroll area inside a bottom sheet: list / form */
  sheetListMax: 380,
  sheetFormMax: 560,
  /** narrow numeric field (qty in a kit) */
  qtyFieldW: 72,
  /** the name column of a part's count row «Elbow A · 75° ⌄ · − n +» (a module window, v43): the row's fields stand in one column */
  countRowLabelW: 92,
  /** value column of a stepper */
  stepperValueW: 56,
  /** the same, in a row that has the room of a field beside it (a part's count row) */
  stepperValueCompactW: 28,
  /** two side by side (founder 21.11.2026, #2350: «две кнопки в столбик — две кнопки в ряд… селекторы… в ряд, если помещаются»; DS §7.4):
   *  `labelMax` — the longest label (characters) a button of a pair may have and still stand in a row; `charEm` — the average width of a
   *  button character as a share of `size.button` (Manrope, Latin and Cyrillic), to tell if a label fits its half; `fieldMin` — the
   *  narrowest a field of a `FieldRow` may be (a date «Wed, Nov 18», a time «12:45 PM» with the chevron) */
  pair: { labelMax: 16, charEm: 0.62, fieldMin: 150 },
  /** sheet grabber */
  grabber: { w: 36, h: 4 },
  /** progress bar of Steps */
  stepBar: 4,
  /** colored status edge on cards */
  statusEdge: 3,
  /** #4591 (founder 17.12, #4588 п.3 А): the urgent frame — a NowCard waiting on someone (warn, past 15 min / overdue — bad); one per screen, never in a list row */
  urgentFrame: 2,
  /** selected card / drop target border */
  selectedBorder: 2,
  /** the small shadow of a raised «Заливка» (the chosen segment, tab, chip): DS «Выделение выбранного», foundation.css --shadow-sm */
  shadowSm: { offsetY: 2, radius: 8, opacity: 0.25, /** Android has no shadow* props: the same lift as `elevation` (app-only, not in the CSS) */ elevation: 2 },
  /** a button under a swiped row: width (DS Б13, Н-23); `full` — the share of the card for a full swipe (common lists, after 1.0; the estimate has none) */
  swipeAction: { w: 80, full: 0.6 },
  /** DS §18.2 (#1156): the GoRix mark («Страницы нет», «Новая компания»), the full-screen wait, the «О приложении» logo, the splash, the first-launch intro */
  brand: { mark: 48, wait: 56, about: 160, splash: 120, intro: 200 },
  /** DS §8.3 (#1307): the open estimate line's numbers in one row — the quantity and the unit narrow, the price takes the rest */
  estRow: { qty: 96, unit: 88 },
  /** #4692 (SPEC «Вёрстка шаблона», 18.12): the card's bottom bar `CardBar` — buttons `h` high; Call · Text · Route `side` wide each,
   *  their icon `icon` over the 12 label; the yellow main takes the rest, its words `mainText`/700; the hint's icon `hintIcon`;
   *  the bar's padding `padTop` over, `padBottom` under (the home bar; a larger device inset wins). Corners — `radius.field`. */
  cardBar: { h: 52, side: 44, icon: 20, mainText: 16, hintIcon: 15, padTop: 8, padBottom: 30 },
  /** hairline border */
  hairline: 1,
  /** drag preview handle */
  dragHandle: 16,
  /** the shadow of a lifted card or row at full lift (opacity) */
  liftShadow: 0.35,
  /** checklist checkbox */
  checkbox: { size: 22, radius: radius.checkbox, border: 1.5 },
  /** gap between photo thumbnails */
  /** photo thumbnail side */
  photoThumb: 72,
  /** bottom sheet: share of the screen height before it is pulled up to full height */
  sheetHeightRatio: 0.88,
  /** bottom sheet release rule (DS Б1, from iOS 26.2 measurements, #1163): the sheet goes where it would be in
   *  `sheetProjectMs` ms (drag + speed × time) — past `sheetDismissRatio` of its height it leaves, else it comes back;
   *  below `sheetSlowVelocity` (pt/ms) the speed does not count; from `sheetFlickVelocity` (pt/ms) down it always leaves */
  sheetDismissRatio: 0.5,
  sheetProjectMs: 100,
  sheetSlowVelocity: 0.25,
  sheetFlickVelocity: 1,
  /** bottom sheet: pull up this far (pt) to open it to full height */
  sheetExpandDrag: 60,
  /** bottom sheet body: a downward move this long (pt) at the top of the scroll becomes a swipe to close, not a tap */
  sheetBodySlop: 10,
  /** DS Б8 (#5478): a toast swiped aside leaves past this share of its width (with the sheet's `sheetProjectMs` and
   *  `sheetSlowVelocity`), or on a flick from `toastFlickVelocity` pt/ms — lighter than the sheet's: the plate is small */
  toastSwipeRatio: 0.35,
  toastFlickVelocity: 0.5,
  /** width of the countdown ring around the toast Undo button */
  toastRing: 2,
  /** widest "‹ Parent" back button in a header */
  backMax: 220,
  /** DS §8.14 «шаг с картинкой» (#5582): a picture of another site is drawn at most this wide — a phone's own width */
  guidePictureMax: 390,
  /** widest crumb in the header trail ("Today › Clients › …"); longer names end with "…" */
  crumbMax: 160,
  /** dimmed element: disabled control, day outside the shown month */
  dimOpacity: 0.45,
  /** iOS-style menu that opens at the control (status, quick choices) */
  menuW: 240,
  /** a menu shows at most this many rows (the last one half — it scrolls); a longer list is a PickerSheet (DS А2, #1164) */
  menuMaxRows: 6.5,
  /** choosing a value (DS §9б, council 23.11.2026, #2412): the value menu is as wide as its words — `menuW`…`menuMaxW`, `menuGap` under
   *  the field; a list (not a menu) opens past `menuMaxItems` items (6 — every row of a menu seen whole, DS Б0, #3635) or with the
   *  big system text (`fontScale` ≥ 1,35), or for a label longer than `menuMaxChars`, or when a row has a picture;
   *  search from `searchFrom`; the picture of a part `thumb`; a colour's sample — `swatchField` in the field, `swatchRow` in the list */
  select: { menuMaxW: 280, menuGap: 6, menuMaxItems: 6, menuMaxChars: 22, searchFrom: 13, thumb: 40, swatchField: 18, swatchRow: 24 },
  /** a part that opens under its heading (`Collapsible`, DS §12): the picture at the heading's right — a page of the drawing in an
   *  estimate (#4022, a module) — `preview.w` × `preview.h`; the tap on it opens the part like the heading */
  collapsible: { preview: { w: 64, h: 40 } },
  /** arc colour picker (DS §9б.6а, sample S20, #3218; founder 02.12 #3555 «образцы большие… чтоб их сильнее было видно»; designer brainstorm
   *  #3611): a card like a paper paint chip — the colour fills it, the name on a `strip.h` band at its foot; on a phone the card is `phoneShare`
   *  of the width (not wider than `card.w`), `card.h` / `card.w` tall; the cards ride an arc `stepDeg` apart whose step is the card's width (`arcFor`), the side ones
   *  shrink to `minScale` (on a phone they peek ≈ 30 at the edges: the arc length of a step ≈ the card). A tap on the centre card opens the full-screen sample. Snap — `motion.spring` */
  arcPicker: { card: { w: 300, h: 375 }, phoneShare: 0.72, strip: { h: 64 }, stepDeg: 7, minScale: 0.85 },
  /** list cards (docs/specs/06-list-cards.md): option row in a picker sheet; narrowest figure tile */
  rowOption: 48,
  /** a row of a choice window (DS §9в, #3388, #3429): `ChoiceRow` 48 (`rowOption`), with a subtitle `sub` 56; on the left an icon `iconMd` 25
   *  or an avatar `avatar` 32 */
  choiceRow: { sub: 56, avatar: 32 },
  tileMin: 78,
  /** choice controls (DS §9, spec 56 wave 1а): a tile of `OptionTile` (≈ 100 × 76, not wider than 120 — the row stays left on 1280, А2б); the «⊖» of a repeated value — visible 22,
   *  the zone 44 (А14а); its label button — not wider than 110 (the row on 390: ⊖ 36 + label 110 + 8 + field 204) */
  optionTile: { h: 76, maxW: 120, picture: 46, pictureCrop: 18, pictureLine: 2, pictureH: 96 },
  valueIcon: 22,
  valueLabelMax: 110,
  /* ---- DS §12.11 (docs/design/BUILD-SPEC.md §1, BUILD-PLAN §1 поток А; approved by the lead №21, 21.11.2026) ---- */
  /** GroupedList / ListRow: a row from `h` 56 (initials 36 · title 15 · line 13); separators start `inset` 64 from the left (past the initials) */
  /** `timeW` — the hour column of a row («8:30», as in the Plan; GroupRow `lead={{ time }}`); `timeStackW` — the calendar's hour column
   *  («8:30 AM» by TimeStack lg, GroupRow `lead={{ time, stack }}`, План «День» / «Неделя»): 60 holds «12:30» 17/700 tabular (48) + 2 +
   *  the AM/PM column (7) with a margin (#3655, measured at 390). Both are MINIMUM widths: a larger system text grows the column (DS §4.3) */
  listRow: { h: 56, inset: 64, timeW: 52, timeStackW: 60 },
  /** StatTile (DS §12.12): two in a row `h` 112 (figure 26), three in a row `hSm` 92 (figure 18); the icon `glyph` 18 in a circle `icon` 28
   *  top left, the word 12 over the figure, the unit 12 paler; one tile of a screen may be the yellow one */
  statTile: { h: 112, hSm: 92, icon: 28, glyph: 18 },
  /** DayStrip (DS §12.12): pills 46 × 64 (radius 23), 7 fill the 358 row with `gap` 6; the day 12/600 over the number 17/700, the «есть выезды» dot `dot` 4 */
  dayPill: { w: 46, h: 64, dot: 4, gap: 6 },
  /** StatusPill: 24 high (`chip.h`), radius 12, the icon `icon` 16 and the word 13/600, padding `padL` 7 · `padR` 9; the badge that opens the
   *  status menu (`StatusMenu`, DS А10) — `hMenu` 32 high with a field's frame, so it reads as a thing to press */
  statusPill: { icon: 16, padL: 7, padR: 9, hMenu: 32 },
  /** checklist with progress (DS §9 А4, sample S41 Task Progress Card, founder 02.12 #3480 «Сделано 3 из 7. Полоса прогресса.»; designer
   *  #3260): the circle `dot` 22 (empty — a `mut` ring `dash` 1.5, done — `ink` with the check `glyph` 14), the row `row` 44 (a gloved
   *  finger, rule 3); the progress bar `bar` 4 under «Сделано N из M» */
  checkList: { dot: 22, row: 44, dash: 1.5, glyph: 14, bar: 4 },
  /** FigureRow «цифры справа» (DS §12.12): a card from `h` 64, the icon square `icon` 40 with radius `iconRadius` 10 (DS §6.1а: the card 22 − its 12 to the square; was 13, #4045), a value column `colW` 64 */
  figureRow: { h: 64, icon: 40, iconRadius: radius.inner, colW: 64 },
  /** TimeSlot (DS §12.12): the hour column `timeW` 44 (hour 15/700, duration 12), the interval plate `interval` 26 of two halves, the notch `notch` 8 */
  /** `meridiem` — «AM»/«PM» in the interval plate: two letters in a column beside the hour, the column as high as a digit
   *  (founder 21.11, #2363: «вместе высотой как цифра», each letter ≈ half a digit) — the letter `meridiem` 6 on a line `meridiemLine` 4.5;
   *  `meridiemShift` 1 — the column moved down so its top and bottom meet the digits' top and bottom (founder 02.12, #3234: «криво стоит,
   *  не в одной линии с цифрами… остаётся вертикально, но одного размера с цифрами»; measured on Manrope Bold 13: ±0.4 px; Inter (#4694) — the baseline 0.02 em higher, 0.26 px at 13, within it);
   *  `meridiemLg` 8 on `meridiemLineLg` 6, `meridiemShiftLg` 1 — the same column beside the big hour 17 of the calendar row's time lead (the Plan's
   *  day and week), in proportion 17 / 13 (founder 02.12, #3653: «В календаре, да, должны быть, в столбик, AM, PM»; #3655) */
  timeSlot: { timeW: 44, interval: 26, notch: 8, meridiem: 6, meridiemLine: 4.5, meridiemShift: 1, meridiemLg: 8, meridiemLineLg: 6, meridiemShiftLg: 1 },
  /** round buttons (DS §12.12): 40 in the header (on a `surf` card), `card` 32 inside a card, `quick` 44 in the quick-actions row with a 12 caption */
  roundButton: { header: 40, card: 32, quick: 44 },
  /** #5562 (founder 31.12, DS Б9): `Banner` — corners 12 inside a card too (§6.1а, named exception), the mark 20, the row ~56 */
  banner: { radius: 12, icon: 20, row: 56 },
  /** #4892: `ButtonRow` — a row of 3–4 tiles (icon 22 over the word 12/600): the visible height; on a narrow row (< `narrow`) with a bigger system text (≥ `twoRowsFromScale`) — two rows of two */
  buttonRow: { h: 58, narrow: 480, twoRowsFromScale: 1.15 },
  /** the phone's tab bar (DS §12.12): 56 (`size.tabbarH`) + the bottom zone; the icon `icon` 22 over the word 12; the top `fade` 18 fades into `tab` */
  /** `badge` 18 — the red count on «Лиды» (founder 21.11, #2363 q78); its number `badgeText` 12 = `font.minSize` (GoRix этап 3: было 11, ниже минимума) */
  tabBar: { icon: 26, fade: 18, badge: 18, badgeText: 12 },
  /** app-only (#2214, DS §15.3б): the offline queue's thin line over the tab bar — its height (the hit area grows to 44 by Press) */
  queueLine: { h: 28 },
  /** app-only (#5124, DS §12.12 «Очередь дел»): the Home's strip of cards — a card `w` wide on the phone; wider screens fit two and
   *  leave `peek` of the third */
  actionStrip: { w: 300, peek: 66 },
  /** QuickActions / IconRow: `row` — a circle 44 with a 12 label under it, the cell `labelW` 64, between cells `gap` 8; `inline` — a circle 36 (zone 44) in the address line */
  quickAction: { row: 44, inline: 36, labelW: 64, gap: 8 },
  /** IconRow (BUILD-PLAN поток Б): between the icon buttons */
  iconRow: { gap: 8 },
  /** MainStep: the reason line stands this far above (or under) its button */
  mainStep: { reasonGap: 4 },
  /** ObjectHeader: the folded header is not taller than `maxH` 104 (no status bar); after `collapseAt` 24 pt of scroll it shrinks to one line 44 */
  objectHeader: { maxH: 104, collapseAt: 24 },
  /** the main button pinned at the bottom of an object / editor (MainStepBar, ActionBar): 44 full width (founder 21.11, #2350) */
  mainBar: 44,
  /**
   * The one header (design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка», «Сворачивающаяся шапка»; app-only, not in the DS css yet).
   * `row` — the icons row 48 under the status bar; `big` — the big block 64 (a 13 line + the 30 title, or «Имя | две строки»);
   * `bar` — the folded header, one line 52 (the editor's one line too); `circle` — the round header button 40 (`icon` 20, zone 44);
   * `sheetClose` — a sheet's «×» 32; `chevron` — the «⌄» 24 after a client's name; `avatarRing` — the root avatar's ring 1,5 (gap 2);
   * `rule` — the line 1 × 40 between the name and its two lines; `demo` — the «Демо» plate 20 (dot 6) and the folded dot 6;
   * `titleTrack` — the 30 title's tracking (−0,02 em); `plate` — the folded row's ground is `ov` with the hairline.
   * `root` / `object` — the scroll points (pt) of the storyboard: what fades and moves between which, `end` — folded from here;
   * `settle` — let go between the ends, the header goes to the nearer one (the half: 32 / 56) in `motion.durBase` with `easeOut`;
   * `flick` — a fling down this fast (pt/ms) folds it at once; Reduce Motion — the big block and the small title swap by a fade
   * `motion.durFast` at the half, no shift, no scale.
   */
  header: {
    row: 48,
    big: 64,
    bar: 52,
    circle: 40,
    sheetClose: 32,
    sheetRow: 52,
    chevron: 24,
    avatarRing: 1.5,
    ringGap: 2,
    rule: 40,
    demo: { h: 20, dot: 6, px: 8 },
    titleTrack: -0.6,
    /** the folded title is this part of the big one (30 → 17) */
    foldScale: 0.57,
    /** the root avatar folded: 40 → 36 */
    avatarFold: 0.9,
    /** the folded row's ground: the screen's `bg` at 92 % over a blur, and the hairline (DS «свёрнутая строка» rgba … .92) */
    plateAlpha: 0.92,
    /** the bell's dot 8 (DS «колокольчик (точка 8)»; the count is in its VoiceOver label) */
    bellDot: 8,
    /**
     * `hold` — the big block stands still for the first pt of the scroll (root: 16 — «уезжает вверх на 48» over 16–64; object: 56 —
     * the name waits while the quick actions and the two lines go, then goes into the row on 56–112); `shiftX` — the name slides right
     * to the row's title place, right of «←» (40 + 8). The block never shows above the row's bottom (`bigClip`).
     */
    root: { end: 64, kickEnd: 24, titleFrom: 16, titleFadeFrom: 40, miniFrom: 40, miniShift: 8, avatarFrom: 48, hold: 16 },
    object: { end: 112, actionsEnd: 48, actionsShift: 12, subFrom: 32, subEnd: 72, titleFrom: 56, titleFadeFrom: 80, parentFrom: 56, parentEnd: 80, miniFrom: 80, miniShift: 8, plusFrom: 96, hold: 56, shiftX: 48 },
    flick: 1,
    slow: 0.25,
    /** the web has no finger lifting: the scroll that stops this long (ms) between the ends is let go (DS «Отпустил посередине») */
    pauseMs: 120,
    /** the open contacts panel over a folded header closes when the page goes this far (pt) */
    panelCloseScroll: 8,
  },
} as const;

/* ---------- breakpoints (HANDOFF: 390 / 820 / 1280) ---------- */
/** `phoneSide` — a window wider than high and not higher than this is a phone on its side (#5523: phones are 360–440 there; a laptop 1280 × 800 is not one) */
export const breakpoint = { phone: 0, tablet: 820, desktop: 1280, phoneSide: 480 } as const;
/** sidePanel — the right column of a card on 1280 and the list panel (DS §5.2 Н-16; = component.panelW) */
export const layout = { contentMax: 1200, formMax: 560, sidePanel: 360, gridCols: { phone: 1, tablet: 2, desktop: 3 } } as const;

/* ---------- theme.css + status.css ---------- */
export type ThemeName = "dark" | "light";
export type StatusName = "ok" | "info" | "warn" | "bad" | "neutral";

/** the screen ground as a linear gradient (founder 21.11: «тёплый 100 %» in the accent picker); points are fractions of the screen */
export interface GroundGradient {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: { offset: number; color: string }[];
}

/** the drawing by part (#5149, the founder 24.12: «чтобы как-то элементы отличались по цвету»): a colour says the part, its form says it too; a line
 *  and its end caps are in the colour of their storey (`drawing.story`, the founder 24.12: «выделить второй этаж тоже каким-то цветом»), with the word «эт 2»;
 *  `ds` — a downspout of any storey, from the 2nd up with two stripes of the storey it comes from (`dsStripeW`, `dsStripeGap`); `guard` — the neutral of the
 *  fittings, told by its ticks; `fitting` — elbow, outlet, corner (told apart by form); `remove` — it only comes off, dashed */
export interface PartColors { ds: string; fitting: string; guard: string; remove: string }
export interface ThemeColors {
  page: string;
  bg: string;
  ink: string;
  mut: string;
  /** «not entered»: the example in an empty field and an empty choice — paler than `mut`, still ≥ 4.5:1 on `in` (#5481) */
  ph: string;
  surf: string;
  surf2: string;
  /** `surf` laid over `bg`, opaque: the tone a card shows to the eye, for a thing that must hide what is under it (a swiped row) */
  surfSolid: string;
  in: string;
  bd: string;
  /** the frame of an input field (DS §8.1, #1594): ≥ 3:1 to the screen `bg` (WCAG 1.4.11); `bd` stays for cards and quiet lines */
  bdField: string;
  track: string;
  /** #4661 (founder 18.12, «Дизайн-аудит GoRix» п.5): the switch's OFF knob — light in both themes, on the `bdField` track (≥ 3:1);
   *  the ON knob stays `onAcc` on `acc` — off and on no longer look alike in the light theme */
  knobOff: string;
  /** #4661: the switch's OFF track — opaque, dark enough that the light `knobOff` holds ≥ 3:1 (and dimmed ≥ the disabled floor) */
  trackOff: string;
  ov: string;
  /** `ov` without the transparency: the glass of a floating layer where the glass must not show the content (the tab bar's fallback panel, DS §6.4; «Reduce transparency», #1467) */
  ovSolid: string;
  acc: string;
  onAcc: string;
  /** palette A: the frame of an accent fill without text (a chosen day, a chip) where the fill alone is < 3:1 to the ground — light theme */
  accEdge: string;
  /** «where I am now» (#5562, founder 31.12, question 73): the frame of the field with the cursor and of the block opened by a press —
   *  the yellow `acc` in the dark theme; the dark yellow `accEdge` in the light one (`acc` on `in` is 1.27:1). An error frame wins. */
  focus: string;
  /** palette A: the accent as text or a link on a card (the fill colour is too light for text on the light theme) */
  accText: string;
  /** DS §12.12: the accent as a quiet tone (16 % / 30 %) — a chosen day, the nearest interval, a not-main yellow: never a second fill */
  tint: string;
  /** a stronger tone (the first half of the nearest interval) */
  tint2: string;
  /** DS §12.12 layers: the chosen cell, one step over `surf2` (the cell) */
  surf3: string;
  /** DS §12.12: the 1-pt highlight along the top of a card (no frames) */
  hl: string;
  /** a quiet line drawn inside a card (the checklist's line, the vertical bar of a header) */
  off: string;
  /** the dashed ring of an open checklist item (≥ 3:1 to the cell) */
  dash: string;
  /** the phone's tab bar ground (the bar fades into it from the top) */
  tab: string;
  /** DS Б8 (DS, #2214): the toast plate — the inverse of the screen (light theme: dark plate; dark theme: a lifted plate), its words and its «Вернуть» */
  toast: string;
  onToast: string;
  toastAction: string;
  /** #5478: the glyph of a refusal on the plate (≥ 4.5 : 1 on it) */
  toastBad: string;
  /** on the yellow fill (the one yellow tile): the icon's circle and the paler words (≥ 4.5:1 on `acc`) */
  onAccTint: string;
  onAccMut: string;
  scrim: string;
  shadow: { color: string; opacity: number; radius: number; offsetY: number };
  blur: number;
  blurOverlay: number;
  blurTint: "dark" | "light";
  /** null — a flat `bg` */
  ground: GroundGradient | null;
  status: Record<StatusName, { fill: string; text: string; on: string }>;
  /** the drawing canvas only (founder О3, 07.11.2026 — the one exception to «colour only for status»): a node, and the
   *  storeys 1..4 of a drawn line, always with the label «эт N»; ≥ 3:1 to the canvas (bg) in both themes */
  drawing: { node: string; /** the aim of a point put on a photo (#3557, founder 25.12.2026: «кружок ярко красный очень ярко»), the same in both themes: the mark, its light edge and
   *  the dark one round it — over any photo one of the three is ≥ 3:1 */ photoAim: { mark: string; edge: string; shade: string }; /** what was just picked on the drawing lights red once (#5521, founder 30.12.2026: «красным морганием»; «слишком долго моргает и красный сильно яркий»): a muted red; its light edge — over a dark photo and the pink storey */ pickFlash: { mark: string; edge: string }; story: readonly [string, string, string, string]; part: PartColors };
  /** a module's tape measure only: `value` — the number or fraction right under the tape's centre, red and bold (founder 01.12.2026,
   *  #3319: «не красная полосочка… значения просто краснели и становились жирными»; the 5th exception of rule 2) = `status.bad.text`
   *  of the theme, ≥ 4.5:1 to the tape; no red line on the tape (was `needle`, 23.11, #2412). The yellow pill under the tape
   *  (`markFill`/`markText`, #674, the 2nd exception) is gone with the length window's new body (#3319 v3, #3913) */
  tape: { value: string };
}

/** redesign #2348 (design/gorix-ds/GORIX-DS.md §23а (материалы 20–21.11 удалены, #3862)): calm opaque surfaces, one cobalt accent,
 *  tonal status plates (fill = the plate, text = word and icon, on = text on the plate); the screen ground is a flat `bg` (`ground` null, #4661, founder 18.12) */
export type AccentName = "yellow";
/** founder 21.11.2026 (#2350, palette A, docs/design/palette.html): one muted yellow, the same in both themes */
export const ACCENT_ORDER: readonly AccentName[] = ["yellow"];
export const accents: Record<AccentName, Record<ThemeName, { acc: string; onAcc: string }>> = {
  yellow: { dark: { acc: "#E2C15E", onAcc: "#1C1A12" }, light: { acc: "#E2C15E", onAcc: "#1C1A12" } },
};
/** palette A pastels (#2350): stat tiles, categories and progress bars only — always with a word (rule 2, 4th exception);
 *  fill = the tile, text = words on it (≥ 7:1), bar = a progress bar on a card (≥ 3:1) */
export type PastelName = "lav" | "mint" | "butter" | "peach";
export const pastels: Record<ThemeName, Record<PastelName, { fill: string; text: string; bar: string }>> = {
  dark: {
    lav: { fill: "#C9C1EC", text: "#2A2452", bar: "#C9C1EC" },
    mint: { fill: "#B6DCC6", text: "#173A28", bar: "#B6DCC6" },
    butter: { fill: "#E8DCA0", text: "#3A300E", bar: "#E8DCA0" },
    peach: { fill: "#EDC6AC", text: "#4A2512", bar: "#EDC6AC" },
  },
  light: {
    lav: { fill: "#DDD7F4", text: "#3A2F78", bar: "#6E61B8" },
    mint: { fill: "#CFE8D9", text: "#1E5236", bar: "#3E8A60" },
    butter: { fill: "#F1E7B8", text: "#5A4708", bar: "#8F7514" },
    peach: { fill: "#F5D9C6", text: "#6E3416", bar: "#B0623A" },
  },
};

export const themes: Record<ThemeName, ThemeColors> = {
  dark: {
    /** 60/30/10 (founder 21.11): graphite ground 60, a tone lighter surfaces + text 30, the accent 10; never pure black; «сильно чёрная» → lighter graphite */
    page: "#1F2024",
    bg: "#26282C",
    ink: "#EEEFF1",
    mut: "#B3B6BE",
    ph: "#A6A9B1",
    surf: "#303237",
    surf2: "#3A3C42",
    surfSolid: "#303237",
    in: "#3A3C42",
    bd: "rgba(255,255,255,0.07)",
    bdField: "#80838C",
    knobOff: "#EEEFF1",
    trackOff: "#5A5D64",
    track: "rgba(255,255,255,0.10)",
    ov: "rgba(44,46,51,0.86)",
    ovSolid: "#2C2E33",
    acc: "#E2C15E",
    onAcc: "#1C1A12",
    // #4661 (founder 18.12, «Дизайн-аудит GoRix» п.5): the yellow main button has its dark edge in both themes
    accEdge: "#7A6418",
    focus: "#E2C15E",
    accText: "#E2C15E",
    tint: "rgba(226,193,94,0.16)",
    tint2: "rgba(226,193,94,0.20)",
    surf3: "#44464D",
    hl: "rgba(255,255,255,0.05)",
    off: "#4A4D54",
    dash: "#93979E", // GoRix этап 3 (опись 26.11): ≥ 3:1 и на выбранной ячейке surf3 (было 2.94)
    tab: "#1F2024",
    toast: "#44464D",
    onToast: "#EEEFF1",
    toastAction: "#F6E19B",
    toastBad: "#FF9A95",
    onAccTint: "rgba(28,26,18,0.12)",
    onAccMut: "rgba(28,26,18,0.78)",
    scrim: "rgba(0,0,0,0.5)",
    shadow: { color: "#000000", opacity: 0.35, radius: 24, offsetY: 8 },
    blur: 20,
    blurOverlay: 24,
    blurTint: "dark",
    // #4661 (founder 18.12, «Дизайн-аудит GoRix»: «убрать градиент»): the screen ground is a flat `bg` (was «Тёплый» 170°, 21.11)
    ground: null,
    // #4589 (founder 17.12, #4586: «красный — красным, зелёный — зелёным»): iOS system tones — dark the accessible ones, light darkened;
    // ≥ 4.5:1 on bg, surf, surf2 and the field (dark info and bad, light ok, warn, bad a step lighter/darker than the audit page — same hue)
    // #4694 (founder 18.12 «статусы ярче», SPEC «Status colours»): the plate is the hue at 22 % over `surf` (light 15 %); the word and
    // icon a step lighter only where ≥ 4.5:1 on bg / surf / surf2 / the field asks (info, bad); `on` ≥ 4.5:1 on its plate
    status: {
      ok: { fill: "#30563B", text: "#32D74B", on: "#4BDC61" },
      info: { fill: "#374B63", text: "#5FABFF", on: "#85BFFF" },
      warn: { fill: "#5E4A2D", text: "#FF9F0A", on: "#FFB036" },
      bad: { fill: "#5E3E40", text: "#FF817A", on: "#FF9A95" },
      neutral: { fill: "#3A3C42", text: "#B9BCC4", on: "#EEEFF1" },
    },
    drawing: { node: "#F4F5F7", photoAim: { mark: "#FF0000", edge: "#FFFFFF", shade: "#000000" }, pickFlash: { mark: "#D65B55", edge: "#FFFFFF" }, story: ["#7FD4FF", "#FF90C6", "#C0A2FE", "#F0D2BC"], part: { ds: "#8FE86A", fitting: "#F4F5F7", guard: "#F4F5F7", remove: "#B3B6BE" } },
    tape: { value: "#FF817A" },
  },
  light: {
    /** 60/30/10, soft grey — never pure white; founder 21.11: «очень белая, режет глаза» → toned down (bg lum 0.81 → 0.68), contrast checked */
    page: "#CBCCC6",
    bg: "#D6D7D1",
    ink: "#17181B",
    mut: "#42454B",
    ph: "#5B5E65",
    surf: "#E3E4DE",
    surf2: "#CDCEC8",
    surfSolid: "#E3E4DE",
    in: "#DBDCD6",
    bd: "rgba(20,21,24,0.08)",
    bdField: "#6F7279",
    knobOff: "#FFFFFF",
    trackOff: "#3E4147",
    track: "rgba(20,21,24,0.09)",
    ov: "rgba(222,223,217,0.88)",
    ovSolid: "#DEDFD9",
    acc: "#E2C15E",
    onAcc: "#1C1A12",
    accEdge: "#7A6418",
    focus: "#7A6418",
    // v2 #6E5A12 → darker: the secondary button's yellow words on the cell `surf2` and the tab's word need ≥ 4.5:1 (was 4.2)
    accText: "#5E4C0C",
    tint: "rgba(226,193,94,0.30)",
    tint2: "rgba(226,193,94,0.50)",
    surf3: "#C4C5BF",
    hl: "rgba(255,255,255,0.50)",
    off: "#B7B8B2",
    dash: "#65686E", // GoRix этап 3: ≥ 3:1 и на surf3 (было 2.77)
    tab: "#E3E4DE",
    toast: "#26282C",
    onToast: "#EEEFF1",
    toastAction: "#F6E19B",
    toastBad: "#FF9A95",
    onAccTint: "rgba(28,26,18,0.12)",
    onAccMut: "rgba(28,26,18,0.78)",
    scrim: "rgba(20,21,24,0.3)",
    shadow: { color: "#1B1C22", opacity: 0.08, radius: 20, offsetY: 6 },
    blur: 20,
    blurOverlay: 24,
    blurTint: "light",
    // #4661: a flat `bg`, as in the dark theme
    ground: null,
    status: {
      ok: { fill: "#C1D2C3", text: "#006529", on: "#006429" },
      info: { fill: "#C1CCE1", text: "#0042E2", on: "#0041DD" },
      warn: { fill: "#D7CCBD", text: "#8D4000", on: "#8D4000" },
      bad: { fill: "#DEC2BF", text: "#B10011", on: "#AA0010" },
      neutral: { fill: "#CDCEC8", text: "#3E4147", on: "#17181B" },
    },
    drawing: { node: "#111215", photoAim: { mark: "#FF0000", edge: "#FFFFFF", shade: "#000000" }, pickFlash: { mark: "#B5433E", edge: "#FFFFFF" }, story: ["#0B6290", "#A81E6C", "#5B3FD6", "#401E0B"], part: { ds: "#1F5A12", fitting: "#111215", guard: "#111215", remove: "#42454B" } },
    tape: { value: "#B10011" },
  },
};

/** Printed documents (estimate, invoice, receipt PDF): white paper, light-theme ink. Paper never follows the dark theme.
 *  Mirror of design/gorix-ds/tokens/print.css. Three document styles (docs/specs/07 §2.2 В, §3.4);
 *  the brand band colour is the company's setting (brand.color), tokens hold only sizes and positions. */
/**
 * GoRix этап 3 «Основа» (опись 26.11.2026, работа на улице): «Повышение контраста» — iOS «Настройки → Универсальный доступ →
 * Дисплей и размер текста → Повышение контраста» (darker system colors), Android «Текст с высоким контрастом», веб
 * `prefers-contrast: more`. Включено в системе — серые слова и слова статусов берут эти цвета: тот же оттенок, только
 * светлота (design-reviewer 27.11: оттенки статусов должны остаться различимы). Светлая тема — ≥ 7:1 на всех поверхностях
 * (bg, surf, surf2, surf3) и на заливке статуса; тёмная — ≥ 7:1 на экране и карточке (bg, surf), где живут слова.
 * Жёлтые слова (`accText`) и красный кружок «Лиды» (правило 2, исключение 4) режим не трогает. Обычный вид не меняется.
 * Проверяет contrast.test.ts.
 */
export const highContrast: Record<ThemeName, { mut: string; status: Record<StatusName, string> }> = {
  dark: {
    mut: "#BDC0C7",
    status: { ok: "#7CE58C", info: "#ACD3FF", warn: "#FFC56C", bad: "#FFC0BD", neutral: "#BDC0C7" },
  },
  light: {
    mut: "#33353A",
    status: { ok: "#003E19", info: "#00298C", warn: "#572800", bad: "#71000B", neutral: "#33353A" },
  },
};

/** the theme's colours with «Повышение контраста» laid over them (the status word and its word-on-plate both take it) */
export function withHighContrast(c: ThemeColors, name: ThemeName): ThemeColors {
  const h = highContrast[name];
  const status = { ...c.status } as ThemeColors["status"];
  for (const k of Object.keys(h.status) as StatusName[]) status[k] = { ...c.status[k], text: h.status[k], on: k === "neutral" ? c.status[k].on : h.status[k] };
  return { ...c, mut: h.mut, ph: h.mut, status };
}

export type PrintStyleName = "classic" | "modern" | "compact";
export interface PrintStyle {
  fontPt: { title: number; heading: number; body: number; small: number };
  /** table row padding, pt */
  rowPadPt: number;
  /** line under the header, px (0 = none) */
  headRulePx: number;
  /** brand colour band under the header, pt (0 = none) */
  brandBandPt: number;
  /** logo box, pt */
  logoPt: number;
  logoSide: "left" | "right";
  /** space before a section heading, pt */
  sectionGapPt: number;
}
const printStyles: Record<PrintStyleName, PrintStyle> = {
  classic: { fontPt: { title: 18, heading: 11, body: 9.5, small: 9 }, rowPadPt: 4, headRulePx: 1, brandBandPt: 2, logoPt: 48, logoSide: "left", sectionGapPt: 14 },
  modern: { fontPt: { title: 20, heading: 12, body: 10, small: 9 }, rowPadPt: 6, headRulePx: 0, brandBandPt: 6, logoPt: 56, logoSide: "left", sectionGapPt: 18 },
  compact: { fontPt: { title: 14, heading: 10, body: 8.5, small: 8 }, rowPadPt: 2, headRulePx: 1, brandBandPt: 0, logoPt: 32, logoSide: "right", sectionGapPt: 8 },
};
export const print = {
  paper: "#FFFFFF",
  ink: "#15161A",
  mut: "#575C68",
  rule: "rgba(20,22,30,0.14)",
  okText: "#176428",
  pagePadMm: 14,
  /** the paper, mm: A4 (founder 19.12.2026, #4821: «это лист А4 будет… Это должен быть четко А4 лист») — `@page size` of every
   *  document and the sheet in the web's document view (DS Б11) */
  page: { wMm: 210, hMm: 297 },
  fontPt: { title: 18, heading: 11, body: 9.5, small: 9 },
  styles: printStyles,
  /** #1324 (docs/specs/41): an estimate's PDF is a CA home-improvement contract — no text below minPt, a section heading at
   *  least headingPt bold, a statutory phrase (the right to cancel, next to the signatures) noticePt bold
   *  (B&P §7159, docs/legal/legal-research.md §1.2). The document's style keeps its own sizes above the floor. */
  contract: { minPt: 10, headingPt: 10, noticePt: 12 },
  /** #4319 (founder 13.12.2026: «все документы по одному шаблону»): the sizes of the document's blocks — the same in every style
   *  (a style changes fonts, row padding, rules, the band and the logo). Was ~50 numbers written into docPdf.ts (Н-34).
   *  pt unless named; `boxPt` — the column of boxes to tick (the work order), `tickPt` — the drawn box in it; `sigDatePt` — the height of the date's own line under a signature; `ruleW` px; `sumsW` — the totals' share of the width, %; `indentRows` / `groupRows` — in row paddings. */
  block: {
    headGapPt: 12, headPadPt: 8, logoGapPt: 10, titleGapPt: 4, headingGapPt: 4, bandGapPt: 6,
    cellGapPt: 8, indentRows: 4, groupRows: 2, boxPt: 16,
    sumsW: 50, sumsTopPt: 6, sumsPadPt: 2, totPadPt: 4,
    noteTopPt: 10,
    cardGapPt: 8, cardPadPt: 8, cardRadiusPt: 4,
    sigGapPt: 24, sigLinePt: 40, sigDatePt: 22, tickPt: 10,
    footReservePt: 18, ruleW: 1,
  },
  /**
   * #4852 (макеты v7, утверждены основателем 20.12.2026): the documents' ONE look — replaces the three styles and `block` above as
   * the documents move to it (PR2–PR5). A document is a stack of titled blocks: header → one key block on the brand's tint →
   * who and where → work → totals → how to pay / terms → footer. Two families: the client's (the brand colour only in the logo mark,
   * at ≥ `markMinContrast` : 1 on white, else ink; and the key block's tint — the brand at `tintAlpha` on white) and the work family
   * (purchase order, work order) — black on white, `work`. Sizes: mm on the page, pt for type and rules; an estimate keeps
   * `contract.minPt`. Mirror: design/gorix-ds/tokens/print.css --print-doc-*.
   */
  doc: {
    page: { topMm: 14, sideMm: 16, bottomMm: 10 },
    fontPt: { title: 22, heading: 12, body: 10.5, small: 9 },
    lineHeight: 1.4,
    mut: "#4B505B",
    line: "rgba(20,22,30,0.16)",
    fill: "#F2F3F5",
    bad: "#A3221A",
    tintAlpha: 0.08,
    markMinContrast: 3,
    work: { ink: "#000000", fill: "#FFFFFF", tint: "#F2F2F2", headRulePt: 1.5, tableRulePt: 1 },
    logoMm: 12,
    logoGapMm: 3.5,
    headPadMm: 3.5,
    headGapMm: 8,
    blockTopMm: 4,
    blockPadMm: 3,
    headingGapMm: 2,
    colGapMm: 10,
    keyPadVMm: 4,
    keyPadHMm: 5,
    keyRadiusMm: 2,
    keyFactsGapMm: 1.5,
    rulePt: 0.75,
    strongRulePt: 1,
    cellPadHeadMm: 1.5,
    cellPadMm: 1.15,
    cellPadHMm: 2.5,
    colMm: { qty: 18, price: 26, amount: 27, date: 30, check: 10, unit: 14, sku: 31, received: 13 },
    sumsMm: 88,
    payColMm: 50,
    wayLabelMm: 26,
    qrMm: 25,
    qrMinMm: 20,
    linkPt: 0.6,
    linkOffsetMm: 0.6,
    sigLineMm: 8,
    sigDateMm: 26,
    boxMm: 4,
  },
  /**
   * #5555 (DS §19.2а): a module's drawing over the photo of the house — the client's page, on /p/ and on paper, the same in both themes. The storeys and the
   * downspout are the canvas's own light colours (`themes.dark.drawing`) — no second set: they are seen over a photo because each has the dark `edge` round it — the canvas's own dark edge over a photo (`photoAim.shade`), `print.ink` is a shade too light for that
   * (one of the two is ≥ 3:1 over ANY photo, test/photoPage.test.ts); `corner` — the one colour the canvas has not. Without colour a storey is told by its
   * line: 1 plain, 2 a core `core`, 3 dots `dot`, 4 dashes `dash`, each `dotW` of the line's width. What the client may add himself is hollow: `hollow` of its inside is white. `veil` — white over the photo, so that the marks
   * and not the roof are what a black-and-white print shows. `phone`, `paper` — the two layouts in their own units: px of a 390 phone (text ≥ 12), pt of the
   * paper's inner width (text ≥ `contract.minPt`). `word…` — a length's plate, `wordFullW` — the edge of a filled one (a downspout's number); `swatch…` — a sign in the table.
   */
  photo: {
    story: themes.dark.drawing.story,
    downspout: themes.dark.drawing.part.ds,
    corner: "#FFD23F",
    edge: themes.dark.drawing.photoAim.shade,
    veil: 0.2,
    core: 0.18, dotW: 0.24, dot: [2, 5], dash: [7, 4], hollow: 0.5,
    markW: 1.4, wordW: 1.3, wordFullW: 0.7, wordR: 3, leadW: 1, leadEdge: 0.5,
    swatchW: 40, swatchH: 14, swatchLine: 10,
    phone: { w: 358, fs: 12, line: 5, corner: 4, ds: 4 },
    paper: { w: 504, fs: 10, line: 6, corner: 4.5, ds: 5 },
  },
} as const;

/** Status glyph (DS: always icon + word): its own glyph in a circle (ok ✓, info i, warn △, bad ×, neutral — an empty circle; #2350). */
/** sizes on the drawing canvas (design/gorix-ds/tokens/foundation.css --draw-*): line widths, a downspout, a node,
 *  the gap between a length label and its line; colours are themes[t].drawing;
 *  a run's guard (a module's drawing, #3352): cross ticks of `part.guard` every `guardTickStep`, `guardTickW` thick, `guardTickLen` long;
 *  a part to remove / the old part of a replacement: a dashed line `removeDash` on, `removeGap` off;
 *  in 3D (#5149) what stands behind the house is seen through it in its own colour by a thin fine dash (`behindW`, `behindDash` / `behindGap`);
 *  an end cap (#3443, spec 77): a short bar across the run's end, `endCapLen` long, `endCapW` thick, the run's own colour — a downspout stays a circle/square (`dsR`);
 *  «Обвести по фото» (#3557, DS §19а): the photo's ruler — a thin straight line `rulerW`; its points are put by the thin sight below (#5523, вопрос 50), the line between
 *  them is the sight's own red `drawing.photoAim.mark` with a light and a dark hair `sightEdge` each; over a photo every other mark has an `edgeW` edge of the theme's `bg`
 *  outside — one of the two is ≥ 3:1 over ANY photo (test/underlay.test.ts); the loupe beside the finger — a circle `loupe`, the photo
 *  `loupeZoom` times larger, `loupeGap` beyond the finger's 44 zone; everywhere a point is put or shown (#5546, #5523) — a sight of thin lines: a ring `sight` across, ticks from
 *  `sightIn` to `sightOut` of the middle, a dot `sightDot` across, `sightW` thick with a light edge `sightEdge`; the aim of tracing and of the ruler stands `aimY` down the
 *  free part of the sheet. How strong the photo is by default: `underlayShot` /
 *  `underlayShotDark` (a sheet of lines kept before — `underlayOpacity` / `underlayOpacityDark`: every drawing colour ≥ 3:1 over its white
 *  paper AND its black ink); the person sets it 0–100 % («⋯ → Прозрачность фото») */
export const drawing = { ringW: 2, modeW: 3, runW: 4, runWSel: 6, penW: 1.5, readyR: 32, dsR: 7, nodeR: 5, labelGap: 4, liftScale: 1.5, guardTickStep: 8, guardTickW: 2, guardTickLen: 14, dsStripeW: 2, dsStripeGap: 1.5, removeDash: 6, removeGap: 4, behindW: 1.5, behindDash: 4, behindGap: 3, endCapLen: 14, endCapW: 3, edgeW: 1.5, rulerW: 1.5, loupe: 120, loupeZoom: 2.5, loupeGap: 24, sight: 22, sightIn: 5, sightOut: 16, sightDot: 2.5, sightW: 1, sightEdge: 0.5, aimY: 0.38, underlayOpacity: 0.15, underlayOpacityDark: 0.25, underlayShot: 0.85, underlayShotDark: 0.85 } as const;
/** the signs of a module's drawing on the canvas (foundation.css --draw-sign-*, #5521): px on the SCREEN, never on the plan — a sign does not grow with the
 *  drawing. A pair is «far → near»: the size flows from the first to the second while the drawing comes nearer (`near` px to a foot, `ds` for a downspout's mark).
 *  `ds` a downspout's mark (`outlet` of it — an outlet alone, `dsMin` the least; in the hand it stays this size, a flag stands over it (#5546): `flagPole` the stick from the mark to the flag, past the finger, `flagSide` as far beside it where there is no room above, `flagW` thick); `pickFlash…` what was just picked lights red (#5521): once, in and out in `Ms`, no stronger than `Op`, a thin outline `W` with a light edge `Edge` on each side, `Out` off the part's own frame, `c.drawing.pickFlash`; `tight` two marks nearer than this stand in one frame;
 *  `run` a run's line (`run2` with a `run2Gap` gap inside — from the 2nd storey up, `halo` around a picked one); `hatch` how far the slant strokes on the
 *  house's side reach (#5537: white on a dark edge — seen over any roof, by day and by night), `hatchOff` from the line, one every `hatchStep`, `hatchSlant` along it, `hatchW`
 *  thick on an edge `hatchEdge` wider at `hatchDark`, `hatchEnd` off a line's end; `mesh` a guard along the face, a tie every `meshStep`; `cross` half of a «×» of what comes off, every
 *  `crossStep`, `oldOff` from the new line (past a guard — `oldOffMesh`); `corner` the legs of a corner's bracket, one for an inside and an outside one (#5550); `shield` half of a splash
 *  guard, `shieldH` thick; `cap` half of an end cap's bar; `warn` half of the warning's triangle */
export const drawSign = {
  near: [11, 17], dsNear: [4, 16],
  ds: [7, 14], dsMin: 4, flagPole: 64, flagSide: 40, flagW: 1.5, pickFlashMs: 350, pickFlashOp: 0.7, pickFlashW: 1.5, pickFlashEdge: 1, pickFlashOut: 3, dsEdge: 1.5, dsRibW: 1.2, outlet: 0.7, tight: 28,
  run: [2, 3], run2: 4, run2Gap: 1.2, halo: 5,
  hatchNear: [3, 8], hatch: [5, 8], hatchOff: 1.5, hatchStep: [6, 8], hatchSlant: [4, 6], hatchW: [1.1, 1.4], hatchEdge: [1.6, 2], hatchDark: 0.75, hatchEnd: 4,
  mesh: [4.2, 7], meshStep: [5, 8], meshW: [1, 1.3],
  cross: [2.8, 3.8], crossStep: [20, 34], crossW: 1.8, oldW: 1.2, oldOff: 7.5, oldOffMesh: [11, 15],
  corner: [6, 10], cornerW: [1.6, 2],
  shield: [5.2, 11], shieldH: [4.4, 7], shieldW: [1.5, 2],
  cap: [4, 7], capW: 2.8, warn: 7, pick: 2.5,
  handle: 8, handleEnd: 18, handleCorner: 21, reach: 4, one: 4.5, least: 2.4, shieldLeast: 4.6, shieldStep: 0.8, shieldOff: [6, 14], shieldFrom: 10.5, cornerGap: [3.1, 3.9], zone: 13, framePad: 4, frameDs: [5, 7], frameFar: [10, 26], frameFill: 0.16, frameW: 1, warnOff: 15, flowOff: [10, 15], flowStep: 40, flow: 4, ring: 10, cutDash: [3, 2], leadW: 1, oneFar: 8,
} as const;
/** the house in 3D (foundation.css --house-ink-*, #5149): how much of the theme's `ink` a face takes over `bg`, from its lit side to its dark one. `upper` — a wall
 *  from the 2nd storey up; the roof's part never meets the walls' — an upper wall is told from the lower roof before it. The ink is light in the dark theme.
 *  The colours of `drawing` stand out from every shade of them by 3 : 1, a wall — from the ground (tested by the module) */
export const houseInk = {
  dark: { wall: [0.11, 0.05], upper: [0.15, 0.09], roof: [0.22, 0.16] },
  light: { wall: [0.06, 0.1], upper: [0.1, 0.135], roof: [0.14, 0.18] },
} as const;
/** the drawing on paper (foundation.css --draw-print-*; a module's measurement sheet, its PDFs, the estimate's page, #739):
 *  sizes in sheet units — the sheet is `sheetW` wide and scales to the screen or the page; colours are `print`;
 *  `pageW`: the estimate's page — one sheet for the phone (/p/) and the paper, so built for the narrow one;
 *  `panelMin`: a contour drawn smaller than this on the shared scale gets its own panel and scale (#1091), `panelGap`: between panels; `insetFrac`: a section drawn shorter than this part of the panel's width gets an enlarged inset (#1190), `insetW` × `insetH`: its frame, `insetSheetFrac`: at most this part of a narrow sheet's width (wider only for long words) */
export const drawingPrint = {
  sheetW: 800, pageW: 420, margin: 24, runW: 2.5, thinW: 1, dimOff: 30, dimStep: 18, extGap: 4, tick: 5, numR: 10, dsR: 6, font: 13, fontSm: 11, stampH: 76, panelMin: 120, panelGap: 28, insetFrac: 0.1, insetW: 190, insetH: 96, insetSheetFrac: 0.5,
  guardTickStep: 4, guardTickW: 0.75, guardTickLen: 6, removeDash: 4, removeGap: 3, endCapLen: 9, endCapW: 1.5,
  hatch: 8, hatchStep: 9, hatchSlant: 6, signW: 0.7,
} as const;

/**
 * The shop drawings of a module's measurement (#1349): an ANSI B sheet drawn in inches, printed 11 × 17 or reduced whole to
 * Letter. Text heights are cap heights in inches: the smallest (textSm) is 11 pt on the sheet — 7 pt on Letter;
 * lineweights are millimetres (by AIA layer); `band` is the one gray — the fill of the run's band.
 */
export const shopSheet = {
  wIn: 11, hIn: 17, letterWIn: 8.5, letterHIn: 11, borderIn: 0.375, minPt: 11, letterMinPt: 7, capEm: 0.716,
  textSm: 0.11, text: 0.125, textTitle: 0.19, textSheet: 0.42,
  lwBorder: 0.7, lwRun: 0.6, lwHeavy: 0.5, lwBlock: 0.35, lwMed: 0.25, lwThin: 0.2, lwHair: 0.13,
  band: "#AFAFAF",
} as const;

export const statusIcon: Record<StatusName, "ok" | "info" | "warn" | "bad" | "neutral"> = {
  ok: "ok",
  info: "info",
  warn: "warn",
  bad: "bad",
  neutral: "neutral",
};

/**
 * The glyph of a status (DS §3.3): grey `neutral` means two things — «draft» (not finished, dashed ring) and «none / cancelled»
 * (ring with a dash). Only a caller that knows it is a draft says so; the status itself stays the same five.
 */
export function statusGlyph(status: StatusName, draft?: boolean): "ok" | "info" | "warn" | "bad" | "neutral" | "draft" {
  return draft && status === "neutral" ? "draft" : statusIcon[status];
}

/** Business timing rules from HANDOFF: estimate without reply 2–4 days → warn, 5+ → bad. */
/** Estimate follow-up thresholds. Lead thresholds are company settings (apps/mobile/src/features/leadSettings.ts), not tokens. */
export const timing = { estimateWarnDays: 2, estimateBadDays: 5 } as const;

export const tokens = { font, space, spaceHalf, rhythm, radius, size, motion, z, component, breakpoint, layout, themes, highContrast, statusIcon, timing, print, drawing, drawSign, drawingPrint, shopSheet } as const;
export type Tokens = typeof tokens;
