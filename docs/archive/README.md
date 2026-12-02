# Архив документов

Статус: действует (26.11.2026). Заменённые документы — только чтобы найти, откуда что взялось; не правятся. У каждого в шапке «чем заменён». Ничего не удаляется (вопрос #2680).

| Документ | Чем заменён |
|---|---|
| `00-roadmap.md` | `10-build-plan.md` §0, этапы 1–6 (правило 22), карта пути `15-story-map.md` |
| `05-user-flows.md` | структура — спека `specs/13-app-structure.md`; пути — карта `15-story-map.md`; сценарии — `13-core-workflow-spec.md`, `specs/15-flows.md`; экраны — `screens/SCREEN-MAP.md`; вопросы Q — #2912, сверка сценариев — #2913 |
| `16-audit-2026-11-04.md` | полный аудит `audit/2026-11-11-full-audit.md`, план `audit/2026-11-11-release-plan.md`, колонка «Покрытие» карты `15-story-map.md` §4; открытые находки — #2707 (Р3), #2900 (Р9, Р13, Р14) |
| `06-architecture.md` | короткий «как устроено сегодня» `../06-architecture.md` (сверен с кодом 26.11.2026) и статусы ADR `../adr/README.md`; несделанное — в ADR-004, ADR-006, ADR-007 и спеках; ссылки «`06-architecture.md` §N» из старых документов ведут сюда |
| `02a-pricing-and-unit-economics.md` | спека `specs/44-plans-limits.md`, исследование `audit/2026-11-15-research/E-pricing-research.md` |
| `09-design-system.md` | бриф первого направления «Copper Glass» (ноябрь) — заменён документом «Дизайн-система GoRix» `../design/gorix-ds/GORIX-DS.md` (одна система, #3241) |
| `design-DESIGN-yaml-2026-11-21.md` | бывший `docs/design/DESIGN.md` — список цветов и шрифта в YAML (второй источник чисел) — заменён токенами `packages/design-tokens/src/index.ts` (#3241) |
| `63-graphite-inventory.md` | бывшая спека 63 «Опись → чем станет в „Графите“» — закрыта решением #3241 (одна дизайн-система, «Графит» удаляется; принятое уже в `src/ui`) |
| `design-2026-11-21/` — каркасы и макеты: `SCREENS.md`, `wireframes.html`, `wireframes-v2.html` (каркасы v1/v2), `visual-v1.html`, `accent-options.html`, `accent-picker.html` | вид — `../design/gorix-ds/GORIX-DS.md` и `../design/visual-v2.html`, акцент — решение основателя 21.11 (#2350, палитра A); в архиве с 02.12.2026 (#3382). Оставлены в `docs/design/` (на них ссылается код или DS): `BUILD-PLAN.md`, `object-cards.html`, `client-card.html`, `palette.html` |

Архивы внутри разделов: `adr/archive/` (ADR-003, ADR-008).
