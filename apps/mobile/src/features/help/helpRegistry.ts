/**
 * #890 («?» везде, DS Б7, решение основателя 11.11.2026 §8.8 п.4): ОДИН реестр «?» экранов. Экран получает свой «?» так:
 * `<Screen help={useHelp("jobs")} …>`; текст — i18n-ключ (RU/EN/ES), необязательная ссылка «Изменить в настройках» — маршрут. Сторож
 * `test/helpRegistry.test.ts`: каждый файл-маршрут `src/app` есть в SCREEN_HELP (со «?», «не нужна, потому что…» или в `HELP_LEGACY`) либо
 * в HELP_TODO — списке экранов без «?», который ТОЛЬКО СОКРАЩАЕТСЯ (как LISTCARD_LEFT): появился «?» — строка уходит из списка; новый экран
 * без «?» и без записи — красный. Каждый ключ реестра переведён на три языка, каждая ссылка ведёт на существующий маршрут.
 * Секции (заголовки групп) — отдельным шагом (#890 PR-3).
 */
import type { Href } from "expo-router";
import type { Role } from "@/data/types";
import { canSeeInvoiceList } from "@/features/moneyLists";
import type { DictKey } from "@/i18n/ru";
import { canOpen } from "@/nav/roles";

export interface HelpEntry {
  /** ключ i18n с текстом «?» (что это · для чего · что делать, DS Б7) */
  body: DictKey;
  /** текст для мастера (#5280), если в общем есть то, чего он не видит: прибыль, расходы, суммы */
  tech?: DictKey;
  /** необязательно: «Изменить в настройках» / «Открыть …» — куда ведёт кнопка в «?» */
  to?: { href: Href; label: DictKey };
  /** второй путь, рядом с первым в одном ряду (#5432: у «Корзины» — «Лиды» и «Сметы»); только вместе с `to` */
  also?: { href: Href; label: DictKey };
}

/** реестр «?»: id → текст и ссылка. Тексты — те же ключи, что были у экранов (смены текстов этим шагом нет) */
export const HELP = {
  jobs: { body: "jobs.help", tech: "c5280.tech.jobs", to: { href: "/plan", label: "helpscr.to.plan" } },
  team: { body: "team.help", to: { href: "/plan", label: "helpscr.to.plan" } },
  money: { body: "help.money", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  catalog: { body: "cat.help", tech: "c5280.tech.catalog", to: { href: "/company/documents", label: "helpscr.to.markup" } },
  purchaseOrders: { body: "po.help", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  suppliers: { body: "sup.help", to: { href: "/catalog", label: "helpscr.to.catalog" } },
  reports: { body: "rpt.help", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  company: { body: "co.help", to: { href: "/company/profile", label: "helpscr.to.companyProfile" } },
  companyPayments: { body: "opay.help", to: { href: "/payments", label: "helpscr.to.payments" } },
  estimateSignature: { body: "est.sig.help" },
  companyDocuments: { body: "c5280.companyDocuments", to: { href: "/catalog", label: "cmk.help.toCatalog" } },
  profileSettings: { body: "c5230.profile.help", to: { href: "/help", label: "support.title" } },
  triage: { body: "help.triage", to: { href: "/plan", label: "helpscr.to.plan" } },
  calls: { body: "help.calls", to: { href: "/messages?view=threads&from=more", label: "helpscr.to.messages" } },
  messages: { body: "help.messages", to: { href: "/messages?view=calls&from=more", label: "helpscr.to.calls" } },
  // blocks of a screen (#4987: «Сметы и оплата», «?» у заголовка блока — `HelpTitle` / `MarkupTitle lead`)
  coNewEstimates: { body: "co.help.newEstimates" },
  coPayment: { body: "co.help.payment", to: { href: "/invoice", label: "co.help.toInvoices" } },
  coPayWays: { body: "co.help.payWays" },
  // экраны-вкладки (#890 PR-3, волна 1)
  home: { body: "helpscr.home", to: { href: "/plan", label: "helpscr.to.plan" } },
  visits: { body: "helpscr.visits", to: { href: "/plan", label: "helpscr.to.plan" } },
  clients: { body: "helpscr.clients", tech: "c5280.tech.clients", to: { href: "/leads", label: "helpscr.to.leads" } },
  leads: { body: "helpscr.leads", to: { href: "/company/intake", label: "helpscr.to.intake" } },
  // objects (#890 wave B): one «?» for the whole card, on its main view
  lead: { body: "helpscr.lead", to: { href: "/company/leads", label: "helpscr.to.leadsWho" } },
  client: { body: "helpscr.client", tech: "c5280.tech.client", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  invoice: { body: "helpscr.invoice", tech: "c5280.tech.invoice", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  property: { body: "helpscr.property", tech: "c5280.tech.property", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  // groups inside a screen (#890 wave 1b: «?» right after the title of a group — `ListGroup help`)
  leadsSelect: { body: "c5432.sel.help", to: { href: "/settings/trash", label: "c5432.sel.toTrash" } },
  leadsAction: { body: "helpscr.leadsAction" },
  leadsWork: { body: "helpscr.leadsWork" },
  homeAttention: { body: "helpscr.homeAttention", to: { href: "/triage", label: "helpscr.to.triage" } },
  homeCrews: { body: "helpscr.homeCrews", to: { href: "/plan", label: "helpscr.to.plan" } },
  visitsRest: { body: "helpscr.visitsRest", to: { href: "/plan", label: "helpscr.to.plan" } },
  // wave C: estimate, job, visit and the lists of «Деньги»
  estimate: { body: "helpscr.estimate", tech: "c5280.tech.estimate", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  estimateEditor: { body: "lk5571.help", tech: "lk5571.helpTech", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  job: { body: "helpscr.job", tech: "c5280.tech.job", to: { href: "/plan", label: "helpscr.to.plan" } },
  visit: { body: "helpscr.visit", to: { href: "/plan", label: "helpscr.to.plan" } },
  moneyEstimates: { body: "helpscr.moneyEstimates", tech: "c5280.tech.moneyEstimates", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  moneyInvoices: { body: "helpscr.moneyInvoices", to: { href: "/payments", label: "helpscr.to.payments" } },
  moneyPayments: { body: "helpscr.moneyPayments", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  expense: { body: "helpscr.expense", tech: "c5280.tech.expense", to: { href: "/money", label: "helpscr.to.expenses" } },
  plan: { body: "helpscr.plan", to: { href: "/company/schedule", label: "helpscr.to.schedule" } },
  // #5280 PR 1: forms and windows of the order path
  leadNew: { body: "c5280.leadNew", to: { href: "/company/intake", label: "helpscr.to.intake" } },
  clientEdit: { body: "c5280.clientEdit", tech: "c5280.tech.clientEdit", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  jobNew: { body: "c5280.jobNew", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  // #5318: a job's materials and its supplier order
  jobMaterials: { body: "stock90.help", to: { href: "/purchase-orders", label: "stock90.toOrders" } },
  purchaseOrder: { body: "stock90.helpOrder", tech: "stock90.helpOrderTech", to: { href: "/suppliers", label: "stock90.toSuppliers" } },
  jobSchedule: { body: "c5280.jobSchedule", to: { href: "/company/schedule", label: "helpscr.to.schedule" } },
  estimateTemplates: { body: "c5280.estimateTemplates", tech: "c5280.tech.estimateTemplates", to: { href: "/catalog", label: "helpscr.to.catalog" } },
  changeOrder: { body: "c5280.changeOrder", tech: "c5280.tech.changeOrder", to: { href: "/jobs", label: "helpscr.to.jobs" } },
  expenseNew: { body: "c5280.expenseNew", tech: "c5280.tech.expenseNew", to: { href: "/money", label: "helpscr.to.expenses" } },
  receipt: { body: "c5280.receipt", tech: "c5280.tech.receipt", to: { href: "/payments", label: "helpscr.to.payments" } },
  messageThread: { body: "c5280.messageThread", to: { href: "/messages", label: "helpscr.to.messages" } },
  // #5280 PR 2: every-day screens
  more: { body: "c5280.more", to: { href: "/settings/profile", label: "helpscr.to.profile" } },
  tasks: { body: "c5280.tasks", to: { href: "/plan", label: "helpscr.to.plan" } },
  search: { body: "c5280.search", tech: "c5280.tech.search", to: { href: "/clients", label: "helpscr.to.clients" } },
  notifications: { body: "c5280.notifications", tech: "c5280.tech.notifications", to: { href: "/plan", label: "helpscr.to.plan" } },
  figures: { body: "c5280.figures", to: { href: "/today", label: "helpscr.to.today" } },
  // the terms open without signing in, as the screen itself does
  support: { body: "c5280.support", to: { href: "/legal/terms", label: "helpscr.to.terms" } },
  // #5280 PR 3: the settings screens
  deleteAccount: { body: "c5280.deleteAccount", to: { href: "/help", label: "support.title" } },
  checklists: { body: "c5280.checklists", to: { href: "/plan", label: "helpscr.to.plan" } },
  checklist: { body: "c5280.checklist", to: { href: "/plan", label: "helpscr.to.plan" } },
  intake: { body: "c5280.intake", to: { href: "/company/leads", label: "helpscr.to.leadsWho" } },
  thumbtack: { body: "tt.help", to: { href: "/leads", label: "helpscr.to.leads" }, also: { href: "/company/leads", label: "helpscr.to.leadsWho" } },
  leadsWho: { body: "c5280.leadsWho", to: { href: "/leads", label: "helpscr.to.leads" } },
  schedule: { body: "c5280.schedule", to: { href: "/plan", label: "helpscr.to.plan" } },
  modules: { body: "c5280.modules", to: { href: "/help", label: "support.title" } },
  module: { body: "c5280.module", to: { href: "/help", label: "support.title" } },
  // #5280 PR 4: cards and lists
  catalogItem: { body: "c5280.catalogItem", to: { href: "/company/documents", label: "helpscr.to.markup" } },
  clientFiles: { body: "c5280.clientFiles", to: { href: "/clients", label: "helpscr.to.clients" } },
  clientImport: { body: "c5280.clientImport", to: { href: "/client/imports", label: "c5280.to.imports" } },
  clientImports: { body: "c5280.clientImports", to: { href: "/client/import", label: "c5280.to.import" } },
  supplier: { body: "c5280.supplier", to: { href: "/catalog", label: "helpscr.to.catalog" } },
  report: { body: "c5280.report", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  creditNote: { body: "c5280.creditNote", to: { href: "/invoice", label: "helpscr.to.invoices" } },
  // #5432: «Корзина»
  trash: { body: "c5432.help", tech: "c5432.helpTech", to: { href: "/leads", label: "sales.leads" }, also: { href: "/estimates", label: "c5432.f.estimate" } },
} as const satisfies Record<string, HelpEntry>;

export type HelpId = keyof typeof HELP;

/** то, что принимает `Screen help` */
export type ScreenHelp = string | { body: string; to: { href: Href; label?: string }; also?: { href: Href; label?: string } };

/** запись реестра на языке `t` (чистая: её гоняет сторож; `reg` — подмена реестра в тестах) */
export function resolveHelp(id: HelpId, t: (key: DictKey) => string, reg: Record<string, HelpEntry> = HELP, canOpen: (href: string) => boolean = () => true, tech = false): ScreenHelp {
  const e: HelpEntry = reg[id];
  const body = t((tech && e.tech) || e.body);
  // the link goes only to a screen this role may open (a technician is never sent to «нет доступа»)
  const [to, also] = [e.to, e.also].filter((x) => !!x && canOpen(String(x.href))).map((x) => ({ href: x!.href, label: t(x!.label) }));
  return to ? { body, to, ...(also ? { also } : {}) } : body;
}

/** куда роль может перейти из «?»: маршрут открыт И на экране не «Нет доступа» (список счетов мастеру закрыт самим экраном) */
export const canReach = (role: Role, href: string) => canOpen(role, href) && !(href === "/invoice" && !canSeeInvoiceList(role));

/** Маршрут (файл в src/app) → его «?». `ids` — записи реестра, `at` — файлы, где стоит `useHelp(...)` (по умолчанию сам файл маршрута). */
export type ScreenHelpRule =
  | { ids: readonly HelpId[]; at?: readonly string[] }
  /** «?» есть, но написан вручную (`help={…}` не из реестра): список HELP_LEGACY только сокращается — переводить на реестр */
  | { legacy: string; at?: readonly string[] }
  /** «?» не нужна — ПРИЧИНА обязательна (только служебные экраны: перенаправления, возврат из входа) */
  | { notNeeded: string };

export const SCREEN_HELP: Record<string, ScreenHelpRule> = {
  "jobs.tsx": { ids: ["jobs"] },
  "(tabs)/more.tsx": { ids: ["more"] },
  "tasks.tsx": { ids: ["tasks"] },
  "search.tsx": { ids: ["search"] },
  "notifications.tsx": { ids: ["notifications"] },
  "figures/[metric].tsx": { ids: ["figures"] },
  "help.tsx": { ids: ["support"] },
  "settings/delete-account.tsx": { ids: ["deleteAccount"] },
  "settings/trash.tsx": { ids: ["trash"] },
  "company/checklists.tsx": { ids: ["checklists"] },
  "company/checklist/[id].tsx": { ids: ["checklist"] },
  "company/intake.tsx": { ids: ["intake"] },
  "company/leads.tsx": { ids: ["leadsWho"] },
  "company/intake/[provider].tsx": { ids: ["thumbtack"], at: ["src/features/ThumbtackScreen.tsx"] },
  "company/schedule.tsx": { ids: ["schedule"] },
  "company/modules.tsx": { ids: ["modules"] },
  "company/modules/[key].tsx": { ids: ["module"] },
  "catalog/[id].tsx": { ids: ["catalogItem"] },
  "client/files/[id].tsx": { ids: ["clientFiles"] },
  "client/import.tsx": { ids: ["clientImport"] },
  "client/imports.tsx": { ids: ["clientImports"] },
  "suppliers/[id].tsx": { ids: ["supplier"] },
  "reports/[id].tsx": { ids: ["report"] },
  "credit-note/[id].tsx": { ids: ["creditNote"] },
  "lead/new.tsx": { ids: ["leadNew"] },
  "client/edit.tsx": { ids: ["clientEdit"] },
  "job/new.tsx": { ids: ["jobNew"] },
  "job/schedule.tsx": { ids: ["jobSchedule"] },
  "job/plan.tsx": { ids: ["jobMaterials"] },
  "purchase-order/[id].tsx": { ids: ["purchaseOrder"] },
  "estimate/templates.tsx": { ids: ["estimateTemplates"] },
  "change-order/[id].tsx": { ids: ["changeOrder"] },
  "expense/new.tsx": { ids: ["expenseNew"] },
  "receipt/[id].tsx": { ids: ["receipt"] },
  "messages/[key].tsx": { ids: ["messageThread"] },
  "team.tsx": { ids: ["team"] },
  "money.tsx": { ids: ["money"] },
  "catalog/index.tsx": { ids: ["catalog"] },
  "purchase-orders/index.tsx": { ids: ["purchaseOrders", "suppliers"] },
  "suppliers/index.tsx": { notNeeded: "только открывает «Поставщиков» в «Закупках», своего экрана нет" },
  "reports/index.tsx": { ids: ["reports"] },
  "company/index.tsx": { ids: ["company"] },
  "company/payments.tsx": { ids: ["companyPayments"] },
  "estimate/signature.tsx": { ids: ["estimateSignature"] },
  "settings/index.tsx": { notNeeded: "старый адрес: переводит на «Профиль и настройки»" },
  "settings/profile.tsx": { ids: ["profileSettings"] },
  "(tabs)/triage.tsx": { ids: ["triage"] },
  "(tabs)/plan.tsx": { ids: ["plan"] },
  "estimate/[id].tsx": { ids: ["estimate", "estimateEditor"], at: ["src/features/EstimateCard.tsx", "src/features/estimate/EstimateBuilder.tsx"] },
  "job/[id].tsx": { ids: ["job"] },
  "expense/[id].tsx": { ids: ["expense"] },
  "visit/[id].tsx": { ids: ["visit"] },
  "estimates.tsx": { ids: ["moneyEstimates"] },
  "invoice/index.tsx": { ids: ["moneyInvoices"] },
  "payments/index.tsx": { ids: ["moneyPayments"] },
  "lead/[id].tsx": { ids: ["lead"], at: ["src/features/lead/LeadCard.tsx"] },
  "client/[id].tsx": { ids: ["client"], at: ["src/features/client/ClientCard.tsx"] },
  "invoice/[id].tsx": { ids: ["invoice"], at: ["src/features/invoice/InvoiceCard.tsx", "src/app/invoice/[id].tsx"] },
  "property/[id].tsx": { ids: ["property"] },
  "(tabs)/leads.tsx": { ids: ["leads", "leadsSelect", "leadsAction", "leadsWork"] },
  "(tabs)/clients.tsx": { ids: ["clients"] },
  "(tabs)/visits.tsx": { ids: ["visits", "visitsRest"] },
  "(tabs)/today.tsx": { ids: ["home", "homeAttention", "homeCrews"] },
  "(tabs)/messages.tsx": { ids: ["messages", "calls"], at: ["src/features/comms/MessagesScreen.tsx", "src/features/comms/CommsScreen.tsx"] },
  "module/[key]/[screen].tsx": { notNeeded: "дверь в экраны модулей: «?» каждого экрана ставит сам модуль (ядро о модулях не знает, правило «ничего нишевого в ядре»)" },
  // «?» только у шага «Сметы и оплата» (#4358): остальные шаги объясняют себя строкой над полями
  "company/[section].tsx": { ids: ["companyDocuments"] },
  "(tabs)/inbox.tsx": { notNeeded: "только перенаправляет на «Лиды», «Сметы» или «Счета», своего экрана нет" },
  "(tabs)/index.tsx": { notNeeded: "только перенаправляет на домашнюю вкладку роли" },
  "calls.tsx": { notNeeded: "только открывает «Звонки» в «Сообщениях», своего экрана нет" },
  "finance.tsx": { notNeeded: "только перенаправляет на «Счета»" },
  "auth/callback.tsx": { notNeeded: "служебный возврат из входа: ожидание и перенаправление, объяснять нечего" },
};

/** Файлы вне src/app со «?» вручную (`help={…}` не из реестра). Только сокращается: перевёл на `useHelp` — строку убрать. */
export const HELP_LEGACY: readonly string[] = [];

/**
 * Экраны БЕЗ «?» сейчас (20.12.2026: 59 из 78). Список только сокращается (как LISTCARD_LEFT): появился «?» — переведи экран в SCREEN_HELP и
 * убери строку; новые строки сюда не добавлять (новый экран — сразу со «?» или с «не нужна» и причиной). Первая волна (решение смены 64):
 * главный путь — вкладки, лид, смета, счёт, оплата, работа, выезд — и настройки компании.
 */
export const HELP_TODO: readonly string[] = [
  "auth/company.tsx",
  "auth/invite.tsx",
  "auth/sign-in.tsx",
  "auth/terms.tsx",
  "auth/trade.tsx",
  "estimate/new.tsx",
  "f/[token].tsx",
  "legal/[doc].tsx",
  "p/[token].tsx",
  "settings/design-system/[section].tsx",
  "settings/design-system/index.tsx",
];
