# Карта чтения — что читать по направлению

Статус: действует · сверено 31.12.2026 · ведёт архивариус (ночной заход, #5087; журнал — `../notes/review-v2/founder-answers-1.md`).

**Зачем.** Чтобы исполнитель не читал весь репозиторий. Всем: `CLAUDE.md`, верх `BOARD.md`, `WORKER.md`, своя задача. Дальше — только строка своего направления. Нет строки или неясно — спросить главу своего направления (`BOARD.md`).

**Не читать никому:** `docs/archive/**`, `docs/notes/archive/**`, `docs/notes/2026-11-25-docs-inspection.md` (опись с путями до переноса), `docs/design/**` (кроме `docs/design/2026-12-18-cards/SPEC.md` и уточняющего его `docs/design/2026-12-23-cards/SPEC.md` — действующий шаблон карточек, DS §8.9б), прототипы — это история, а не правила. Журнал решений основателя целиком читать не нужно: искать в нём слово по теме (`grep`).

| Направление | Читать (3–7) | Не читать |
|---|---|---|
| **Gutters** | `.claude/rules/gutters.md`; `docs/decisions/gutters.md`; `docs/specs/33-gutters-module.md`, `33-gutters-workflow.md`; спека своей части (`33-gutters-*`, `67`, `70`, `72`, `77`, `79`, `83`, `89`); `docs/specs/61-gutters-prices.md` и `docs/inputs/` (прайс, #4178) — если деньги | остальные `33-*` без нужды; `33-gutters-canvas-ideas.md` (копилка идей) |
| **Смета** | `docs/specs/07-estimates.md`, `75-open-estimate.md`, `55-company-markup.md`; `docs/notes/review-v2/estimate-audit/MAP.md` (§12–§14); задача-план #4299; экран сметы целиком — #5571 и очередь в #5133; `packages/estimating-engine` (правило 8) | старые волны сметы в `docs/notes/archive/` |
| **Документы клиенту, PDF, подпись** | `docs/specs/49-document-send-moment.md`, `81-client-estimate-page.md`, `41-contract-pdf-fonts.md`, `29-signature-fullscreen.md`, `07-email.md`; правило 7 (`tFor(docLanguageFor(…))`) | — |
| **Счёт и оплата** | `.claude/rules/payments.md`; `docs/specs/18-money-reports.md`, `35-stripe.md`, `82-change-orders.md`; `docs/notes/review-v2/money-audit/MAP.md`. Оплата в приложении отложена (13.12, #4304) | `62-subscription-apple.md` (это тариф, не оплата клиента) |
| **Лиды / CRM** | `docs/14-leads-spec.md`; `docs/specs/76-leads-card.md`, `34-lead-intake.md`, `80-why-lost.md`; `docs/specs/74-job-hub.md` (работа, выезд); приём лидов Thumbtack — `docs/market/thumbtack-leads.md`, #5582 | — |
| **DS / вид** | `design/gorix-ds/GORIX-DS.md` (единственная) и приложения рядом `components.md`, `screens.md`, `behavior.md`, `documents.md`, `gutters.md`, `checks.md` — по задаче (таблица «§ → файл» в начале); карточки — `docs/design/2026-12-23-cards/SPEC.md`; `packages/design-tokens/src/index.ts`; `.claude/rules/screens.md`; `docs/specs/68-lists-objects.md`, `56-choice-controls.md`; `docs/decisions/design.md`; **решения 18–19.12** — журнал (`../notes/review-v2/founder-answers-1.md`, раздел «18–19.12.2026»): одна форма (#4694), Inter, шаблон карточки (#4692); **29–31.12** — раздел «29–31.12.2026»: жёлтая рамка выбранного, окна, плашки (#5562) | «Наряд», «Графит» (черновик ДС 26.11 удалён 23.12.2026; слово основателя 18.12 «графит оставим» — про текущий вид из DS, не про черновик), «Прототип v2», старый бриф «Copper Glass» (в git); страница «Дизайн-аудит 18.12 утра» (artifact XmPvk36ivP1iVaGzPud4Rx) — устарела: А/Б/В и капсулы заменены решениями 18–19.12 |
| **База / миграции** | `.claude/rules/db.md`; `docs/specs/19-db-security.md`; `docs/ai/CHECKS.md` §1–§2, §9 (№152 окно миграций); `supabase/tests/core_rls.sql`; правила 16, 18 | — |
| **Данные, офлайн, очередь** | `.claude/rules/outbox.md`; `docs/specs/23-outbox-server-errors.md`; `docs/04-domain-model.md`; `docs/15-story-map.md` §4–§5 | — |
| **Проверки / CI / e2e** | `.claude/rules/e2e.md`; `docs/ai/CHECKS.md` (§9, §10); `docs/specs/21-nightly-cloud.md`; `scripts/e2eScope.cjs` | — |
| **Натив (iOS/Android)** | `.claude/rules/native.md`; `docs/specs/30-ios-testflight.md`, `59-store-build-wave1.md`; правило 27 | — |
| **Руководитель** | `docs/ai/DIRECTOR.md`, `BOARD.md`, `MODELS.md`, `CHECKS.md`, `PLANNING.md`; `docs/10-build-plan.md` §0; `docs/15-story-map.md`; `docs/decisions/README.md`, #2521 | памятки прежних смен целиком (только последнюю в #2540) |
| **Архивариус** | `docs/README.md`, `docs/notes/README.md`, `docs/decisions/README.md`, журнал решений, `apps/mobile/test/docsLibrary.test.ts` | — |
