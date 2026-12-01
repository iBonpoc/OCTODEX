# Claims to verify — two external UX audits of gorix.expo.app (29–30.11.2026)

Статус: **проверка внешних аудитов для основателя (01.12.2026)**; итог и задачи — README этой папки.

Source: the founder pasted two audits written by other AIs ("Muse" — Playwright + computed styles, 390×844, also 360/320/1024; and "ChatGPT" — accessibility tree + screenshots 397×844). Treat every claim as unverified. Demo data and app state may differ between their sessions and now (main has moved since 29.11).
IDs: C = critical, M = major, m = minor, DS = design-system, Q = "decision for the owner", P = positive claim.

## Critical (as claimed)
C1 Bottom sheets are semi-transparent: page text shows through and collides with sheet text (Plan → Filters, client → Client status, estimate → choose client), both themes. Claimed cause: token themes.ov = rgba(...,0.88) used instead of themes.ovSolid. (ChatGPT saw no show-through.)
C2 A Missed visit shows "On my way" as the main action (EN demo, 29.11). ChatGPT found no missed visit.
C3 Token component.timeSlot.meridiem = 6 (meridiemLine = 5) while font.minSize = 12 → AM/PM in Plan day chips unreadable.

## Major
M4 Bottom tab bar active state: no tab highlighted on Jobs, Calls, Messages, Tasks, Settings, Plan (opened via More), job card; on More root and app Settings "Home" is highlighted; job card opened from Jobs highlights Clients.
M5 "Schedule visit" from client card saves with no technician and no warning → visit "Не назначен".
M6 Estimate /estimate/e5 (Sarah, $3,420, Approved) says "Позиции не сохранены в этой смете" — total with no line items.
M7 Two validation patterns: lead form = button always on + errors under fields (DS §9/§11); client/job forms = disabled button + reason text (DS §12.11 prototype v2). DS states both.
M8 Plan → Filters sheet: no Reset / "All", Done is a small grey pill bottom-left (ChatGPT said "Сбросить" exists and restores all).
M9 Turning on Gutters replaces the Plan tab with Gutters in the tab bar (Plan moves to More).
M10 Gutters price list empty: "Нет в прайсе: 26", work prices "— / ft"; canvas doesn't warn, first measurement totals $0.
M11 Truncation: client list address "4512 Ventura Cany… , Sherman Oaks" (dangling comma); visit chip "Gate code 4…" (full text only via tap → sheet "Доступ"); client-card tab row cut on the right without fade; filter-chip rows cut without fade (Leads/Clients/Jobs; also at 1024).
M12 Gutters canvas "Как рисовать" card has no visible close (no X; tap outside and Esc don't close; a drag starts drawing).
M13 David Kim: job $680 (Jobs, client card) vs invoice $1,840.
M14 Periphery drift: Jobs header has no search and no "+"; Suppliers / Purchase orders / Team cards 202–207 px tall, radius 14 vs list standard 77 px / radius 22; Team uses text CTA "Пригласить" instead of "+"; Messages has "?" before "+".
M15 Two header patterns inside one section: Money (Estimates/Invoices with avatar vs Expenses with back+More); More-section (Messages with avatar vs Jobs/Calls with back).

## Minor
m16 Status styling: filled capsules (status picker, Missed/Overdue, PO "Отправлен") vs coloured text + icon (Working, Running late, Запланирован); "Working" uses an info icon.
m17 Demo badge in 3+ positions (greeting row / own row under avatar / next to breadcrumb).
m18 "+" and "…" menus: item icons on the RIGHT, text inset ~47 px, no separators; menu overlaps screen title; "Import from CSV" icon is a dollar-document. Audit claims HIG and Material put menu icons on the LEFT.
m19 Chip heights vary 24/30/32/36/37/40; filter chips are 36/40 while token component.chip.h = 24.
m20 Forms: two families (modal X + sticky bottom bar: client/lead/estimate; flow form with button at the end: expense/catalog/supplier) with no rule; placeholders "(555) 555-0100" / "client@example.com" look like real values; expense form opens prefilled (Home Depot / Materials / Sarah's job); catalog shows one summary error not per field; lead Street placeholder truncated; client-picker rows show "›" though tap = select & close.
m21 i18n: ES "1 vencidas"; ES untranslated "checklist" and "Demo"; RU tab "Gutters" untranslated; RU time "11:07 PM" instead of 24h.
m22 Expenses month total "$1,375" without minus while rows are −$491 / −$884.
m23 Tasks header truncates back label "More" to "Mo…".
m24 Invoice INV-0105 detail breadcrumb says "Смета".
m25 Canvas floor selector "Эт 1" has a blue outline — colour outside the palette; "two fingers zoom" hint uses a magnifier icon.
m26 Design-system showcase (tokens, §1–§25, Graphite switch) is visible to end users in production settings — should be behind a developer flag.
m27 Section titles render 32 px while token display = 30.
m28 Route /invoices → "No such page" (real route /invoice).
m29 Jobs tip banner takes ~15% of first screen.
m30 Header round buttons 40×40 (claimed fine if hit area 44 via hitSlop — not checkable from render).
m31 Cold web load: white screen without logo; in-app transitions show full-screen "Loading…", no skeletons (DS §14 describes skeletons).
m32 Offline: test switch shows "Без сети · в очереди: 0" (ChatGPT) but no pinned offline bar on Home (DS §16) and More says "Online · everything saved" (Muse).
m33 Gutters module settings: one very long screen without anchors/search.

## Design-system contradictions (claimed)
DS1 radius.sheet = 28 vs component.sheetRadius = 24.
DS2 scrim: themes.scrim alpha 0.30 light / 0.50 dark vs component.dimOpacity = 0.45; recommends light 0.40.
DS3 meridiem 6 vs minSize 12 (= C3).
DS4 component.header.sheetClose = 32 vs hit 44 vs rendered 40.
DS5 component.menuW = 240 vs component.select.menuMaxW = 280; "+" menu renders 278.
DS6 component.tab.fadeW = 32 vs component.tabBar.fade = 18 (naming).
DS7 Selected row: Choice A2a "check on the right, no fill" vs Estimate rows "raised fill + check" (#1306).
DS8 size.fab = 52 and Buttons §7 "52 circle bottom-right on phone" — no FAB exists in the app ("+" is in the header).
DS9 component.popoverW = 360 on a 360-wide phone (no margins).
DS10 Token "off" contrast on surface 1.56 / 1.52 (fails 3:1 for graphics); accText on acc 4.78 light (borderline).
DS11 Missing in DS: filter-chip component; rule for header families; Demo badge position; list-card height (listRow.h = 56 only); no "Screen patterns" section (list / object / form archetypes).
DS12 themes.glow empty in both themes; ~200 component tokens, many single-screen; print styles (classic/modern/compact, drawingPrint, shopSheet) in the core DS.
DS13 Graphite (§25) is a dead pilot — the switch only shows a showcase section; Prototype v2 (§12.11) half-implemented (compact header on scroll, object header, reason-button validation, pinned tab fade — yes; pinned bottom main button on objects and job step timeline — no).
DS14 DS §10 says the "+" menu is a sheet ("Совет, статус, меню «+» — лист по содержимому") but the app uses a dropdown popover.
DS15 DS §9: up to 4 short options = segmented; more = field with menu; "no second row/strip of chips" — but list filters are scrolling strips of 5–7 chips.
DS16 §12.11 List template says "chips in one strip" — contradicts §9.
DS17 Showcase shows only the active theme; DESIGN-SYSTEM.md rationale not visible in-app.

## Questions for the owner (as claimed)
Q1 Graphite: delete or continue. Q2 Prototype v2 unimplemented half: finish or cancel. Q3 Plan tab replaced by Gutters: intended? Q4 Who fills the 26 Gutters prices. Q5 Translate checklist templates with UI language? Q6 Offline bar §16: bug or dropped? Q7 Add "Screen Patterns" section to DS and bring Suppliers/PO/Team/Jobs to the list archetype?

## Positive claims
P1 No horizontal overflow at 320/360/390/1024; 16 px side padding everywhere; card radius 22; tab bar 86 px.
P2 Money arithmetic consistent (Sarah 3420 − 342 = 3078; owed 1840 + 960 = 2800).
P3 Empty states and empty search are exemplary; RU localisation good; dark theme complete.
P4 Status never colour-only (icon + word).
P5 "Sarah Mitchell duplicate client" was withdrawn — one client, two properties.

## Side effects left in the demo by the auditors (claimed)
S1 A visit for Sarah on 1 Dec 8:00–10:00 "Не назначен" was created. S2 An empty Gutters draft "Без адреса, 0 ft" was auto-saved. (Demo data is local per browser — check whether these can affect anyone else.)
