# One shape: rounded square — what changes (inventory for #4694)

Статус: материал · 18.12.2026 · #4694.

Design reviewer, 18.12.2026. Sources: `design/gorix-ds/GORIX-DS.md` (§2.2, §6.1, §6.1а, §7, §8.9, §9 А1/А1п/А5/А10, §12.11–12.12, Б1/Б7/Б8/Б13), `packages/design-tokens/src/index.ts`, `design/gorix-ds/tokens/*.css`, `apps/mobile/src/ui/*.tsx`, `nav/*`, and the live showcase (https://gorix.expo.app/settings/design-system/* with dev mode on, 390×844, dark theme). Screenshots: `shots/<section>-NN.png` (91 files), contact sheets: `sheets/*.png`, DOM measurements: `probe.json`.

What the showcase has today (DOM measurements, all 14 sections): **capsules** at heights 4, 18, 19, 20, 24, 30, 32, 36, 37, 38, 40, 42, 43, 44, 54, 64; **circles** at 4, 6, 8, 10, 12, 13, 18, 22, 24, 28, 32, 36, 40, 44, 47, 68. Rounded-square radii in use: 4, 6, 8, 12, 14, 22 (plus the sheet at 24). That makes 16 capsule heights and 16 circle sizes, against a field that is already a square with radius 12. The founder is right that the app currently has two shape languages.

## 1. The rule (proposal)

**Anything you press or type into is a rounded square. Round stays only for: a face (avatar), an indicator that cannot be pressed (status dot, count badge), and platform controls whose shape carries the meaning (switch, radio, the "done" circle).**

Radius scale. It replaces `radius.pill` and `radius.chip` for controls. The radius is about 0.25–0.3 of the height, the same ratio as the founder's reference (field 44 / 12):

| Token (new) | Radius | For visible height | Who |
|---|---|---|---|
| `radius.xs` | 6 | 18–24 | status pill / tags / CountPill 24, "?" 18 (→ 5, see table), demo plate 20, checkbox 22 |
| `radius.sm` | 8 | 26–32 | view tabs, card icon buttons 32, button `sm` 32, status-menu badge 32, interval plate 26 |
| `radius.md` | 10 | 34–38 | button `md` 36, filter chips 36, segmented 36, % / $ 38 |
| `radius.lg` = `radius.field` | 12 | 40–48 | buttons 40, ActionBar 44, fields 40/44, IconButton 40, header buttons 40, quick actions 44, stepper ± 40 |
| `radius.xl` | 14 (= today's `inner`) | 52+ | FAB ＋ 52, toasts, menus |
| `radius.card` | **22 → 16** | blocks | cards, NowCard, StatTile, ListGroup |
| `component.sheetRadius` | 24 (keep) | sheets | iOS sheet geometry follows the device corner; this is not a "control" |

**Cards: reduce 22 → 16 (argument).** A 12-radius button inside a 22-radius card makes the card look rounder than everything else, which is the opposite of "everything square". 16 is the field's 12 plus 4: one family, and still visibly softer than the controls. Keeping 22 is not "wrong" (iOS 26 inset-grouped lists use about 26), but next to square buttons it will look like two systems again. Going strictly concentric (card = 12 + 16 padding = 28) makes the cards rounder still, so it is rejected.

**§6.1а nested rule: conflict to settle.** Today fields inside a card get 22 − 16 = **6**, inside a sheet **8**, and on the screen ground **12**: the same field has three radii. The founder's reference makes the field a fixed 12. The proposal:
- **Controls** (buttons, fields, chips, tabs, segmented, icon buttons) keep their scale radius everywhere, as a new exception that replaces exception 1 "capsules and circles". The control's identity matters more than being concentric; Apple does the same with fixed-radius buttons inside Settings/Health cards.
- **Passive plates** (Card inner, AccessNote, Banner, photo, NumberTrio cells, signature pad, DocSheet) stay under the formula: card 16 − 16 = 0 → floor **4**; sheet 24 − 16 = **8** (no change).
- `ListCard` inner 14 → 12, padding 12 → 4 (no change). `FigureRow` icon square 40: own scale 10 (exception, it is a control-sized tile).
- The one place it shows: a full-width button at the bottom of a card or sheet (ActionBar in a card, «Save» in a sheet). Button 12 at 16 from a 16/24 corner. This is acceptable and should be checked on a mockup.

## 2. Inventory

Format: now = shape · visible · hit; proposed = radius · visible · hit.

### Buttons (§7, `ui/controls.tsx` `Button`, `IconButton`; `nav/*`)
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| Primary / secondary / outline / ghost / danger, phone | §7.1, §7.3; `controls.tsx:113` | capsule · 40 · 44 | 12 · 40 · 44 | ghost has no fill, so the shape only shows in pressed / focus states: give the press highlight the same 12 |
| Same, tablet / desktop `md` / `sm` | §7.1 | capsule · 36 / 32 · 44 | 10 / 8 · same · 44 | |
| ActionBar (pinned bottom) | §8.9; `actionBar.tsx`, `overlays.tsx:917,927` (sheet footer) | capsule · 44 · 44 | 12 · 44 · 44 | sheet-footer buttons are drawn by hand in `overlays.tsx`; move them to `Button bar` |
| `ButtonPair`, "Outlined main" | §7.3; `pairs.tsx` | capsule 44 | 12 · 44 | outline frame 1 px, radius 12 |
| `IconButton` header / `header.circle` | §12.13; `controls.tsx:226`, `headerIcon.tsx:46`, `screenHeader.tsx:700,721` | circle · 40 · 44 | 12 · 40×40 · 44 | back «‹», ＋, ⋯, bell, theme |
| `IconButton size="card"` | `roundButton.card` | circle · 32 · 44 | 8 · 32 · 44 | |
| Contact buttons in a row (call / SMS / route) | `listCard.tsx:115,417,563,570`, ContactRow | circle · 36 · 44 | 10 · 36 · 44 | |
| Quick actions row (Call · Text · Route · Photo · More) | `iconRow.tsx:53`, `quickAction.row` 44 | circle · 44 · 44 | 12 · 44 · 44 | same as the reference |
| Address line inline icons | `quickAction.inline` 36 | circle · 36 · 44 | **remove the line**, see §4 | |
| FAB ＋ (tab bar / header «＋») | `nav/Fab.tsx:149` | circle · 52 · 52 | 14 · 52 · 52 | yellow square, as in the reference |
| FAB menu / NavMenu / dock buttons | `Fab.tsx:93`, `NavMenu.tsx:144,223,233`, `ActionTile.tsx:14` | circle · 40 | 12 · 40 · 44 | |
| SideNav item (820+) | `SideNav.tsx:125,185,195` | capsule / inner | 12 | open = capsule today, closed = 14: two shapes for one item |
| Capsule «Итого ˄ $772» (folded total) | `totalFold`, `summaryLine.tsx:70` | capsule · 40 | 12 · 40 · 44 | |
| HelpLink «Open …›» | `overlays.tsx:1068` | capsule 40 | 12 · 40 | |
| "Hold / slow press" sample, showcase `Rows.tsx:76` | showcase | capsule 40 | 12 | showcase-only code |

### Fields and inputs
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| `TextField`, `SelectField`, `DateField`, `NumberField` | §11, А2, А6, А7; `controls.tsx` (`nestField`) | square **12 / 8 / 6** (ground / sheet / card) · 44 · 44 | **12 everywhere** · 44 · 44 | the main change of §6.1а, see above |
| Search (FilterBar, closed = icon) | `filterBar.tsx:386` | circle · 40 (phone) · 44 | 10 · **36** · 44 | same height as the chips in the row, see (a) |
| Search (open field) | `filterBar.tsx` | capsule-to-field 40/44 | 10 · 36 grows to the field 44? → keep **36** while inline | no jump in height when it opens in the row |
| `PctUsdField` % / $ | А1е; `pctUsdField.tsx:92,110` | capsule track 38, chosen capsule | 10 track, chosen 10 − 3 = 7 → **8** | segmented-like |
| Multi-value «⊖» | А14а `valueIcon` 22 | circle | keep the iOS Contacts glyph (it is an icon, not a plate) | |
| Signature pad, keyboard field sample | `Card inner` | 6 | 4 (card 16) | passive plate |
| Keyboard toolbar (iOS `InputAccessoryView`, «Done») | `numberField.tsx:172` | system bar, text button | no change | system |

### Chips, filters, tabs, segmented
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| Filter chips lane (All / Owes / New / VIP) | §5.5, А11; `filterBar.tsx:123` | capsule · **36** phone / 32 desktop · 44 | 10 / 8 · 36 / 32 · 44 (vertical slop only) | showcase list template draws them at **32** on a phone: mismatch with the 36 in `FilterBar` |
| «Фильтр» button | `filterBar.tsx:170` | capsule / circle · **40** · 44 | 10 · **36** · 44 | today 40 sits next to 36 chips: a 4-pt step in one row reads as a mistake |
| Chosen filter «VIP ✕» | `filterBar.tsx:289` | capsule · 32 | 8 · 32 · 44 | |
| `ChoiceChips` / `MultiChips` | `controls.tsx:1166,1219` | capsule · 36 | 10 · 36 · 44 | |
| `ViewTabs` (Overview · Estimates 2 …) | А1п; `viewTabs.tsx:173,196,270`, `tab.h` 30 | capsule · **30** · row 44 | 8 · **32** · 44 | 30 → 32: one height fewer (= `button.sm`) |
| `ViewSteps` (On the way · 2 On site …) | `viewTabs.tsx` | capsule 30 | 8 · 32 | |
| `Segmented` | А1; `controls.tsx:433,445,473,487` | capsule 36, chosen capsule 30 (36 − 3·2) | track 10, chosen 10 − 3 = **7 → 8** | the only place where the nested rule holds exactly |
| Fraction keys 1/8 … | А6.3 `fracKeys.tsx` | square (sheet 8) | 8 | already square, no change |
| `TagChip`, `MetaTag`, `StatusChip` | `controls.tsx:273,518,566`, `listCard.tsx:171,184` | capsule · 24 | 6 · 24 · 44 if pressable | |
| `StatusPill` (Owes, Client, Done) | А10; `statusPill.tsx:43`, `statusPill` | capsule · 24 · — | 6 · 24 | not pressed in a list row |
| StatusMenu badge «New ˅» | А10, `statusPill.hMenu` 32 | capsule · 32 with frame · 44 | 8 · 32 · 44 | |
| `TonePill`, `CountPill` | `figures.tsx:365,386` | capsule 24 / 19 | 6 | |
| «Demo» plate | `demoMark.tsx:43` | capsule 20 | 6 | its dot 6 stays round (indicator) |
| Tab-bar red count «2» | `TabBar.tsx:187`, `tabBar.badge` 18 | circle 18 | **keep round** | iOS badge convention, an indicator |
| Bell count / dot | `headerIcon.tsx:73–81`, `header.bellDot` 8 | circle | keep round | indicator |

### Selection controls
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| `Toggle` (switch) | А5; `controls.tsx:297–321`, `switch` 42×24 knob 18 | capsule + round knob · 42×24 · row 44 | **keep** | see (c): it is not the system switch, it is our own drawing in its shape |
| `ModeToggle` % · off · $ | §8.7а; `modeToggle.tsx:62,70,82` | capsule 30, knob 24 | keep the capsule (a switch family) | |
| `ToggleRow framed` | `toggleRow.tsx:71` | square 8 | 12 (it stands among fields: a field) | |
| Checkbox (`FilterRow` multiple) | `filterBar.tsx:323`, `checkbox` 22 r7 | square r7 · 22 · row 48 | 6 | |
| Radio (`FilterRow single`, `PickerSheet` ring) | `filterBar.tsx:323`, `pickerSheet.tsx:57` | circle 22 | **keep round** | see (d) |
| `DoneCircle` / `DoneMark` / CheckList dot | А4; `doneCircle.tsx:84`, `checkList.dot` 22 | circle 22 · row 44 | **keep round** | Reminders convention, see (d) |
| `OptionTile` | А2б | square (sheet 8) | 8 | no change |
| `OptionRow` / `ChoiceRow` check | А2а | glyph ✓ | no change | |
| `Stepper` − / ＋ | А6; `controls.tsx:1064`, `dockBtn` 40 | circle · 40 · 44 | 12 · 40 · 44 | |
| `DayStrip` day | §12.12; `dayStrip.tsx:66`, `dayPill` 46×64 | capsule 46×64 (r 23) | 12 · 46×64 · same | the day has an outline when chosen; square 12 reads as a calendar cell (iOS Calendar uses a circle only on the number) |
| `DayStrip` "has visits" dot | `dayStrip.tsx:96`, 4 | circle 4 | keep | indicator |
| `DatePick` chosen day | `DatePick.tsx:113` | circle | 8 · 36 | a calendar grid of squares, like the strip |
| Arc color picker "Choose …" | §9б.6а; `arcColorPicker.tsx:395` | capsule glass button 40 | 12 | card r22 → 16 |
| Color swatch in a field / row | `select.swatchField` 18 / 24 | circle | keep round | a paint sample; reads as a "dot" |
| Brand color samples | `app/company/[section].tsx:597` | circle 40 (pressable) | 12 · 40 · 44 | |
| `ColorField` (А15) | `colorField.tsx` | field | 12 | |
| Slider | — | none in the app (grep: only the `sliders` icon) | — | |

### Identity, icons, indicators
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| Avatar (initials, photo) | `controls.tsx:546`, `groupedList.tsx:338`, `figures.tsx:125`, `screenHeader.tsx:197,198`, `avatar` 28/36, root 40–47 with ring | circle | **keep round** | a face; HIG and every CRM (Jobber, HCP) |
| Row lead **icon** plate (not a face) | `groupedList.tsx:305` | circle 36 | 10 · 36 | like the icons in iOS Settings; keeps "a face is round, a thing is square" |
| `StatTile` icon | `statTile.tsx:72`, 28 | circle | 8 | |
| `FigureRow` icon | `figureRow.iconRadius` 10 | square 10 | 10 | already square |
| Empty-state icon plate | `surfaces.tsx:374` (`Empty`), 68 | circle 68 | 16 (= card) | |
| `SyncBadge` / queue-line plate | `surfaces.tsx:416,449` | capsule | 8 | |
| «?» help | Б7; `overlays.tsx:1043`, 18 | circle 18 · 44 | **5** · 18 · 44 | at 18 it should be a square that reads as a button; alternatively keep round as a glyph. Recommend square for consistency with the rule "you press it" |
| Status dot (legend, demo dot, "Now" dot) | `demoMark.tsx:44,74`, `PlanParts.tsx:480`, `stepDot` 10 | circle 4–10 | **keep round** | see (b) |
| `StepLine` marker | §8.15; `stepLine.tsx:64`, 18 | circle | keep round | a status point on a line (timeline convention) |
| Checklist / chart progress bar | `checklistProgress.tsx:51`, `charts.tsx:119` | capsule 4 / 8 | **2** (r = h/2 at 4 is a capsule anyway; set 2 / 4) | at 4 high the difference cannot be seen: change the token only, so no capsule is left in the code |
| Chart bars | `chart.barRadius` 8 | 8 top | 4 | squarer, in tune with the blocks |
| Sheet grabber 36×4 | `overlays.tsx:896` | capsule | keep (system) | iOS grabber |
| Brand mark rings (splash) | `brand.tsx:99` | circles | keep | the logo is not UI |

### Surfaces
| Element | Where | Now | Proposed | Note |
|---|---|---|---|---|
| `Card`, `NowCard`, `StatTile`, `ConfirmDialog` | §6.1; `radius.card` | 22 | **16** | see §1 |
| `ListGroup` on the ground, `ListCard` | `radius.inner` 14 | 14 | 12 | one number with the field |
| Card on sheet glass | §6.1 | 8 | 8 | no change |
| Sheet | Б1; `sheetRadius` 24 | 24 | 24 | system geometry |
| Menu (glass) | Б4; `overlays.tsx:218` | 14 | 12 | |
| Toast | Б8; `overlays.tsx:1318` | 14 | 12 | its «Undo» is a button 32: 8 |
| Banner | Б9; `banner.tsx:177` | nested 6 | 4 (card 16) | |
| Tooltip / popover tip | Б6; `tip.radius` 8 | 8 | 8 | |
| Swipe actions (Б13) | `swipeRow.tsx:110`, 80 wide | clipped by the card radius | follows the card: 16 | |
| `IntervalPlate` (8:30 AM) | `figures.tsx:246`, 26 | capsule | 8 | |
| Showcase "Row background" sample | `Rows.tsx` | capsule 43 | 12 | |

## 3. Answers

**(a) Smaller filter chips. Yes, this is right, but only if the size is the same within a row.** HIG asks for a **44×44 hit area**, not a visible size. Apple's own filter / scope chips (Mail, Photos, App Store) and segmented controls are 28–36 visible. Chips are a quiet secondary layer. Making them 40 like the buttons would make the filter row as loud as the main action (§7.3: hierarchy by style, not size, but a row of 40-pt plates still competes). The real defect is the mix *inside the row*: today chips 36, the «Фильтр» and search buttons 40, and 32 in the showcase list template. **Proposal:** the whole filter row is 36 visible (32 on desktop), hit area 44 with slop **only up and down** (gap 8 between chips, so left/right slop would overlap; Н-48 already says this). View tabs 30 → 32.

**(b) Status dot: keep round.** At 4–10 pt a rounded square cannot be told from a circle (the radius would be 1–2 px). A round dot is the universal "indicator" glyph (iOS unread dot, badges, Calendar). A square dot would read like a tiny button or a pixel mistake. This also keeps the rule clean: round = it cannot be pressed.

**(c) Switch: keep it, but note this.** Our `Toggle` **is not the system `UISwitch`**. It is drawn by hand in `controls.tsx` (42×24, yellow, knob 18). The reference picture shows a green 51×31 iOS switch, which is not what the app renders. Keep the capsule shape: the switch's shape is its meaning on both platforms, and a square switch looks like a web toggle. `ModeToggle` stays a capsule too. Whether to swap ours for the native `Switch` is a separate question; not in this task.

**(d) Checkbox and radio.** Checkbox: already a square (r 7) → 6, the convention on every platform. Radio: **keep round**. Round vs square *is* the signal "one of" vs "several" (`FilterRow single` vs multiple), and squaring the radio erases it. `DoneCircle` (the checklist's "done"): **keep round**, like Apple Reminders. It is a completion mark, not a multi-choice checkbox. The founder can override this one; it is the only round thing that is pressed often.

## 4. The address line and its route button (outside the shape task, but asked)

In "Object: header and actions" (`shots/parts-00.png`) the header has a **separate line «1420 Oak St, Austin ›» with call and SMS circles**, and then a **quick-actions row Call · Text · Route · Photo · More** right under it. Call, Text and Route appear **twice** on one screen (§1.3 / reviewer item 3: two identical actions in one place). The founder's idea of putting a route icon next to the name would add a third Route.
**Recommendation:** remove the address line entirely. The address goes into the "⌄" panel under the name (as the founder wants). Route stays where it already is, in the quick-actions row, now a 44 square. This matches Jobber / Housecall Pro: the address sits in the client details, and "Directions" is an action button. If the founder still wants a route button by the name, it should *replace* Route in the quick-actions row, not duplicate it, and it must not collide with the name's «⌄» (24) in a 44-pt hit area.

## 5. Size of the change

Tokens: `packages/design-tokens/src/index.ts` (`radius`: drop `pill` / `chip` for controls, add `xs` / `sm` / `md` / `lg` / `xl`, `card` 16, `inner` 12; `tab.h` 32; `chart.barRadius` 4; `checkbox.radius` 6), plus `tokens/foundation.css`, `tokens.css`, `components.css` (`--radius-pill` / `chip` / `card` / `inner`), and `tokens.md`. Better still: one helper `controlRadius(h)` so screens never pick a number.

Code sites (approx, excluding the Gutters module, which has 4 `radius.pill` + 10 own radii for its own chat to decide):
| File | Sites |
|---|---|
| `ui/controls.tsx` | 13 pill/chip + 2 h/2 + `nestField` in TextField (≈ 16) |
| `ui/listCard.tsx` | 9 |
| `ui/templates/screenHeader.tsx` | 7 (4 stay round: avatar, ring) |
| `ui/filterBar.tsx` | 5 + height 40 → 36 (2) |
| `ui/surfaces.tsx` | 4 (+ Card radius via token) |
| `ui/overlays.tsx` | 4 pill + 1 h/2 + menu / toast 2 |
| `ui/headerIcon.tsx` | 4 (2 stay: dots) |
| `ui/figures.tsx` | 4 (1 stays: avatar) |
| `ui/templates/demoMark.tsx` | 4 (2 stay: dots) |
| `ui/viewTabs.tsx` | 3 + `tab.h` |
| `nav/NavMenu.tsx` 3, `nav/SideNav.tsx` 3, `nav/Fab.tsx` 2, `nav/TabBar.tsx` 1 (stays) | 9 |
| `ui/pctUsdField.tsx` 2, `dayStrip.tsx` 2 (1 stays), `checklistProgress.tsx` 2, `charts.tsx` 2, `modeToggle.tsx` 3 (stay), `statusPill.tsx` 1, `statTile.tsx` 1, `iconRow.tsx` 1, `stepLine.tsx` 1 (stays), `doneCircle.tsx` 1 (stays), `summaryLine.tsx` 1, `arcColorPicker.tsx` 1, `groupedList.tsx` 2 (1 stays), `pickerSheet.tsx` 1 (stays), `toggleRow.tsx` 1 | ≈ 22 |
| `features/DatePick.tsx` 1, `features/ActionTile.tsx` 1, `features/PlanParts.tsx` 1 (stays), `features/showcase/Rows.tsx` 1, `app/company/[section].tsx` 1 | 5 |
| `ui/nestedRadius.tsx` / `nestedRadiusPairs.ts` (pairs: card 16, inner 12, controls leave the nesting) | 2 files |

That is about **100 sites in about 30 files**; roughly 80 change and about 20 deliberately stay round. Tests to update: `test/nestedRadius.test.ts` (exception list: "capsules and circles" → "controls by scale; avatars / dots / switch / radio / done"), `designSystem.test.ts`, `viewTabs.test.ts`, `dayStrip.test.ts`, `fontScale.test.ts`, `fillSelection.test.ts`, `groupedList.test.ts`, `planSlots.test.ts`, `leadRows.test.ts`, plus about 20 e2e specs that mention pill / capsule. A new guard is needed: no `radius.pill` and no `h / 2` in `src/` except the named list of round things.

DS sections to rewrite: **§1.4 п.18** (nested rule wording), **§2.2** (radius tokens, `tab.h`), **§6.1** (card 22 → 16, inner 12), **§6.1а** (pairs table, exception 1 rewritten as "controls by scale" + the named list of round things), **§7.1 / §7.3** ("capsule" / "circle 40" → square 12; IconButton), **§8.9** (ActionBar), **§8.15** (StepLine stays round, say so), **§9 А1** (segmented 36 → 10 / 8), **А1п** (tabs 32, radius 8), **А1е**, **А5** (switch stays a capsule, our own drawing), **А4** (checkbox 6, done circle round), **А10** (status pill / badge 6 / 8), **А11 + §5.5** (filter row 36 throughout, slop vertical only), **А15**, **Б1, Б4, Б6, Б7, Б8, Б9, Б13** (sheet 24 stays; menu / toast 12; «?» square 5; swipe follows the card), **§12.11–12.13** (header buttons, quick actions, DayStrip "pills 46×64 r23", round buttons table), **§12.12** (visual language numbers), **§18.2** (brand mark r12, no change), **§21.1** (new guard), **§21.0** (showcase: a "Shapes" sample: the scale on one card, and what stays round). Plus the changelog entry.

## 6. Before rollout
- Mockups in both themes (founder rule: show pictures, not text): an object screen, a list with the filter row, a sheet with fields and the footer button, Home. Check especially a full-width button at the bottom of a card or sheet (12 inside 16 / 24).
- A 12 radius at 40 high is clearly a square: fine. Check that 6 at 24 (status pills) does not look "sharp" next to 12 controls on 390 with large text.
