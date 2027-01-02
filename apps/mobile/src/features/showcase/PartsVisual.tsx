/**
 * Showcase section «Визуальный язык» of «Детали экранов» (DS §12.12, founder 21.11, #2350): the parts by the numbers, as the screens
 * use them — the button pair (the second one + the filled yellow + a round icon 40), the round buttons 40 / 32 / 44 with a caption,
 * the segment 36, the progress in words, the timer, the three figures, the tiles 2 / 3 / 4 in a row, the rows «цифры справа», the time
 * and the interval (the nearest in the accent's tone). #3571 («Витрина — как есть»): no part that no screen uses (CheckList — registry
 * UI_UNUSED) and no mock of a screen. The names and sums are demo data, the words come from i18n.
 */
import { useState } from "react";
import { todayKey, type DayKey } from "@/features/calendar";
import { View } from "react-native";
import { rhythm } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { IconButton, ProgressBar, Segmented } from "@/ui/controls";
import { TextField } from "@/ui/controls";
import { MonthArrows, MonthPick, useMonthHead } from "@/ui/dayStrip";
import { CountPill, FigureRow, HatchPlate, IntervalPlate, NumberTrio, ProgressWords, TimeSlot, TimeStack, TimerLine, TonePill } from "@/ui/figures";
import { GroupHead, GroupRow, GroupRowBody, ListGroup, useRecordEdge } from "@/ui/groupedList";
import { NowCard } from "@/ui/nowCard";
import { QueueCard } from "@/ui/queueCard";
import { FitTitle, HeadStatus } from "@/ui/templates/screenHeader";
import { ViewTabs } from "@/ui/viewTabs";
import { IconRow } from "@/ui/iconRow";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Card, RowView } from "@/ui/surfaces";
import { StatGrid, StatTile } from "@/ui/statTile";
import { useToast } from "@/ui/overlays";
import { NO_UNDO } from "@/data/undo";

export function PartsVisual() {
  const { t, duration } = useI18n();
  const toast = useToast();
  const said = (label: string) => () => toast.show(label, NO_UNDO);
  const [mode, setMode] = useState("day");
  const [section, setSection] = useState("all");
  const [title, setTitle] = useState("Bathroom remodel");
  const [sum, setSum] = useState("1,840");
  const [day, setDay] = useState<DayKey>(todayKey());
  const head = useMonthHead(day, setDay);
  const [kind, setKind] = useState("a");
  return (
    <View style={{ gap: rhythm.blockGap }} testID="showcase-parts-visual">
      {/* #4661 (founder 18.12, «Дизайн-аудит GoRix»; DS §6.1): the flat ground; a block — `radius.card` (16, #4694), a list's record — its own
          card `radius.inner` (12), `rhythm.cardGap` 8 apart; neither has a shadow (only what floats has one) */}
      <View testID="showcase-vis-block">
        <Card>
          <T v="heading">{t("ds.vis.sum")}</T>
          <T v="caption">$3,420</T>
        </Card>
      </View>
      <ListGroup separate title={t("ds.vis.jobs")} count={2} testID="showcase-vis-records">
        <GroupRow testID="showcase-vis-record" title="Sarah Mitchell" subtitle="Bathroom remodel · Alex" value="$3,420" onPress={said("Sarah Mitchell")} />
        <GroupRow title="Linda Alvarez" subtitle="Panel upgrade 200A" value="$1,840" onPress={said("Linda Alvarez")} />
      </ListGroup>
      <Card>
        <T v="heading">{t("ds.vis.work")}</T>
        <ProgressBar caption={t("ds.vis.work")} value={3} max={5} label={t("ds.vis.ofN", { a: 3, b: 5 })} />
        <ButtonPair
          testID="showcase-vis-pair"
          main={{ label: t("ds.vis.enRoute"), onPress: said(t("ds.vis.enRoute")) }}
          second={{ label: t("ds.proto.route"), icon: "route", onPress: said(t("ds.proto.route")) }}
          icon={{ icon: "phone", a11y: t("ds.proto.call"), onPress: said(t("ds.proto.call")), testID: "showcase-vis-pair-icon" }}
        />
      </Card>
      {/* the round buttons: 40, 32 inside a card, 44 with a caption */}
      <Card>
        <RowView gap={rhythm.cardGap}>
          <IconButton icon="plus" label={t("ds.proto.edit")} onPress={said("40")} testID="showcase-vis-round40" />
          <IconButton icon="chevronUp" size="card" label={t("ds.vis.timerFold")} onPress={said("32")} testID="showcase-vis-round32" />
        </RowView>
        <IconRow
          testID="showcase-vis-quick"
          actions={[
            { icon: "phone", a11y: t("ds.proto.call"), label: t("ds.proto.call"), onPress: said(t("ds.proto.call")), testID: "showcase-vis-q-call" },
            { icon: "message", a11y: t("ds.proto.sms"), label: t("ds.proto.sms"), onPress: said(t("ds.proto.sms")), testID: "showcase-vis-q-sms" },
            { icon: "route", a11y: t("ds.proto.route"), label: t("ds.proto.route"), onPress: said(t("ds.proto.route")), testID: "showcase-vis-q-route" },
            { icon: "camera", a11y: t("ds.proto.photo"), label: t("ds.proto.photo"), onPress: said(t("ds.proto.photo")), testID: "showcase-vis-q-photo" },
          ]}
        />
      </Card>
      {/* the segment: the chosen cell is neutral `surf3` everywhere, the Plan's «День» too (DS §3.1 п.3, §12.12) */}
      <Segmented full testID="showcase-vis-seg-accent" value={mode} onChange={setMode} items={[{ key: "day", label: t("plan.day") }, { key: "week", label: t("plan.week") }, { key: "month", label: t("plan.month") }]} />
      <Segmented full testID="showcase-vis-seg" value={kind} onChange={setKind} items={[{ key: "a", label: t("ds.vis.work") }, { key: "b", label: t("ds.vis.jobs") }]} />
      {/* the timer, the three figures, the pair «Фото · Завершить · ✎» */}
      <Card>
        <TimerLine testID="showcase-vis-timer" value="1:12:40" since={t("ds.vis.since", { t: "8:34" })} action={{ icon: "chevronUp", a11y: t("ds.vis.timerFold"), onPress: said(t("ds.vis.timerFold")), testID: "showcase-vis-timer-fold" }} />
        <NumberTrio testID="showcase-vis-trio" items={[{ value: t("ds.vis.hours", { n: 4 }), label: t("ds.vis.onSite") }, { value: t("ds.vis.min", { n: 12 }), label: t("ds.vis.onRoad") }, { value: "Alex", label: t("ds.vis.tech") }]} />
        {/* progress in words, the trio without cells, the warm access pill */}
        <ProgressWords testID="showcase-vis-words" caption={t("px2.cv.workCap")} value={t("px2.cv.ofPct", { n: 3, m: 5, p: 60 })} />
        <NumberTrio testID="showcase-vis-trio-plain" look="plain" items={[{ value: "$3,420", label: t("px2.cv.estimate") }, { value: "$342", label: t("px2.cv.deposit") }, { value: "$3,078", label: t("px2.cv.work") }]} />
        {/* #5093: four figures — two by two on the phone, one row from 820 */}
        <NumberTrio testID="showcase-vis-trio-four" look="plain" items={[{ value: "$3,300", label: t("proto.client.stEstimate") }, { value: "$3,000", label: t("cl6.money.paid") }, { value: "+$500", label: t("c5093.issued") }, { value: "$800", label: t("w2b.client.left") }]} />
        <TonePill testID="showcase-vis-tone-pill" tone="warn" icon="key" label={t("px2.cv.code", { code: "4512" })} />
        <ButtonPair
          main={{ label: t("ds.vis.finish"), icon: "check", onPress: said(t("ds.vis.finish")) }}
          second={{ label: t("ds.proto.photo"), icon: "camera", onPress: said(t("ds.proto.photo")) }}
          icon={{ icon: "note", a11y: t("ds.proto.edit"), onPress: said(t("ds.proto.edit")), testID: "showcase-vis-pair2-icon" }}
          testID="showcase-vis-pair2"
          ids={{ main: "showcase-vis-pair2-main", second: "showcase-vis-pair2-second" }}
        />
      </Card>
      {/* the tiles: two in a row (one yellow) and three in a row */}
      <StatGrid testID="showcase-vis-tiles">
        <StatTile icon="invoice" label={t("ds.vis.owed")} value="$4,120" sub={t("ds.vis.days", { n: 9 })} testID="showcase-vis-tile-owed" />
        <StatTile icon="wallet" label={t("st.paid")} value="$1,240" testID="showcase-vis-tile-paid" />
      </StatGrid>
      <StatGrid cols={3} testID="showcase-vis-tiles3">
        <StatTile icon="calendar" label={t("ds.vis.jobs")} value={7} testID="showcase-vis-t3-a" />
        <StatTile icon="clock" label={t("ds.vis.work")} value={12} unit={t("ds.vis.h")} testID="showcase-vis-t3-b" />
        <StatTile icon="check" label={t("st.paid")} value={3} testID="showcase-vis-t3-c" />
      </StatGrid>
      {/* the rows «цифры справа» */}
      <View style={{ gap: rhythm.cardGap }}>
        <FigureRow testID="showcase-vis-row-late" icon="doc" title="David Kim" line="INV-0101 · Kitchen faucet" cols={[{ label: t("ds.vis.due"), value: t("w2m.due.late", { d: 9 }), tone: "bad" }, { label: t("ds.vis.sum"), value: "$1,840" }]} onPress={said("David Kim")} />
        <FigureRow testID="showcase-vis-row-soon" icon="calendar" title="8:30–12:30" line="Bathroom remodel · Alex" status={{ status: "info", label: t("st.sent") }} />
        {/* №5 «Смета, редактор»: the client card with the pastel initials, «Позиции  7» with its count */}
        <FigureRow testID="showcase-vis-row-client" avatar={{ initials: "LA", name: "Linda Alvarez" }} title="Linda Alvarez" line="2207 Ocean Park Blvd, Santa Monica" onPress={said("Linda Alvarez")} />
        <RowView>
          <T v="heading">{t("ue.items")}</T>
          <CountPill n={7} testID="showcase-vis-count" />
        </RowView>
      </View>
      {/* the time and the interval: the nearest in the accent's tone, not a fill */}
      <View style={{ gap: rhythm.cardGap }}>
        <TimeSlot testID="showcase-vis-slot-late" hour="7:30" length={t("ds.vis.hours", { n: 2 })} from="7:30" to="9:30" title="James O'Connor" line="Panel upgrade 200A" status={{ status: "bad", label: t("st.late") }} onPress={said("James O'Connor")} />
        <TimeSlot testID="showcase-vis-slot-near" top={<HatchPlate label={t("px1.plan.road", { d: duration(12) })} />} oneLine hour="8:30" length={t("ds.vis.hours", { n: 4 })} near from="8:30" to="12:30" title="Sarah Mitchell" line="Bathroom remodel · Alex" onPress={said("Sarah Mitchell")} />
      </View>
      {/* the pass of 21.11 (#2350, DS §12.14): every variant once, as the screens use it */}
      <ViewTabs look="fit" testID="showcase-vis-fit-tabs" label={t("ds.vis.work")} value={section} onChange={setSection} items={[{ key: "all", label: t("cat.all") }, { key: "est", label: t("nav.estimates"), count: 1 }, { key: "inv", label: t("nav.invoices"), count: 2 }]} />
      <NowCard
        testID="showcase-vis-now-big"
        big
        kicker={t("ds.tpl.next")}
        soon={t("ds.tpl.in10")}
        window="8:30–12:30 PM"
        title="David Kim"
        sub="Kitchen faucet · 4512 Ventura Blvd"
        progress={{ caption: t("ds.vis.work"), value: 0, max: 4, label: t("ds.vis.ofN", { a: 0, b: 4 }) }}
        trio={[{ value: t("ds.vis.hours", { n: 2 }), label: t("ds.vis.onSite") }, { value: "$1,840", label: t("ds.vis.sum") }, { value: "Alex", label: t("ds.vis.tech") }]}
        main={{ label: t("ds.vis.finish"), onPress: said(t("ds.vis.finish")), testID: "showcase-vis-now-big-main" }}
        mainIcon="check"
        second={{ label: t("ds.proto.route"), icon: "route", onPress: said(t("ds.proto.route")), testID: "showcase-vis-now-big-second" }}
        icon={{ icon: "phone", a11y: t("ds.proto.call"), onPress: said(t("ds.proto.call")), testID: "showcase-vis-now-big-call" }}
      />
      <NowCard
        testID="showcase-vis-now-bare"
        bare
        kicker={t("tday.now")}
        title="Bathroom remodel"
        status={{ status: "ok", label: t("st.sent") }}
        words={{ caption: t("px2.cv.workCap"), value: t("px2.cv.ofPct", { n: 3, m: 5, p: 60 }) }}
        trio={[{ value: "$3,420", label: t("px2.cv.estimate") }, { value: "$342", label: t("px2.cv.deposit") }, { value: "$3,078", label: t("px2.cv.work") }]}
        trioLook="plain"
        trioLine={{ caption: t("cn.owedToClient"), value: "$500" }}
        onPress={said("Bathroom remodel")}
      />
      {/* #5124 «Очередь дел»: a strip of low cards, the next one's edge shows */}
      <QueueCard
        testID="showcase-vis-queue"
        title={t("ds.tpl.attention")}
        all={{ label: t("home5124.allUrgent", { n: 3, u: 2 }), onPress: said(t("ds.tpl.all")) }}
        more={t("home5124.all", { n: 3 })}
        of={(i, n) => t("triage.of", { i, n })}
        items={[
          { id: "a", urgent: "bad", status: { status: "bad", label: t("st.overdue") }, name: "David Kim", line: "Kitchen faucet", a11y: "David Kim", onPress: said(t("ds.tpl.all")), main: { label: t("inbox.reply"), onPress: said(t("inbox.reply")), testID: "showcase-vis-queue-reply" } },
          // #5646: a card with a question — two equal answers under the words
          { id: "c", urgent: "warn", status: { status: "warn", label: t("c5646.chip") }, name: "Kevin Brooks", ask: t("c5646.ask.sms", { source: "" }), line: t("c5646.opened.sms", { when: t("c5646.at", { time: "2:14 PM" }), source: "" }), lineLines: 2, a11y: "Kevin Brooks", onPress: said(t("ds.tpl.all")), second: { label: t("triage.later"), onPress: said(t("triage.later")), testID: "showcase-vis-queue-later" }, main: { label: t("c5646.sent"), onPress: said(t("c5646.sent")), testID: "showcase-vis-queue-sent" } },
          { id: "b", status: { status: "bad", label: t("st.overdue") }, name: "Linda Alvarez", line: "$412", a11y: "Linda Alvarez", onPress: said(t("ds.tpl.all")), main: { label: t("triage.remind"), onPress: said(t("triage.remind")), testID: "showcase-vis-queue-remind" } },
        ]}
      />
      <ListGroup bare title={t("ds.tpl.attention")} all={{ label: t("ds.tpl.all"), onPress: said(t("ds.tpl.all")) }} testID="showcase-vis-group-bare">
        <StatGrid>
          <StatTile dense icon="invoice" label={t("ds.vis.owed")} value="$2,800" unit={t("w2m.due.late", { d: 9 })} unitTone="bad" testID="showcase-vis-tile-dense" />
          <StatTile dense icon="wallet" label={t("st.paid")} value="$1,020" unit={t("ds.vis.days", { n: 0 })} testID="showcase-vis-tile-dense2" />
          <StatTile icon="dollar" label={t("st.paid")} value="$2,800" sub="2" subNote={{ tone: "bad", text: t("st.overdue") }} testID="showcase-vis-tile-subnote" />
        </StatGrid>
      </ListGroup>
      <ListGroup count={2} title={t("st.paid")} testID="showcase-vis-group-note">
        <FigureRow testID="showcase-vis-row-ok" icon="check" iconTone="ok" title="Linda Alvarez" line="INV-0102" cols={[{ label: t("ds.vis.sum"), value: "$412.60" }]} />
      </ListGroup>
      <ShowEstimateGroup />
      <FigureRow testID="showcase-vis-row-warm" tone="warn" icon="key" title={t("px2.cv.code", { code: "4512" })} line={t("ds.vis.work")} />
      <StatGrid cols={4} testID="showcase-vis-tiles4">
        <StatTile icon="calendar" label={t("ds.vis.jobs")} value={7} testID="showcase-vis-t4-a" />
        <StatTile icon="clock" label={t("ds.vis.work")} value={12} unit={t("ds.vis.h")} testID="showcase-vis-t4-b" />
        <StatTile icon="check" label={t("st.paid")} value={3} testID="showcase-vis-t4-c" />
        <StatTile icon="invoice" label={t("ds.vis.owed")} value="$4,120" testID="showcase-vis-t4-d" />
      </StatGrid>
      <RowView gap={rhythm.cardGap}>
        <IntervalPlate from="8:30 AM" to="12:30 PM" />
        <IntervalPlate from="8:30" to="12:30 PM" near />
        <IntervalPlate from={t("ds.vis.work")} to="" />
      </RowView>
      {/* #3653/#3655: the time of a visit in the CALENDAR (План «День» / «Неделя») — AM/PM two small letters in a column beside the
          digits; `lg` — the calendar row's hour (GroupRow `lead={{ time, stack }}`), `sm` — the interval plate. Elsewhere the time is text */}
      <View testID="showcase-vis-time-stack">
        <RowView gap={rhythm.cardGap}>
          <TimeStack size="lg" text="8:30 AM" said testID="showcase-vis-time-lg" />
          <TimeStack size="lg" text="12:30 PM" said />
          <TimeStack text="8:30 AM" said testID="showcase-vis-time-sm" />
          <TimeStack text="12:30 PM" said />
        </RowView>
      </View>
      <Card>
        <FitTitle text="Sarah Mitchell-Rodriguez Residence" />
        <HeadStatus status="info" label={t("st.sent")} onPress={said(t("st.sent"))} testID="showcase-vis-head-status" />
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="heading">{head.title}</T>
          <MonthArrows head={head} testID="showcase-vis-month" />
        </RowView>
        <IconButton icon="calendar" label={head.label} onPress={head.toggle} testID="showcase-vis-month-toggle" />
        <MonthPick head={head} date={day} onPick={setDay} testID="showcase-vis-month" />
      </Card>
      <TextField type="title" value={title} onChangeText={setTitle} label={t("ue.items")} float testID="showcase-vis-field-title" />
      <TextField big type="money" prefix="$" value={sum} onChangeText={setSum} label={t("ds.vis.sum")} testID="showcase-vis-field-big" />
    </View>
  );
}

/** #2387: an estimate's group as the screen draws it — GroupHead with «˅», the kind, the count, the sum and a quiet «⋯»; #4497: each line
 *  a card of its own (GroupRowBody inside the edge with all four corners), `rhythm.cardGap` between them — the lines of one section */
function ShowEstimateGroup() {
  const { t } = useI18n();
  const edge = useRecordEdge();
  const [open, setOpen] = useState(true);
  return (
    <View testID="showcase-vis-estimate-group" style={{ gap: rhythm.headGap }}>
      <GroupHead sub title={t("est.sec.material")} />
      <GroupHead title={t("est.sec.material")} icon="box" count={2} value="$152.84" fold={{ open, onToggle: () => setOpen(!open), label: t("est.sec.toggle") }} actions={<IconButton bare icon="more" label={t("est.sec.menu")} />} />
      {open ? (
        <View style={{ gap: rhythm.cardGap }}>
          <View style={edge()} testID="showcase-vis-estimate-card">
            <GroupRowBody title="Railing bracket" subtitle="12 ea × $12.13" value="$145.56" />
          </View>
          <View style={edge()} testID="showcase-vis-estimate-card">
            <GroupRowBody title="LED bulb A19" subtitle="1 ea" value="$7.28" />
          </View>
        </View>
      ) : null}
    </View>
  );
}
