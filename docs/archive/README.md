# Архив документов

Статус: действует (26.11.2026). Заменённые документы — только чтобы найти, откуда что взялось; не правятся. У каждого в шапке «чем заменён». Ничего не удаляется (вопрос #2680).

Здесь лежит: тексты заменённых документов.  
Сюда нельзя: картинки и действующие правила.  
Хранить: всегда, только текст.

| Документ | Чем заменён |
|---|---|
| `00-roadmap.md` | `10-build-plan.md` §0, этапы 1–6 (правило 22), карта пути `15-story-map.md` |
| `05-user-flows.md` | структура — спека `specs/13-app-structure.md`; пути — карта `15-story-map.md`; сценарии — `13-core-workflow-spec.md`, `specs/15-flows.md`; экраны — `screens/SCREEN-MAP.md`; вопросы Q — #2912, сверка сценариев — #2913 |
| `16-audit-2026-11-04.md` | полный аудит `audit/archive/2026-11-11-full-audit.md`, план `audit/2026-11-11-release-plan.md`, колонка «Покрытие» карты `15-story-map.md` §4; открытые находки — #2707 (Р3), #2900 (Р9, Р13, Р14) |
| `06-architecture.md` | короткий «как устроено сегодня» `../06-architecture.md` (сверен с кодом 26.11.2026) и статусы ADR `../adr/README.md`; несделанное — в ADR-004, ADR-006, ADR-007 и спеках; ссылки «`06-architecture.md` §N» из старых документов ведут сюда |
| `02a-pricing-and-unit-economics.md` | спека `specs/44-plans-limits.md`, исследование `audit/2026-11-15-research/E-pricing-research.md` |
| `09-design-system.md` | бриф первого направления «Copper Glass» (ноябрь) — заменён документом «Дизайн-система GoRix» `../design/gorix-ds/GORIX-DS.md` (одна система, #3241) |
| `design-DESIGN-yaml-2026-11-21.md` | бывший `docs/design/DESIGN.md` — список цветов и шрифта в YAML (второй источник чисел) — заменён токенами `packages/design-tokens/src/index.ts` (#3241) |
| `design/gorix-ds/GORIX-DS.md §23а` | бывшая спека 63 «Опись → чем станет в „Графите“» — закрыта решением #3241 (одна дизайн-система, «Графит» удаляется; принятое уже в `src/ui`) |
| `design/gorix-ds/GORIX-DS.md §23а (материалы 20–21.11 удалены, #3862)` (`2026-11-20-direction/` — исследование, бриф, 4 дизайнера, дебаты и решение 20.11; `review-2026-11-21/` — 12 ревью каркасов 21.11 и `report.html`) | выбор направления 20.11 перекрыт решением «одна дизайн-система» #3241 и документом `../design/gorix-ds/GORIX-DS.md` (правило 32); выводы ревью 21.11 перенесены в `../design/LAYOUT-RULES.md` и DS (правила анти-слоп — в `GORIX-DS.md`); в архиве с 02.12.2026 (#3382) |
| `design/gorix-ds/GORIX-DS.md §23а (материалы 20–21.11 удалены, #3862)` — каркасы и макеты: `SCREENS.md`, `wireframes.html`, `design/gorix-ds/GORIX-DS.md §12.11` (каркасы v1/v2), `visual-v1.html`, `accent-options.html`, `accent-picker.html` | вид — `../design/gorix-ds/GORIX-DS.md` и `design/gorix-ds/GORIX-DS.md §12.12`, акцент — решение основателя 21.11 (#2350, палитра A); в архиве с 02.12.2026 (#3382). Оставлены в `docs/design/` (на них ссылается код или DS): `BUILD-PLAN.md`, `object-cards.html`, `client-card.html`, `palette.html` |
| `design/gorix-ds/GORIX-DS.md §23а` | бывшая спека 66 «выбор основателя из сравнения дизайн-систем» — закрыта решением #3241 (одна дизайн-система, правило 32), в архиве с 02.12.2026 (#3382) |
| `prototypes/` (`doc-actions`, `gutters-plan`, `list-cards`, `list-filters`, `price-update` `.html`) | пробные макеты 11–20.11 — заменены спеками 06, 31, 33, 53 и `../design/gorix-ds/GORIX-DS.md`; в архиве с 02.12.2026 (#3382) |
| `inputs/` (`gpt-octo-brief-2026-11-02.md`, `external-crm-entities-gap-analysis.md`) | входящие материалы 02–03.11: разбор брифа — `../inputs/gpt-brief-review.md`, сущности — `../04-domain-model.md`; в архиве с 02.12.2026 (#3382) |
| `03-prd/mvp-scope.md` | фиксация MVP 03.11 — заменена этапами 1–6 (правило 22), `../10-build-plan.md` §0; в архиве с 02.12.2026 (#3382) |
| `ai/` (`HANDOVER-*` смен №21–№27, `LOG.md`, `BOARD-archive.md`, `OLD-PR-TRIAGE-2026-11-24.md`, `TEST-LIST-2026-11-24.md`, `MAC-ENV-2026-11-24.md`) | бывшие `docs/ai/*`: памятки и журналы руководителей 05–25.11 — уроки выписаны в `../notes/2026-12-02-handover-lessons.md`, `../../.claude/rules/`, `../ai/DIRECTOR.md`, `../ai/WORKER.md`, `../ai/MAC.md`, `../ai/CHECKS.md` §9; живое — GitHub Issues и `../ai/BOARD.md`; в архиве с 02.12.2026 (#3382) |

Архивы внутри разделов: `adr/archive/` (ADR-003, ADR-008).
