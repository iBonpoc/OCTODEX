/**
 * «Требует действия» of the office's Home (#5124): every reason of `buildAttention` — the same list, order and number as «Все»
 * (/triage) — as the cards of `QueueCard`; on the desktop the first card and the next four as rows. The verbs are the reason's
 * real step: «Напомнить» opens the sending itself (the estimate's sheet, the invoice's SMS / mail), never a «sent» without it.
 */
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { visitContext } from "@/data/selectors";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { rhythm } from "@octo/design-tokens";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { QueueCard, type QueueItem } from "@/ui/queueCard";
import type { TemplateHelp } from "@/ui/templates/types";
import { canServe } from "./clients";
import { canSeeClientLinkOf } from "./estimateSign";
import { attentionHref, type AttentionItem } from "./attention";
import { useAttentionVerbs, useEnRoute } from "./AttentionCards";
import { subjectOf, withoutName } from "./attentionPeople";
import { useInvoiceRemind } from "./invoice/useRemind";
import { remindersOf } from "./invoiceRemind";
import { isAssigned } from "./schedule";
import { waitParams } from "./shortTime";
import { dayKeyIn } from "./zone";
import { todayKey } from "./calendar";
import type { DictKey } from "@/i18n";

/** how many rows stand under the first card on the desktop */
const REST_MAX = 4;

/** the kinds whose verb goes to the person, so it carries the first name */
const NAMED: ReadonlySet<AttentionItem["kind"]> = new Set(["lead", "estimate", "overdue", "deposit", "late"]);

const KIND_WORD: Partial<Record<AttentionItem["kind"], DictKey>> = {
  rejected: "home5124.kind.money",
  overdue: "home5124.kind.invoice",
  deposit: "home5124.kind.deposit",
  creditNote: "home5124.kind.money",
  lead: "home5124.kind.lead",
  leadIdle: "home5124.kind.lead",
  leadNoStep: "home5124.kind.lead",
  leadBack: "home5124.kind.lead",
  leadOrphan: "home5124.kind.lead",
  estimate: "home5124.kind.estimate",
  estimateSign: "home5124.kind.estimate",
  estimateExpired: "home5124.kind.estimate",
  estimateDeclined: "home5124.kind.estimate",
  inspectionNoEstimate: "home5124.kind.estimate",
  late: "home5124.kind.visit",
  unassigned: "home5124.kind.visit",
  visitNoShow: "home5124.kind.visit",
  visitMissed: "home5124.kind.visit",
  photoFailed: "home5124.kind.visit",
  schedule: "home5124.kind.job",
  jobDone: "home5124.kind.job",
  jobNotInvoiced: "home5124.kind.job",
};

export function useHomeQueue(items: AttentionItem[]) {
  const { db, role } = useStore();
  const { t, moneyWhole } = useI18n();
  const { verb, sheets } = useAttentionVerbs();
  const remind = useInvoiceRemind();
  // my own late visit: «В пути», never «call the client» over my own step (#4894)
  const mineLate = items.find((x) => x.kind === "late" && db.visits.some((v) => v.id === x.refId && v.step === "scheduled" && isAssigned(v, db.me)));
  const enRoute = useEnRoute(db.visits.find((v) => v.id === mineLate?.refId));

  const view = (it: AttentionItem) => {
    const s = subjectOf(db, it);
    const person = (s.customerId ? db.customers.find((c) => c.id === s.customerId)?.name : undefined) ?? (s.leadId ? db.leads.find((l) => l.id === s.leadId)?.name : undefined);
    const reason = t(it.label, waitParams(it.params, t));
    const name = person ?? (it.name || reason);
    const chip = it.kind === "unassigned" && it.label === "att.unassigned" ? t("proto.home.noTech") : t(it.chip, waitParams(it.params, t));
    const visit = it.kind === "late" ? db.visits.find((v) => v.id === it.refId) : undefined;
    // «late»: the item's `name` is the tech — the card is the client's, the tech stands in the reason
    // a refused change has no person: its reason is the title, the line under it says what to do
    // the chip already says why a lead waits (but not «nobody owns it») and how long an estimate is silent
    const said = it.kind === "late" ? t("home5124.lateTech", { name: it.name })
      : name === reason ? (it.hint ? t(it.hint) : "")
      : (it.kind === "lead" && it.label !== "fr7.leadReplyOrphan") || it.kind === "estimate" ? ""
      : withoutName(reason, name);
    const why = said && !said.toLowerCase().includes(chip.toLowerCase()) ? said.charAt(0).toUpperCase() + said.slice(1) : undefined;
    const address = visit ? visitContext(db, visit).property?.address : s.leadId && it.kind === "lead" ? db.leads.find((l) => l.id === s.leadId)?.address : undefined;
    // a credit note's words already carry its exact sum
    const amount = role !== "tech" && it.kind !== "creditNote" && it.amountCents ? moneyWhole(it.amountCents) : undefined;
    const open = () => router.push(attentionHref(it) as Href);
    const first = name.split(/\s+/)[0] ?? "";
    // «Ответить Angela», «Позвонить Linda» — only for the verbs that go to the person
    const named = (label: string) => (person && NAMED.has(it.kind) ? t("proto.home.verbFor", { verb: label, name: first }) : label);
    let step: { label: string; long: string; onPress: () => void } | undefined;
    let note: string | undefined;
    if (it === mineLate) step = { label: t("proto.visit.enRoute"), long: t("proto.visit.enRoute"), onPress: enRoute.go };
    else if (it.kind === "rejected") step = { label: t("home5124.sort"), long: t("home5124.sort"), onPress: () => router.push("/triage") };
    // another own late visit (or one already on the way): open it — never «call the client» as the step of my own day
    else if (visit && isAssigned(visit, db.me)) step = undefined;
    else if (it.kind === "estimate") {
      // the send sheet opens only for who may send (EstimateCard `maySend`) — otherwise «Открыть»
      const e = db.estimates.find((x) => x.id === it.refId);
      if (e && canServe(db, e.customerId) && canSeeClientLinkOf(db, role, e)) step = { label: t("triage.remind"), long: named(t("triage.remind")), onPress: () => router.push(`/estimate/${it.refId}?send=1` as Href) };
    } else if (it.kind === "jobNotInvoiced") step = { label: t("att.notInvoicedOpen"), long: t("att.notInvoicedOpen"), onPress: open };
    else if (it.kind === "overdue") {
      const inv = db.invoices.find((x) => x.id === it.refId);
      // a reminder of today: said, and the step becomes «Открыть» (no second SMS by habit)
      const today = !!inv && remindersOf(db, inv.id).some((a) => dayKeyIn(a.at) === todayKey());
      if (today) note = t("home5124.remindedToday");
      else if (inv && remind.reachable(inv.customerId)) step = { label: t("triage.remind"), long: named(t("triage.remind")), onPress: () => remind.one(inv) };
    } else {
      const v = verb(it);
      if (v) step = { label: v.label, long: named(v.label), onPress: v.onPress };
    }
    step ??= { label: t("lead.open"), long: t("lead.open"), onPress: open };
    const kind = t(it.kind === "rejected" ? "home5124.kind.rejected" : (KIND_WORD[it.kind] ?? "home5124.kind.other"));
    return { name, person, kind, chip, why, extra: [amount, address, note].filter(Boolean).join(" · "), amount, step, open };
  };

  const list = items.map((it) => ({ it, ...view(it) }));
  const queue: QueueItem[] = list.map((x) => ({
    id: x.it.id,
    name: x.person ? (x.name.split(/\s+/)[0] ?? "") : x.kind.toLowerCase(),
    card: {
      // DS §12.12 «Рамка срочности»: only a waiting lead and a late visit
      urgent: x.it.kind === "late" ? "warn" : x.it.kind === "lead" ? (x.it.status === "bad" ? "bad" : "warn") : undefined,
      kicker: x.kind,
      status: { status: x.it.status, label: x.chip },
      title: x.name,
      sub: [x.why, x.extra].filter(Boolean).join("\n") || undefined,
      onPress: x.open,
      main: { label: x.step.long, onPress: x.step.onPress, testID: "home-main-verb" },
    },
  }));

  return {
    queue,
    /** the desktop's «ещё 4 дела» */
    rest: (
      <ListGroup testID="today-queue-rest" separate>
        {list.slice(1, 1 + REST_MAX).map((x) => (
          <GroupRow
            key={x.it.id}
            testID={`queue-row-${x.it.id}`}
            title={x.name}
            subtitle={[x.kind, x.why].filter(Boolean).join(" · ")}
            value={x.amount}
            status={{ status: x.it.status, label: x.chip }}
            statusBelow
            verb={{ label: x.step.label, onPress: x.step.onPress, a11y: `${x.step.label} ${x.name}`, testID: `queue-row-verb-${x.it.id}` }}
            wrap
            onPress={x.open}
          />
        ))}
      </ListGroup>
    ),
    sheets: (
      <>
        {sheets}
        {enRoute.sheet}
      </>
    ),
  };
}

export function HomeQueue({ items, help, paged }: { items: AttentionItem[]; help?: TemplateHelp; paged: boolean }) {
  const { t } = useI18n();
  const { queue, rest, sheets } = useHomeQueue(items);
  return (
    <View style={{ gap: rhythm.cardGap }}>
      {queue.length ? (
        <View testID="today-attention">
          <QueueCard
            testID="today-queue"
            title={t("todayR.action")}
            all={{ label: t("home5124.all", { n: queue.length }), onPress: () => router.push("/triage"), testID: "home-attention-all" }}
            help={help}
            items={queue}
            paged={paged}
            labels={{
              of: (i, n) => t("triage.of", { i, n }),
              next: (name) => t("home5124.next", { name }),
              prevA11y: t("home5124.prevA11y"),
              nextA11y: t("home5124.nextA11y"),
            }}
          />
        </View>
      ) : null}
      {!paged && queue.length > 1 ? rest : null}
      {sheets}
    </View>
  );
}
