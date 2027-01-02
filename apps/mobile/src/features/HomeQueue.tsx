/**
 * «Требует действия» of the office's Home (#5124): every reason of `buildAttention` — the same list, order and number as «Все»
 * (/triage) — as the cards of `QueueCard`. The verbs are the reason's real step: «Напомнить» opens the sending itself (the
 * estimate's sheet, the invoice's SMS / mail), never a «sent» without it.
 */
import { router, type Href } from "expo-router";
import { View } from "react-native";
import { visitContext } from "@/data/selectors";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { QueueCard, type QueueItem } from "@/ui/queueCard";
import type { TemplateHelp } from "@/ui/templates/types";
import { attentionHref, type AttentionItem } from "./attention";
import { remindHref } from "./attentionRemind";
import { useAttentionVerbs, useEnRoute } from "./AttentionCards";
import { openWords, openedWhen, type OpenFormat } from "./comms/openWords";
import { useLater } from "./later";
import { sameDayIn } from "./schedule";
import { companyTz } from "./scheduleSettings";
import { sourceName } from "./leads";
import { subjectOf, withoutName } from "./attentionPeople";
import { remindedToday } from "./invoiceRemind";
import { isAssigned } from "./schedule";
import { waitParams } from "./shortTime";
import type { DictKey } from "@/i18n";

const KIND_WORD: Partial<Record<AttentionItem["kind"], DictKey>> = {
  rejected: "home5124.kind.money",
  overdue: "home5124.kind.invoice",
  deposit: "home5124.kind.deposit",
  creditNote: "home5124.kind.money",
  lead: "home5124.kind.lead",
  leadAsk: "home5124.kind.lead",
  docAsk: "home5124.kind.other",
  leadIdle: "home5124.kind.lead",
  leadNoStep: "home5124.kind.lead",
  leadBack: "home5124.kind.lead",
  leadOrphan: "home5124.kind.lead",
  estimate: "home5124.kind.estimate",
  estimateSign: "home5124.kind.estimate",
  estimateExpired: "home5124.kind.estimate",
  estimateDeclined: "home5124.kind.estimate",
  estimateUnsent: "home5124.kind.estimate",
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
  const { t, monthDay, day, time, moneyWhole } = useI18n();
  const tz = companyTz(db.company);
  const words: OpenFormat = { t: t as OpenFormat["t"], time, day, today: (at) => sameDayIn(Date.parse(at), Date.now(), tz) };
  const { verb, sheets, askedOf, docAskedOf, confirm, reply } = useAttentionVerbs();
  const { closeDocOpen } = useStore();
  const { openLater, later } = useLater();
  // my own late visit: «В пути», never «call the client» over my own step (#4894)
  const mineLate = items.find((x) => x.kind === "late" && db.visits.some((v) => v.id === x.refId && v.step === "scheduled" && isAssigned(v, db.me)));
  const enRoute = useEnRoute(db.visits.find((v) => v.id === mineLate?.refId));

  const view = (it: AttentionItem) => {
    const s = subjectOf(db, it);
    const person = (s.customerId ? db.customers.find((c) => c.id === s.customerId)?.name : undefined) ?? (s.leadId ? db.leads.find((l) => l.id === s.leadId)?.name : undefined);
    const reason = t(it.label, waitParams(it.params, t, monthDay, moneyWhole));
    const name = person ?? (it.name || reason);
    const chip = it.kind === "unassigned" && it.label === "att.unassigned" ? t("proto.home.noTech") : t(it.chip, waitParams(it.params, t, monthDay, moneyWhole));
    const visit = it.kind === "late" ? db.visits.find((v) => v.id === it.refId) : undefined;
    // «late»: the item's `name` is the tech — the card is the client's, the tech stands in the reason
    // a refused change has no person: its reason is the title, the line under it says what to do
    // the chip already says why a lead waits (but not «nobody owns it») and how long an estimate is silent
    const said = it.kind === "late" ? t("home5124.lateTech", { name: it.name })
      : name === reason ? (it.hint ? t(it.hint) : "")
      : (it.kind === "lead" && it.label !== "fr7.leadReplyOrphan") || it.label === "att.estimate" ? ""
      : withoutName(reason, name);
    const why = said && !said.toLowerCase().includes(chip.toLowerCase()) ? said.charAt(0).toUpperCase() + said.slice(1) : undefined;
    const address = visit ? visitContext(db, visit).property?.address : s.leadId && it.kind === "lead" ? db.leads.find((l) => l.id === s.leadId)?.address : undefined;
    // a credit note's words already carry its exact sum
    const amount = role !== "tech" && it.kind !== "creditNote" && it.amountCents ? moneyWhole(it.amountCents) : undefined;
    // #5505 п.3: a refused change is settled on «Разобрать» — the words and «Разобрать» lead to the same place
    const open = () => router.push((it.kind === "rejected" ? `/triage?id=${encodeURIComponent(it.id)}` : attentionHref(it)) as Href);
    let step: { label: string; onPress: () => void } | undefined;
    let note: string | undefined;
    if (it === mineLate) step = { label: t("proto.visit.enRoute"), onPress: enRoute.go };
    else if (it.kind === "rejected") step = { label: t("home5124.sort"), onPress: open };
    // another own late visit (or one already on the way): open it — never «call the client» as the step of my own day
    else if (visit && isAssigned(visit, db.me)) step = undefined;
    else if (it.kind === "estimate" || it.kind === "overdue") {
      // #5126: the same send window as on «Все» (`remindHref`); nothing to send — «Открыть». A reminder of today: said, no second one
      const sent = it.kind === "overdue" && remindedToday(db, it.refId);
      const href = remindHref(db, role, it);
      if (sent) note = t("home5124.remindedToday");
      else if (href) step = { label: t("triage.remind"), onPress: () => router.push(href as Href) };
    } else if (it.kind === "jobNotInvoiced") step = { label: t("att.notInvoicedOpen"), onPress: open };
    else {
      const v = verb(it);
      if (v) step = { label: v.label, onPress: v.onPress };
    }
    step ??= { label: t("lead.open"), onPress: open };
    const kind = t(it.kind === "rejected" ? "home5124.kind.rejected" : (KIND_WORD[it.kind] ?? "home5124.kind.other"));
    // #5632: a line that names the document goes before the sum
    let line = note ?? (it.label.startsWith("c5632.") ? why : address ?? amount ?? why);
    // #5646: the question of an opening; the quiet answer beside the main one
    let ask: string | undefined;
    let second: QueueItem["second"];
    if (it.kind === "leadAsk") {
      const o = askedOf(it);
      if (o) {
        const w = openWords(words, db, o, db.me, sourceName(db, db.leads.find((l) => l.id === it.refId)?.sourceId));
        ({ ask, line } = w);
        if (o.memberId === db.me) {
          if (o.channel === "call") second = { label: t("lead.call.no"), onPress: () => confirm(o, "no_answer"), a11y: `${t("lead.call.no")} ${name}`, testID: "home-ask-second" };
          // «Позже» is the office's (the server keeps it for the company); a tech writes again
          else if (role !== "tech") second = { label: t("triage.later"), onPress: (at) => openLater(it.id, at), a11y: `${t("triage.later")} ${name}`, testID: "home-ask-second" };
          else second = { label: t("inbox.reply"), onPress: () => reply(it.refId), a11y: `${t("inbox.reply")} ${name}`, testID: "home-ask-second" };
        }
      }
    } else if (it.kind === "docAsk") {
      const o = docAskedOf(it);
      if (o) {
        const number = (o.docType === "invoice" ? db.invoices : db.estimates).find((x) => x.id === o.docId)?.number;
        ask = t(`c5646.ask.${o.channel}`, { source: "" });
        line = [number, t(`c5646.opened.${o.channel}`, { when: openedWhen(words, o.openedAt), source: "" })].filter(Boolean).join(" · ");
        if (o.channel === "call") second = { label: t("lead.call.no"), onPress: () => closeDocOpen(o.id, "no_answer"), a11y: `${t("lead.call.no")} ${name}`, testID: "home-ask-second" };
        else if (role !== "tech") second = { label: t("triage.later"), onPress: (at) => openLater(it.id, at), a11y: `${t("triage.later")} ${name}`, testID: "home-ask-second" };
      }
    } else if (it.kind === "lead") {
      // #5646: «Не ответил» keeps the lead here — the card says the call was made
      const last = db.activities.filter((a) => a.subjectType === "lead" && a.subjectId === it.refId && (a.direction === "in" || a.kind === "call")).sort((a, b) => b.at.localeCompare(a.at))[0];
      if (last && last.direction !== "in" && (last.meta?.outcome === "no_answer" || last.meta?.outcome === "voicemail")) line = t("c5646.noAnswer", { time: words.today(last.at) ? time(last.at) : `${day(last.at)} ${time(last.at)}` });
    }
    return { name, kind, chip, line, ask, second, step, open };
  };

  const list = items.map((it) => ({ it, ...view(it) }));
  // DS §12.12 «Рамка срочности»: only a waiting lead and a late visit
  const urgency = (it: AttentionItem) => (it.kind === "late" ? ("warn" as const) : it.kind === "lead" || (it.kind === "leadAsk" && it.chip === "inbox.waiting") ? (it.status === "bad" ? ("bad" as const) : ("warn" as const)) : undefined);
  const queue: QueueItem[] = list.map((x) => ({
    id: x.it.id,
    urgent: urgency(x.it),
    // one level — one colour: the word takes the frame's tone
    status: { status: urgency(x.it) ?? x.it.status, label: x.chip },
    ask: x.ask,
    second: x.second,
    name: x.name,
    line: x.line,
    ...((x.it.kind === "leadAsk" || x.it.kind === "docAsk" || x.it.label === "c5632.att.next" || x.it.chip === "c5632.chip.estimate" || x.it.chip === "c5632.chip.update") ? { lineLines: 2 as const } : {}),
    a11y: [x.kind, x.name, x.chip, ...(x.ask ? [x.ask] : [])].join(", "),
    onPress: x.open,
    main: { label: x.step.label, onPress: x.step.onPress, a11y: `${x.step.label} ${x.name}`, testID: "home-main-verb" },
  }));

  return {
    queue,
    urgent: queue.filter((q) => q.urgent).length,
    sheets: (
      <>
        {sheets}
        {enRoute.sheet}
        {later}
      </>
    ),
  };
}

export function HomeQueue({ items, help, grid }: { items: AttentionItem[]; help?: TemplateHelp; grid: boolean }) {
  const { t } = useI18n();
  const { queue, urgent, sheets } = useHomeQueue(items);
  const n = queue.length;
  return (
    <>
      {n ? (
        <View testID="today-attention">
          <QueueCard
            testID="today-queue"
            title={t("todayR.action")}
            // the strip never hides what is urgent: the head counts it
            // «срочных M» only when not all are; one record — no link
            all={n > 1 ? { label: urgent && urgent < n ? t("home5124.allUrgent", { n, u: urgent }) : t("home5124.all", { n }), onPress: () => router.push("/triage"), testID: "home-attention-all" } : undefined}
            more={t("home5124.all", { n })}
            help={help}
            items={queue}
            grid={grid}
            of={(i, total) => t("triage.of", { i, n: total })}
          />
        </View>
      ) : null}
      {sheets}
    </>
  );
}
