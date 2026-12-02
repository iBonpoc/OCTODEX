# Папка `design/` — оглавление

Статус: действует · сверено 01.12.2026 · обложка библиотеки — `../docs/README.md` (раздел 4 «Дизайн»).

**Правила вида и поведения — только `gorix-ds/GORIX-DS.md` — «Дизайн-система GoRix»** (решения основателя 11.11.2026, #2893, #3241; одна система — правило 32 `CLAUDE.md`). Всё остальное в этой папке — материалы, из которых он вырос, черновики и архив; правилами они не считаются. Где они расходятся с дизайн-системой, верна дизайн-система. Папку `gorix-ds/` ведёт исполнитель дизайн-системы (до 01.12.2026 — `naryad-ds/`, документ `DESIGN-SYSTEM.md`). Это оглавление только называет файлы, ничего не переносит.

## Что здесь

| Где | Что это | Статус |
|---|---|---|
| `gorix-ds/` | **«Дизайн-система GoRix»** — `GORIX-DS.md` (единственный документ правил, #2893, #3241, правило 32 `CLAUDE.md`); `tokens/` — `theme.css`, `status.css`, `foundation.css`, `components.css`, `print.css`, `icons.json` (зеркало `packages/design-tokens`, сторож `mirror.test.ts`) и `tokens.css` + `tokens.md` (строятся из `index.ts`: `npm run gen -w @octo/design-tokens`, сторож `generated.test.ts`); `tests/` — контраст и состав папки (`npm test` из корня) | действует |
| `archive/` | Не правила, только история: `naryad-2026-11/` — старые файлы и образцы «Наряда» (`.md`, `.dc.html`, `dist/`, `components/`, `Tokens.swift`, их тесты); `gorix-draft-2026-11-26/` — черновик «Дизайн-система GoRix 2.0» (`GORIX-DS.md` 2.0–2.1.2, `MAP.md` — карта разделов и расхождения 26.11, `CHANGELOG.md`, `modules/`), его правила, которых не было в документе, перенесены в `gorix-ds/GORIX-DS.md` (#3241, PR-2); `styles-2026-11-03/` — 12 стилевых прототипов начала ноября (`aurora-bento`, `copper-glass-direction`, `daylight-glass-direction`, `frost-calm`, `graphite-instrument`, `lime-ledger`, `paper-air`, `prism-calm`, `prism-glass`, `satin-copper`, `vision-smoke`, `volt-night`), их разбор — `review/` | архив |
| `brand-gorix-draft/` | Бренд GoRix: знак, логотип, заставка, где показывается бренд. Памятка чата «Бренд» — `HANDOFF.md`, набор — `logo-spec.md`, где бренд и анимация — `usage-map.md`, просмотр — `preview.html`, `usage-preview.html` (11.11.2026) | черновик: переименование в GoRix — отдельной задачей после логотипа и значка |
| `review/` | Дизайн-ревью и аудит контраста 11 стилевых прототипов (`design-review.md`, 03.11.2026), снимки `01…10-*.png`, `contrast-failures.csv`, скрипты `audit-scripts/` | справочно: выбор направления сделан 20.11 (`../docs/archive/design-2026-11-21/2026-11-20-direction/06-decision.md`) |
| `compare/` | Страницы «как есть \| как будет» для основателя (CLAUDE.md, #2744, #2750). `founder-questions-ds1.html` — исходник страницы вопросов чата «Дизайн-система №1» (claude.ai/artifact/RkXYY5MmZ2tJxUGxLPmYDN; ответы — в её базе, коллекция `answers`), снимки встроены, 7,4 МБ; сохранён при закрытии чата 26.11 (#2933). Постоянная страница — задача #2939 (спека 69 §9, волна Ж0а) | рабочий материал до #2939 |

Материалы выбора вида 20–21.11, каркасы и ревью — в `../docs/design/` (оглавление `../docs/design/README.md`; материал, не правила), макеты — `../docs/prototypes/`.
