import { router, useLocalSearchParams } from "expo-router";
import { NO_MONEY } from "@/features/foreignDeal";
import { shortAddress } from "@/features/shortAddress";
import { telHref } from "@/features/contactLinks";
import { openContact } from "@/ui/listCard";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useKeptPlace } from "@/nav/useKeptPlace";
import { useHelp } from "@/features/help/useHelp";
import type { DB, Invoice } from "@/data/types";
import { asInvoiceFilter, canSeeInvoiceList, invoiceList, voidedInvoices, type InvoiceFilter, type OwedGroup } from "@/features/moneyLists";
import { invoiceBalance, moneyIn } from "@/features/invoiceStatus";
import { invoiceSigns } from "@/features/listSigns";
import { remindedToday, remindersOf } from "@/features/invoiceRemind";
import { sumCents } from "@octo/estimating-engine";
import { daysBetween, dayKeyIn, dueDayKey, getZone } from "@/features/zone";
import { initialsOf, remindAll, type MoneyTile } from "@/features/invoice/moneySummary";
import { useInvoiceRemind } from "@/features/invoice/useRemind";
import { useRemindQueue } from "@/features/invoice/RemindQueueSheet";
import { MoneyTotal, useMoneyChips, useMoneyCreate } from "@/features/moneyTabs";
import { InvoiceObject } from "@/features/invoice/InvoiceCard";
import { useListPanel } from "@/nav/listPanel";
import { ListPanel } from "@/ui/listPanel";
import type { GroupRowProps } from "@/ui/groupedList";
import type { StatusName } from "@octo/design-tokens";
import { Empty, Screen } from "@/ui/surfaces";
import { ListScreen } from "@/ui/templates";

/** the search of «Счета»: the client's name, the number, the title of the work, the address of the job's property */
function matchInvoice(db: DB, i: Invoice, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const client = db.customers.find((c) => c.id === i.customerId);
  const job = db.jobs.find((j) => j.id === i.jobId);
  const prop = db.properties.find((p) => p.id === job?.propertyId);
  return [client?.name, i.number, i.title, job?.title, prop?.address, prop?.city].some((x) => (x ?? "").toLowerCase().includes(needle));
}

const WEEK_DAYS = 7;
// crm-review 27.11 (via «Открытые карточки»): «Должны» here was the overdue only, on «Главная» — all unpaid: one word, two sums —
// the group is «Просрочено», as the part of the total line over it
const GROUP_TITLE = { overdue: "proto.money.tile.overdue", waiting: "proto.money.g.waiting", paid: "proto.money.g.paid" } as const;

/**
 * «Деньги → Счета» and «Кто должен» — the List template (DS §12.11 #2350, BUILD-SPEC §2.9, §2.13, design/gorix-ds/GORIX-DS.md §12.11 №17).
 * The screen's one job: who owes how much and for how many days — and remind them one after another (#5374).
 * «Деньги» · search · «＋» → «Сметы · Счета · Оплаты» → the tiles (on this list «Ждёт оплаты» / «Просрочено» switch it) → «Должны»
 * by days overdue with «Напомнить всем · N» on the group's line → «Ждут оплаты» → «Оплачено за неделю» («Все ›» — every paid one).
 * Rows 56: initials, the client, «Просрочен 9 дн · INV-0101 · напоминаний 0», the sum once. Swipe → «Напомнить», ← «Принять оплату»
 * (the same on a long press and to VoiceOver). Links: `?f=owed|paid|all` (Today «Ждёт оплаты», a client's «Должен» with
 * `&customer=`), `?g=waiting|overdue` (a tile), `?g=void` — «Аннулированные» (#5432; a search finds them too).
 */
export default function Invoices() {
  const { f: fParam, customer, g: gParam } = useLocalSearchParams<{ f?: string; customer?: string; g?: string }>();
  const { db, role } = useStore();
  const { t, tn, money, day, moneyWhole } = useI18n();
  const help = useHelp("moneyInvoices");
  const remind = useInvoiceRemind();
  const queue = useRemindQueue();
  const chips = useMoneyChips("invoices");
  const { create, onCreate } = useMoneyCreate();
  // the filter lives in the address (a link, «Все ›», «back» keep it); none — the debts
  const f: InvoiceFilter = asInvoiceFilter(fParam);
  const tile: MoneyTile | undefined = gParam === "waiting" || gParam === "overdue" ? gParam : undefined;
  const voidedOnly = gParam === "void";
  // one client's invoices (from the client's card) are another list: it keeps nothing of, and takes nothing from, «Счета»
  const { q, setQ, place } = useKeptPlace(customer ? `/invoice?customer=${customer}` : "/invoice");
  const client = customer ? db.customers.find((c) => c.id === customer) : undefined;
  const now = Date.now();
  const tz = getZone();
  // the search looks through every invoice; else the filter (and the tile) narrow it
  const searching = q.trim() !== "";
  const view = invoiceList({ invoices: db.invoices.filter((i) => matchInvoice(db, i, q)) }, searching ? "all" : f === "owed" ? "all" : f, { customerId: client?.id, now, tz });
  const weekAgo = now - WEEK_DAYS * 86_400_000;
  const owedOnly = f === "owed" && !searching;
  // #5432: the voided ones — their own group, in no sum: under the «Аннулированные» tile, and among what a search finds
  const voided = voidedOnly || searching ? voidedInvoices(db, client?.id).filter((i) => matchInvoice(db, i, q)) : [];
  const shown = (voidedOnly && !searching ? [] : view.groups)
    .filter(({ g }) => !tile || g === tile)
    .map(({ g, items }) => ({ g: g as OwedGroup, items: owedOnly && g === "paid" ? items.filter((i) => i.paidAt && Date.parse(i.paidAt) >= weekAgo) : items, all: owedOnly && g === "paid" }));
  const late = remindAll(db, shown.find((x) => x.g === "overdue")?.items ?? [], remind.reachable, now, tz);
  // the list is the office's (canSeeInvoiceList: not the tech) — reminders are theirs (S20)
  const canRemind = true;
  const live = shown.map(({ g, items, all }) => ({
    key: g as string,
    title: `${t(g === "paid" && owedOnly ? "proto.money.g.paidWeek" : GROUP_TITLE[g])} · ${moneyWhole(sumCents(items.map((i) => (g === "paid" ? i.paidCents : invoiceBalance(i).owesCents))))}`,
    rows: items,
    // «Напомнить всем · N» — on the debtors' line (the List template has no main button; BUILD-SPEC §2.13)
    all:
      g === "overdue" && canRemind && late.length
        ? { label: t("proto.money.remindAll", { n: late.length }), onPress: () => queue.start(late.map((i) => i.id)) }
        : all
          ? { label: t("proto.money.all"), onPress: () => router.setParams({ f: "paid", g: "" }) }
          : g === "paid" && f === "paid" && !searching
            ? { label: t("proto.money.fewer"), onPress: () => router.setParams({ f: "owed" }) }
            : undefined,
  }));
  const groups = voided.length ? [...live, { key: "void", title: `${t("inv.void.list")} · ${voided.length}`, rows: voided, all: undefined }] : live;
  // 1280: the open invoice beside the list, `/invoice?open=<id>` (spec 06 «Панель 1280»); the rows in the groups' order; 390/820 — its own screen
  const panel = useListPanel(canSeeInvoiceList(role) ? live.flatMap((g) => g.rows.map((i) => i.id)) : [], (id) => `/invoice/${id}`, (id) => canSeeInvoiceList(role) && db.invoices.some((i) => i.id === id));
  const openInv = panel.openId ? db.invoices.find((i) => i.id === panel.openId) : undefined;
  const row = (i: Invoice): GroupRowProps & { key: string } => {
    const c = db.customers.find((x) => x.id === i.customerId);
    // #5432: a voided one — its status word and the reason; the sum is what it was, nothing to pay, remind or call about
    if (i.status === "void")
      return {
        key: i.id,
        testID: `invoice-row-${i.id}`,
        title: c?.name ?? "—",
        refNo: i.number || undefined,
        extraStatus: { status: "neutral", label: t("inv.void.status") },
        extra: i.voidReason || undefined,
        valueTop: true,
        lead: { initials: initialsOf(c?.name) },
        value: i.amountHidden ? NO_MONEY : moneyWhole(i.totalCents),
        onPress: () => router.push(`/invoice/${i.id}`),
      };
    const owes = invoiceBalance(i).owesCents;
    const sign = invoiceSigns(i, now, tz)[0];
    const left = i.dueDate ? daysBetween(dayKeyIn(now, tz), dueDayKey(i.dueDate, tz)) : 0;
    const late = owes > 0 && sign?.tone === "bad";
    // #2992 (lists B): on the right the sum, under it the sign of the map §5 — the one rule `invoiceSigns` (listSigns.ts): «Просрочен
    // N дн» (bad), «срок сегодня / завтра» (warn); a debt further off says «Срок N дн» in its line, a paid one — the day it was paid;
    // no «Срок / Сумма» words in every row (DS §5.5)
    // a paid one says «Оплачен <день>» — one word, kept by #1427 (e2e 78), though the group says «Оплачено» too
    const when = owes <= 0 ? (i.paidAt ? `${t("w2m.col.paid")} ${day(i.paidAt)}` : undefined) : sign ? undefined : left > 0 ? `${t("w2m.col.due")} ${t("w2m.due.in", { d: left })}` : undefined;
    // the number and when; the invoice's kind word («Остаток по договору») repeated in every row and cut it mid-word (layout review 27.11)
    // #3018: line 3 — the sign, «из $2,000.00» when part is paid, when; the number is in the name's line, the address under it
    const job = db.jobs.find((j) => j.id === i.jobId);
    const prop = db.properties.find((x) => x.id === job?.propertyId) ?? db.properties.find((x) => x.customerId === i.customerId);
    const partOf = owes > 0 && i.paidCents > 0 && !i.amountHidden ? t("lst.ofTotal", { amount: moneyWhole(i.totalCents) }) : undefined;
    // #4639: one mark in a row — no icon by the sum, the state is said once, in line 3 (it was red twice, and VoiceOver said it twice); #4589 (DS §3.1 п.10): as its icon and the coloured word —
    // «⊗ Просрочен 12 дн», «△ Срок сегодня», «ⓘ Срок 3 дн», «✓ Оплачен пт, 20 нояб.» (it was grey words, the audit v5 «статус без значка»)
    const state: { status: StatusName; label: string } | undefined = owes > 0 && sign ? { status: sign.tone, label: t(sign.key, sign.params) } : when ? { status: owes > 0 ? "info" : "ok", label: when } : undefined;
    // #5374: today's reminder is said as such — «Напомнить всем» leaves it out until tomorrow
    const reminded = late ? (remindedToday(db, i.id, now, tz) ? t("home5124.remindedToday") : remindersOf(db, i.id).length ? tn("lst.reminded", remindersOf(db, i.id).length) : undefined) : undefined;
    const sub = [partOf, reminded].filter(Boolean).join(" · ");
    return {
      key: i.id,
      testID: `invoice-row-${i.id}`,
      title: c?.name ?? "—",
      refNo: i.number || undefined,
      subtitle: prop ? shortAddress(prop.address, prop.city) : undefined,
      addressLine: true,
      extraStatus: state,
      extra: sub || undefined,
      valueTop: true,
      // #3038 (review: «смете без ответа и просроченному счёту звонок нужнее всего»): the call on the right, as the client's
      actions: telHref(c?.phone) ? [{ icon: "phone" as const, a11y: `${t("client.call")} ${c?.name ?? ""}`, onPress: () => openContact({ kind: "call", icon: "phone", url: telHref(c?.phone)!, value: c?.phone ?? "" }), testID: `invoice-call-${i.id}` }] : undefined,
      lead: { initials: initialsOf(c?.name) },
      // the rest to pay, big on the right (Jobber, HCP: the office calls by the balance)
      // (#5146: an office person's phone before its first read — a paid one's sum did not come)
      value: owes === 0 && i.amountHidden ? NO_MONEY : moneyWhole(owes > 0 ? owes : moneyIn(i)),
      onPress: () => panel.open(i.id),
      selected: i.id === panel.openId,
      swipe:
        owes > 0
          ? {
              left: canRemind && remind.reachable(i.customerId) ? [{ key: "remind", label: t("mny.remind"), icon: "bell", onPress: () => remind.one(i), testID: `invoice-swipe-remind-${i.id}` }] : [],
              right: [{ key: "pay", label: t("inv.takePayment"), icon: "dollar", onPress: () => router.push(`/invoice/${i.id}?pay=1`), testID: `invoice-swipe-pay-${i.id}` }],
            }
          : undefined,
    };
  };
  if (!canSeeInvoiceList(role))
    return (
      <Screen title={t("nav.money")}>
        <Empty icon="invoice" title={t("mny.noAccess")} />
      </Screen>
    );
  return (
    <>
      <ListScreen
        help={help}
        testID="invoice-list"
        // #3018 (founder #3017): each invoice its own card
        separate
        title={client ? client.name : t("nav.money")}
        back={client ? () => (router.canGoBack() ? router.back() : router.setParams({ customer: "" })) : undefined}
        place={place}
        search={{ placeholder: t("card.filter.searchInvoices"), value: q, onChange: setQ }}
        chips={client ? undefined : chips}
        chipsAs="segment"
        filters={client ? undefined : <MoneyTotal tab="invoices" selected={voidedOnly ? "void" : tile} onSelect={(k) => router.setParams({ g: k ?? "", f: "owed" })} />}
        create={create}
        onCreate={onCreate}
        groups={groups}
        // the invoice's own content in the panel: «⋯» in the panel's header row, the main step at the top of the card
        aside={
          openInv ? (
            <InvoiceObject
              key={openInv.id}
              inv={openInv}
              back={panel.close}
              frame={({ more, main, body }) => (
                <ListPanel title={`${t("inv.title")} ${openInv.number ?? ""}`.trim()} subtitle={db.customers.find((c) => c.id === openInv.customerId)?.name} outside={panel.outside} more={more} onOpen={panel.full} onClose={panel.close}>
                  {main}
                  {body}
                </ListPanel>
              )}
            />
          ) : undefined
        }
        row={row}
        empty={<Empty icon="invoice" title={t(f === "owed" && !searching ? "proto.money.empty.owed" : f === "paid" ? "mny.empty.paid" : "mny.empty.all")} />}
      />
      {queue.sheet}
    </>
  );
}
