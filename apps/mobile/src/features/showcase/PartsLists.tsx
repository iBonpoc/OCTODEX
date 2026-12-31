/**
 * Showcase section «Список и календарь» (Детали экранов): GroupedList / ListGroup / GroupRow — each record its own frame (rule 12, DS §5.5),
 * MonthHead + DayStrip (the month «Ноябрь ⌄» opens the calendar in place), FilterBar «значки в шапке» (useFilterHeader), StatGrid / StatTile, StatusPill, NowCard, ChoiceChips layout="strip". Registered by поток А (registry.ts).
 * The names and sums are demo data, the words come from i18n.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { space, type StatusName } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { todayKey, addDays, type DayKey } from "@/features/calendar";
import type { DayLoad } from "@/features/planFeed";
import { ChoiceChips, StatusChip } from "@/ui/controls";
import { DayStrip } from "@/ui/dayStrip";
import { FilterBar, useFilterHeader } from "@/ui/filterBar";
import { HeaderIcons } from "@/ui/templates/parts";
import { Card, RowView } from "@/ui/surfaces";
import { SelectBar } from "@/ui/selectBar";
import { toggleMark } from "@/ui/listSelection";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { FoldFact, FoldRow } from "@/ui/foldRow";
import { ModeRow } from "@/ui/modeRow";
import { keptPercent, TypedNote } from "@/features/estimate/stopWords";
import { MoneyField, PctField } from "@/features/fields";
import { NowCard } from "@/ui/nowCard";
import { StatGrid, StatTile } from "@/ui/statTile";
import { StatusPill } from "@/ui/statusPill";
import { useToast } from "@/ui/overlays";
import { NO_UNDO } from "@/data/undo";

/** demo people of the samples (not UI words); a list row — whole dollars (rule 31, #3029) */
const DEMO = [
  { id: "dk", name: "David Kim", initials: "DK", line: "Siding · 1420 Oak St", cents: "$1,240", st: "sent" as const },
  { id: "mr", name: "Maria Rodriguez", initials: "MR", line: "Roof repair · 88 Pine Ave", cents: "$3,860", st: "paid" as const },
  { id: "jl", name: "James Lee", initials: "JL", line: "Inspection · 7 Elm Ct", cents: "$0", st: "overdue" as const },
];
const TONE: Record<(typeof DEMO)[number]["st"], StatusName> = { sent: "info", paid: "ok", overdue: "bad" };

export function PartsLists() {
  const { t } = useI18n();
  const toast = useToast();
  const [date, setDate] = useState<DayKey>(todayKey());
  const [fold, setFold] = useState<string | null>("f1");
  const [chip, setChip] = useState("all");
  const [picked, setPicked] = useState<string[]>([DEMO[0]!.id]);
  const [tile, setTile] = useState("overdue");
  const [taskDone, setTaskDone] = useState(false);
  const [disc, setDisc] = useState<"pct" | "off" | "fixed">("pct");
  const modes = [{ key: "pct" as const, label: "%" }, { key: "off" as const, label: t("ue.off") }, { key: "fixed" as const, label: "$" }];
  const loads = useMemo(() => new Map<DayKey, DayLoad>([[todayKey(), { n: 3, unassigned: 1 } as DayLoad], [addDays(todayKey(), 2), { n: 1, unassigned: 0 } as DayLoad]]), []);
  const said = (label: string) => () => toast.show(label, NO_UNDO);
  // FilterBar «значки в шапке»: the magnifier and «Фильтры» (with the number on) are icons of the header row
  const [q, setQ] = useState("");
  const [who, setWho] = useState<string | null>(null);
  const groups = [{ key: "people", title: t("card.filter.masters"), single: true, options: DEMO.map((d) => ({ key: d.id, label: d.name, on: who === d.id })), onToggle: (k: string) => setWho(who === k ? null : k) }];
  const fh = useFilterHeader({ search: { value: q }, groups, testID: "showcase-filter-head" });
  return (
    <View style={{ gap: space[6] }} testID="showcase-parts-lists">
      <DayStrip date={date} loads={loads} onPick={setDate} testID="showcase-day-strip" />
      <View style={{ gap: space[2] }} testID="showcase-filter-header">
        <RowView style={{ justifyContent: "flex-end" }} gap={space[2]}>
          <HeaderIcons icons={fh.icons} />
        </RowView>
        <FilterBar<string> header={fh.state} items={[]} value="" onChange={() => undefined} search={{ value: q, onChange: setQ, placeholder: t("card.filter.searchPlan") }} groups={groups} onReset={() => setWho(null)} />
      </View>
      <ChoiceChips
        layout="strip"
        testID="showcase-chips-strip"
        value={chip}
        onChange={setChip}
        items={[
          { key: "all", label: t("cat.all") },
          { key: "est", label: t("nav.estimates") },
          { key: "inv", label: t("nav.invoices") },
          { key: "leads", label: t("nav.leads") },
          { key: "visits", label: t("tab.visits") },
        ]}
      />
      <NowCard
        testID="showcase-now-card"
        kicker={`${t("tday.now")} · 8:30–12:30`}
        status={{ status: "info", label: t("st.sent") }}
        title={DEMO[0]!.name}
        sub={DEMO[0]!.line}
        address={{ text: "1420 Oak St", a11y: "1420 Oak St", onPress: said("1420 Oak St") }}
        main={{ label: t("visit.call"), onPress: said(t("visit.call")), testID: "showcase-now-main" }}
      />
      {/* #4591 (DS §12.12 «Рамка срочности»): time runs — warn, time is out — bad; at rest — no frame (the card above) */}
      <NowCard testID="showcase-now-urgent-warn" urgent="warn" kicker={t("tday.now")} status={{ status: "warn", label: t("st.late") }} title={DEMO[0]!.name} sub={DEMO[0]!.line} />
      <NowCard testID="showcase-now-urgent-bad" urgent="bad" kicker={t("tday.now")} status={{ status: "bad", label: t("st.missed") }} title={DEMO[0]!.name} sub={DEMO[0]!.line} />
      <StatGrid testID="showcase-stat-grid">
        <StatTile label={t("money.overdue")} value="$4,120" icon="clock" warn={t("st.overdue")} selected={tile === "overdue"} onPress={() => setTile("overdue")} testID="showcase-tile-overdue" />
        <StatTile label={t("visit.amountDue")} value="$9,800" icon="invoice" selected={tile === "due"} onPress={() => setTile("due")} testID="showcase-tile-due" />
        <StatTile label={t("st.paid")} value="$22,300" icon="wallet" selected={tile === "paid"} onPress={() => setTile("paid")} testID="showcase-tile-paid" />
        <StatTile label={t("st.draft")} value={0} icon="doc" testID="showcase-tile-zero" />
      </StatGrid>
      {/* wave 3 (г): the line under the figure («Выезды 1 · 0 закрыто») */}
      <StatGrid testID="showcase-stat-grid-sub">
        <StatTile label={t("ds.proto.visits")} value={1} sub={t("ds.proto.closedN", { n: 0 })} icon="calendar" testID="showcase-tile-sub" />
        <StatTile label={t("st.paid")} value="$1,240" sub="Nov 12" icon="wallet" testID="showcase-tile-sub-paid" />
      </StatGrid>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        <StatusPill status="ok" label={t("st.paid")} />
        <StatusPill status="info" label={t("st.sent")} />
        <StatusPill status="warn" label={t("st.late")} />
        <StatusPill status="bad" label={t("st.overdue")} />
        <StatusPill status="neutral" label={t("st.cancelled")} testID="showcase-pill-none" />
        <StatusPill status="neutral" draft label={t("st.draft")} onPress={said(t("st.draft"))} testID="showcase-pill-press" />
      </View>
      <GroupedList testID="showcase-grouped">
        {/* rule 12 / DS §5.5 (#3017, #3571): a list of records — each record its own frame (`separate`), in every sample */}
        <ListGroup separate title={t("nav.clients")} all={{ label: t("cat.all"), onPress: said(t("cat.all")), testID: "showcase-group-all" }}>
          {DEMO.map((d) => (
            <GroupRow
              key={d.id}
              testID={`showcase-row-${d.id}`}
              title={d.name}
              subtitle={d.line}
              lead={{ initials: d.initials }}
              value={d.cents}
              status={{ status: TONE[d.st], label: t(`st.${d.st}`) }}
              onPress={said(d.name)}
              swipe={{
                left: [{ key: "done", label: t("st.done"), icon: "check", tone: "ok", full: true, onPress: said(t("st.done")) }],
                right: [{ key: "del", label: t("est.draft.delete"), icon: "trash", tone: "bad", onPress: said(t("est.draft.delete")) }],
              }}
            />
          ))}
        </ListGroup>
        <ListGroup separate title={t("tab.visits")}>
          <GroupRow
            testID="showcase-row-quick"
            title={DEMO[1]!.name}
            subtitle={DEMO[1]!.line}
            lead={{ icon: "calendar" }}
            actions={[
              { icon: "phone", a11y: `${t("client.call")} ${DEMO[1]!.name}`, onPress: said(t("client.call")), testID: "showcase-row-call" },
              { icon: "message", a11y: `${t("ue.sendSms")} ${DEMO[1]!.name}`, onPress: said(t("ue.sendSms")), testID: "showcase-row-sms" },
            ]}
          />
          <GroupRow compact title={DEMO[2]!.name} subtitle={DEMO[2]!.line} lead={{ icon: "calendar" }} onPress={said(DEMO[2]!.name)} testID="showcase-row-compact" />
        </ListGroup>
        {/* DS §5.5 (#3017, #3060): the records of an object's section — each its own frame `rhythm.cardGap` apart (`separate`), no
            hairlines; a job's visits are its third line, not rows inside its frame */}
        <ListGroup separate title={t("ds.proto.separate")} testID="showcase-group-separate">
          <GroupRow title={DEMO[0]!.name} subtitle={DEMO[0]!.line} extra={t("ds.proto.separateExtra")} lead={{ icon: "wrench" }} value={DEMO[0]!.cents} onPress={said(DEMO[0]!.name)} testID="showcase-row-separate-1" />
          <GroupRow title={DEMO[1]!.name} subtitle={DEMO[1]!.line} lead={{ icon: "wrench" }} value={DEMO[1]!.cents} onPress={said(DEMO[1]!.name)} testID="showcase-row-separate-2" />
          {/* #4168 (DS §8 «Сколько строк у имени и подзаголовка»): 3 lines of text at most — `wrap` the name 2 + the subtitle 1,
              `subtitleLines={2}` the name 1 + the subtitle 2; never 2 + 2 */}
          <GroupRow title={t("att.overdue", { name: DEMO[1]!.name })} subtitle={`${DEMO[1]!.line} · ${t("ds.proto.separateExtra")}`} lead={{ initials: DEMO[1]!.initials }} value={DEMO[1]!.cents} wrap onPress={said(DEMO[1]!.name)} testID="showcase-row-wrap" />
          <GroupRow title={t("intake.set.copyCode")} subtitle={t("intake.set.codeHint")} lead={{ icon: "doc" }} subtitleLines={2} onPress={said(t("intake.set.copyCode"))} testID="showcase-row-sub2" />
          <GroupRow title={t("est.np.title", { n: 2 })} subtitle={t("est.np.hint")} lead={{ icon: "warn", tone: "warn" }} subtitleLines={2} onPress={said(t("est.np.hint"))} testID="showcase-row-warn" />
        </ListGroup>
        {/* DS §8.3а (#4495, founder 16.12): a document's line — its own card that opens in place, one at a time; shut: the name, «кол-во ×
            цена», the sum and «⌄»; open: the facts in full (the estimate on screen, on site and on /p/) */}
        <ListGroup separate title={t("ds.proto.foldRow")} testID="showcase-group-fold">
          {DEMO.slice(0, 2).map((d, i) => (
            <FoldRow
              key={d.id}
              testID={`showcase-fold-${i + 1}`}
              title={d.name}
              qty={d.line}
              detail={DEMO[2]!.line}
              figure={d.cents}
              open={fold === `f${i + 1}`}
              onToggle={() => setFold(fold === `f${i + 1}` ? null : `f${i + 1}`)}
              hint={t(fold === `f${i + 1}` ? "estc.close" : "estc.open")}
            >
              <FoldFact label={t("estc.details")} value={DEMO[2]!.line} />
              <FoldFact numeric label={t("estc.price")} value={d.cents} />
            </FoldRow>
          ))}
          {/* #5027: a row that does not open beside rows that do — its figure stands in their column (the chevron's place is kept) */}
          <GroupRow title={DEMO[2]!.name} subtitle={DEMO[2]!.line} value={DEMO[2]!.cents} testID="showcase-fold-plain" />
        </ListGroup>
        {/* DS §8.3а (#5105): the same lines inside a block's card — no card in a card: at the block's edge, a hairline over each */}
        <Card>
          <ListGroup separate flush testID="showcase-group-fold-flush">
            {DEMO.slice(0, 2).map((d, i) => (
              <FoldRow
                key={d.id}
                testID={`showcase-fold-flush-${i + 1}`}
                title={d.name}
                qty={d.line}
                figure={d.cents}
                open={fold === `b${i + 1}`}
                onToggle={() => setFold(fold === `b${i + 1}` ? null : `b${i + 1}`)}
                hint={t(fold === `b${i + 1}` ? "estc.close" : "estc.open")}
              >
                <FoldFact numeric label={t("estc.price")} value={d.cents} />
              </FoldRow>
            ))}
            {/* a row with something of its own beside it (an add-on): in a block — no «⌄», a press on the row still opens it. The add-on's
                switch itself stands only on the estimate (a bare Toggle — guard п.27.6): here its read-only «Chosen» */}
            <FoldRow
              testID="showcase-fold-flush-toggle"
              title={DEMO[2]!.name}
              qty={DEMO[2]!.line}
              qtyNote={t("portal.addons")}
              figure={DEMO[2]!.cents}
              open={fold === "b3"}
              onToggle={() => setFold(fold === "b3" ? null : "b3")}
              hint={t(fold === "b3" ? "estc.close" : "estc.open")}
              aside={<StatusChip status="ok" label={t("est.chosen")} />}
            >
              <FoldFact numeric label={t("estc.price")} value={DEMO[2]!.cents} />
            </FoldRow>
          </ListGroup>
        </Card>
        {/* DS Б14 «Режим выбора» (#5432): marked — `surf2`, the frame `ink` and the check; no action applies — pale, with the reason */}
        <View style={{ gap: space[2] }} testID="showcase-select">
          <ListGroup separate title={picked.length ? t("c5432.sel.n", { n: picked.length }) : t("c5432.sel.leads")}>
            {DEMO.map((d, i) => (
              <GroupRow
                key={d.id}
                picking
                picked={picked.includes(d.id)}
                why={i === 2 ? t("c5432.note.estimate") : undefined}
                title={d.name}
                subtitle={d.line}
                lead={{ initials: d.initials }}
                onPress={i === 2 ? said(t("c5432.why.estimate")) : () => setPicked(toggleMark(picked, d.id))}
                testID={`showcase-select-${i + 1}`}
              />
            ))}
          </ListGroup>
          <SelectBar picked={picked.length} action={{ label: t("c5432.delete"), icon: "trash", bad: true, onPress: said(t("c5432.sel.gone", { n: picked.length })), testID: "showcase-select-delete" }} />
        </View>
        {/* DS §5.5 (#3519, review of #3566): a row with a decision — the ONE step that settles it is a WORD (`verb`: on 390 under the
            words, from 820 at the right end), the contact ways are icons; the sum and the StatusPill the last line (`statusBelow`); a
            row that only opens its screen — «›» */}
        <ListGroup separate title={t("ds.proto.verbRow")} testID="showcase-group-verb">
          <GroupRow
            title={t("att.overdue", { name: DEMO[0]!.name })}
            titleNote="(818) 555-0187"
            lead={{ initials: DEMO[0]!.initials }}
            value="$1,240"
            status={{ status: "bad", label: t("st.overdue") }}
            statusBelow
            actions={[{ icon: "phone", a11y: `${t("client.call")} ${DEMO[0]!.name}`, onPress: said(t("client.call")), testID: "showcase-row-verb-call" }]}
            verb={{ label: t("inbox.reply"), a11y: `${t("inbox.reply")} ${DEMO[0]!.name}`, onPress: said(t("inbox.reply")), testID: "showcase-row-verb" }}
            wrap
            onPress={said(DEMO[0]!.name)}
            testID="showcase-row-verb-row"
          />
          <GroupRow title={DEMO[2]!.name} subtitle={DEMO[2]!.line} lead={{ initials: DEMO[2]!.initials }} chevron onPress={said(DEMO[2]!.name)} testID="showcase-row-chevron" />
        </ListGroup>
        {/* the hour column (as in the Plan) and a task's DoneCircle — the circle is the row's neighbour, not inside its press */}
        <ListGroup separate title={t("ds.proto.rowLeads")}>
          <GroupRow title={DEMO[0]!.name} subtitle={DEMO[0]!.line} lead={{ time: "8:30", sub: "AM" }} onPress={said(DEMO[0]!.name)} testID="showcase-row-time" />
          <GroupRow title={t("ds.proto.taskCall")} subtitle={DEMO[1]!.name} lead={{ done: taskDone, onToggle: setTaskDone, label: t("ds.proto.taskCall"), testID: "showcase-row-done-circle" }} onPress={said(t("ds.proto.taskCall"))} testID="showcase-row-done" />
        </ListGroup>
        {/* not a list of records — the totals of an estimate stay one frame (rule 12: итоги); DS §8.7а: a totals row in one line — the word · [% · Выкл. · $] · the value · the sum (the estimate's Скидка / Налог / Депозит) */}
        <ListGroup title={t("ds.proto.modeRows")}>
          <ModeRow title={t("ue.discount")} modes={modes} mode={disc} off="off" onMode={setDisc} sum={disc === "off" ? "—" : disc === "pct" ? "−$37.89" : "−$50.00"} field={disc === "pct" ? <PctField bps={500} onChange={() => {}} /> : <MoneyField cents={5000} onChange={() => {}} />} testID="showcase-mode-row" note={disc === "pct" ? <TypedNote row={{ s: "left", over: true, told: "send" }} field="discount" text={keptPercent(t, "5", true, "")} testID="showcase-mode-row-bad" /> : undefined} />
          <ModeRow title={t("ue.deposit")} modes={modes} mode="pct" off="off" onMode={() => {}} sum="$77.24" field={<PctField bps={1000} onChange={() => {}} />} locked testID="showcase-mode-row-locked" note={<TypedNote row={{ s: "passed", over: true }} field="deposit" text={keptPercent(t, "10", true, "")} testID="showcase-mode-row-quiet" />} />
        </ListGroup>
      </GroupedList>
    </View>
  );
}
