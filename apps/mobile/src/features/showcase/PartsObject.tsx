/**
 * Showcase section «Объект: шапка и действия» (Детали экранов): ObjectHeader (shut / open by «⌄» or a swipe), IconRow `row` / `inline`,
 * MainStep (in the content; «вторая + главная»; «итог + кнопка»; «контурная» — `main.outline`), SummaryLine, Collapsible; wave 3:
 * AccessNote (code; held back + pinned), ViewSteps (the visit's steps), IconRow with two-line captions. The compact bar
 * `ObjectHeaderBar` is not shown: no screen uses it yet (#3571, registry UI_UNUSED).
 * Names and sums — demo data.
 */
import { useState } from "react";
import { View } from "react-native";
import { size, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { NO_UNDO } from "@/data/undo";
import { Button, TextField } from "@/ui/controls";
import { AccessNote } from "@/ui/accessNote";
import { Collapsible } from "@/ui/collapsible";
import { IconRow, type IconRowItem } from "@/ui/iconRow";
import { Banner } from "@/ui/banner";
import { MainStep } from "@/ui/mainStep";
import { ObjectHeader } from "@/ui/objectHeader";
import { MetaTag } from "@/ui/controls";
import { ContactRow } from "@/ui/contactRow";
import { HeadSummary } from "@/ui/headSummary";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useToast } from "@/ui/overlays";
import { Icon, T } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { SummaryLine } from "@/ui/summaryLine";
import { Card, SectionTitle } from "@/ui/surfaces";
import { ViewSteps } from "@/ui/viewTabs";
import { StepLine } from "@/ui/stepLine";
import { PartsTemplates } from "./PartsTemplates";

/** a demo person of the samples (not a UI word) */
const NAME = "David Kim";

export function PartsObject() {
  const { t } = useI18n();
  const { c } = useTheme();
  const toast = useToast();
  const said = (x: string) => () => toast.show(t("ds.proto.pressed", { x }), NO_UNDO);
  const [totalOpen, setTotalOpen] = useState(false);
  const [kbDemo, setKbDemo] = useState("");
  const act = (key: string, icon: IconRowItem["icon"], label: string, extra?: Partial<IconRowItem>): IconRowItem => ({
    icon,
    label,
    a11y: `${label} ${NAME}`,
    onPress: said(label),
    testID: `showcase-qa-${key}`,
    ...extra,
  });
  const row: IconRowItem[] = [
    act("call", "phone", t("ds.proto.call")),
    act("sms", "message", t("ds.proto.sms")),
    act("route", "route", t("ds.proto.route")),
    act("photo", "camera", t("ds.proto.photo"), { disabled: true, reason: t("ds.proto.issueReason") }),
    act("more", "more", t("ds.proto.more")),
  ];
  const inline: IconRowItem[] = [act("in-call", "phone", t("ds.proto.call")), act("in-sms", "message", t("ds.proto.sms"))];
  // wave 3 (и): long captions take two lines under the circle, never «…»
  const longRow: IconRowItem[] = [
    act("w-call", "phone", t("ds.proto.call")),
    act("w-remind", "bell", t("ds.proto.remind")),
    act("w-plan", "calendar", t("ds.proto.toPlan")),
    act("w-more", "more", t("ds.proto.more")),
  ];
  const [step, setStep] = useState(1);
  const [sumOn, setSumOn] = useState<"" | "w" | "o">("o");
  const steps = [
    { key: "way", label: t("ds.proto.stWay") },
    { key: "here", label: t("ds.proto.stHere") },
    { key: "work", label: t("ds.proto.stWork") },
    { key: "sign", label: t("ds.proto.stSign") },
    { key: "pay", label: t("ds.proto.stPay") },
  ];
  return (
    <>
    <View style={{ gap: space[6] }} testID="showcase-parts-object">
      <ObjectHeader
        testID="showcase-object-header"
        title={NAME}
        avatar="DK"
        status={{ name: "bad", label: t("ds.proto.owes"), onPress: said(t("ds.proto.owes")) }}
        meta={[{ id: "vip", label: t("ds.proto.vip") }]}
        amount="$1,840.00"
        address={{ text: "1420 Oak St, Austin", onPress: said(t("ds.proto.route")) }}
        actions={inline}
        details={
          <View style={{ gap: space[2] }}>
            <T v="caption" w="semibold" tone="mut">{`${t("ds.proto.contacts")} · 2`}</T>
            <T v="body">{t("ds.proto.detailsText")}</T>
          </View>
        }
        labels={{ expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) }}
      />
      <IconRow testID="showcase-icon-row" actions={row} />
      {/* #4435 (DS §12.2а п.8): an object's row of one action («Изменить», the first) starts at the left edge, its own 64 — not a lone circle in the middle */}
      <IconRow testID="showcase-icon-row-one" actions={[act("one", "pencil", t("ds.proto.edit"))]} />
      {/* #4015: the one head's parts 3 and 4 — the contact row (call · SMS · route; the row opens the person) and the summary (the sum
          once, the steps as a pair the whole width: the second left, the main right) */}
      <ContactRow
        testID="showcase-contact-row"
        title="(818) 555-0187"
        subtitle="4512 Ventura Canyon Ave, Sherman Oaks"
        initials="DK"
        kind="document"
        contact={{ phone: "(818) 555-0187", addr: "4512 Ventura Canyon Ave, Sherman Oaks" }}
        onOpen={said(NAME)}
      />
      {/* #4141: a long name and a long street beside three circles (call · SMS · route) — the name 1 line, the street a second line, not «…» */}
      <ContactRow
        testID="showcase-contact-row-long"
        title="Alexandria Montgomery-Whitfield"
        subtitle="12345 West Sunset Boulevard, Los Angeles"
        initials="AM"
        kind="person"
        contact={{ phone: "(310) 555-0142", addr: "12345 West Sunset Boulevard, Los Angeles" }}
        onOpen={said("Alexandria Montgomery-Whitfield")}
      />
      <HeadSummary
        testID="showcase-head-summary"
        label={t("visit.amountDue")}
        figure="$1,840.00"
        note={t("money.due", { date: "Nov 30" })}
        second={{ label: t("proto.money.main.remind"), onPress: said(t("proto.money.main.remind")), testID: "showcase-head-second" }}
        main={{ label: t("proto.money.main.pay", { amount: "$1,840.00" }), onPress: said(t("inv.takePayment")), testID: "showcase-head-main" }}
      />
      {/* #5105: the tag of a record's head — `MetaTag field` (frame `bdField`); «⌄» — a tap opens «Метки» */}
      <View testID="showcase-tag-field" style={{ flexDirection: "row", gap: space[2], alignItems: "center" }}>
        <MetaTag field icon="tag" label="VIP" menu />
        <MetaTag field icon="tag" label="VIP" />
      </View>
      {/* #5105: a second contact person in the client's «⌄» — no initials circle; «＋ Добавить» ends the group */}
      <ListGroup testID="showcase-client-person">
        <GroupRow compact wrap title="Alexandria Montgomery-Whitfield" lines={[{ text: `${t("person.role.spouse")} · (626) 555-0144`, wrap: true }]} actions={[{ icon: "phone", a11y: t("client.call"), testID: "showcase-client-person-call", onPress: said(t("client.call")) }]} />
        <GroupRow compact lead={{ icon: "plus" }} title={t("c5105.add")} onPress={said(t("c5105.add"))} />
      </ListGroup>
      {/* #5105: the client's money card — two quiet lines at the figure's right */}
      <HeadSummary testID="showcase-head-summary-aside" open={{ onPress: () => {}, testID: "showcase-head-summary-open" }} label={t("c5105.left")} figure="$3,078" aside={[t("c5105.estimate", { sum: "$3,420" }), t("c5105.paid", { sum: "$342" })]} />
      {/* #5105: the detailed row of a visit — the description and the address wrap, never cut */}
      <ListGroup separate testID="showcase-row-detailed">
        <GroupRow
          lead={{ icon: "calendar" }}
          title="Выезд · вт, 22 дек."
          subtitle="8:30 AM–12:30 PM · Alex Petrov"
          subtitleLines={2}
          lines={[{ text: "Bathroom remodel: vanity, toilet, tile", wrap: true }, { text: "12345 West Sunset Boulevard, Los Angeles", wrap: true }]}
          extraStatus={{ status: "warn", label: t("late.notLeft") }}
          chevron
          onPress={said("Выезд")}
        />
      </ListGroup>
      {/* #5093: what it is — a line of its own over the money line */}
      <HeadSummary
        testID="showcase-head-summary-about"
        label={t("chg.estimatePlus")}
        figure="$3,300"
        about="vanity, toilet, tile"
        note={[`${t("cl6.money.paid")}\u00a0$3,000`, `${t("c5093.issued")}\u00a0+$500`, `${t("w2b.client.left")}\u00a0$800`].join(" · ")}
      />
      {/* #4093 п.б: a step that cannot be done yet stands greyed, the reason under the pair; no step left — the PDF the whole width */}
      <HeadSummary
        testID="showcase-head-summary-why"
        label={t("ue.total")}
        figure="$772.36"
        main={{ label: t("proto.est.second.signHere"), outline: true, disabled: true, onPress: () => {}, testID: "showcase-head-why-main" }}
        reason={t("est.signOnSite.afterSend")}
        // #4259: the margin — a line of the summary; not counted — warn words and «›» to the lines without a cost
        row={{ label: t("est5516.noCost", { n: 4 }), tone: "warn", onPress: said(t("est5516.noCost", { n: 4 })), testID: "showcase-head-margin" }}
        square={{ icon: "doc", glyph: "PDF", a11y: t("pdf4093.open"), onPress: said(t("pdf4093.open")), testID: "showcase-head-why-pdf" }}
      />
      <HeadSummary testID="showcase-head-summary-done" label={t("ue.total")} figure="$772.36" square={{ icon: "doc", glyph: "PDF", a11y: t("pdf4093.open"), onPress: said(t("pdf4093.open")), testID: "showcase-head-done-pdf" }} />
      {/* #4015 PR 7б: without a sum — the step alone, no card (the technician on a job) */}
      <HeadSummary testID="showcase-head-summary-bare" main={{ label: t("proto.visit.arrive"), onPress: said(t("proto.visit.arrive")), testID: "showcase-head-bare-main" }} />
      {/* the visit: «Фото до» left, the outline step right (two equals), the notes square at the end; and a step not yet possible */}
      <HeadSummary
        testID="showcase-head-summary-visit"
        pairTestID="showcase-head-visit-pair"
        second={{ label: t("visit.photosBefore"), onPress: said(t("visit.photosBefore")), testID: "showcase-head-visit-second" }}
        main={{ label: t("proto.visit.start"), outline: true, onPress: said(t("proto.visit.start")), testID: "showcase-head-visit-main" }}
        square={{ icon: "note", a11y: t("px2.cv.notes"), onPress: said(t("px2.cv.notes")), testID: "showcase-head-visit-notes" }}
      />
      <HeadSummary testID="showcase-head-summary-off" main={{ label: t("proto.visit.sign"), disabled: true, onPress: () => {}, testID: "showcase-head-off-main" }} />
      <SectionTitle title={t("ds.proto.w3")} />
      <AccessNote testID="showcase-access" label={t("ds.proto.access")} text={t("ds.proto.accessText")} code="#4471" codeWord={t("ds.proto.code")} />
      <AccessNote testID="showcase-access-locked" label={t("ds.proto.access")} text={t("ds.proto.accessText")} code="#4471" codeWord={t("ds.proto.code")} locked={t("ds.proto.codeLocked")} pinned={t("ds.proto.pinnedNote")} />
      <View style={{ gap: space[2] }}>
        <ViewSteps testID="showcase-steps" items={steps} value={step < steps.length ? steps[step]!.key : "done"} label={t("ds.proto.steps")} />
        <Button testID="showcase-steps-next" variant="secondary" size="sm" label={t("ds.proto.stNext")} onPress={() => setStep((n) => (n + 1) % (steps.length + 1))} />
      </View>
      <IconRow testID="showcase-icon-row-long" actions={longRow} />
      <SummaryLine
        testID="showcase-summary-line"
        items={[
          { label: t("ds.proto.jobs"), value: "3", onPress: said(t("ds.proto.jobs")), testID: "showcase-sum-jobs" },
          { label: t("ds.proto.debt"), value: "$1,840.00", status: "bad", testID: "showcase-sum-debt" },
          { label: t("ds.proto.lastVisit"), value: "Nov 12", testID: "showcase-sum-visit" },
        ]}
      />
      {/* #3124 В1, DS §8.15: «Линия шагов» — passed (✓), the current one in its card, the next ones hollow, «＋ Шаг» */}
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("line.steps")}</T>
        <StepLine
          testID="showcase-step-line"
          label={t("line.steps")}
          items={[
            { key: "e", title: t("line.kind.estimate"), sub: "Nov 12", value: "$3,420.00", state: "done", status: { status: "ok", label: t("line.done") }, onPress: said(t("line.kind.estimate")) },
            { key: "d", title: t("line.kind.deposit"), sub: "Nov 13", value: "$342.00", state: "done", status: { status: "ok", label: t("line.done") }, onPress: said(t("line.kind.deposit")) },
            { key: "p", title: t("line.kind.progress"), sub: "Nov 25", value: "$1,000.00", state: "current", status: { status: "info", label: t("line.now") }, onPress: said(t("line.kind.progress")), testID: "showcase-step-current" },
            { key: "v", title: t("line.kind.visit"), sub: "Nov 20", state: "todo" },
            { key: "f", title: t("line.kind.final"), value: "$2,078.00", state: "todo" },
          ]}
          add={{ label: t("line.add"), items: [{ key: "visit", label: t("line.kind.visit"), icon: "calendar" }, { key: "expense", label: t("line.kind.expense"), icon: "dollar" }], onSelect: (k) => said(k)(), testID: "showcase-step-add" }}
        />
      </View>
      {/* Д-факты-2 (#2993): the money total over «Счета» — a part that narrows the list, chosen = the «Заливка» surf2; press — on/off */}
      <SummaryLine
        testID="showcase-summary-filter"
        items={[
          { label: t("proto.money.tile.waiting"), value: "$960.00", onPress: () => setSumOn((x) => (x === "w" ? "" : "w")), selected: sumOn === "w", testID: "showcase-sum-waiting" },
          { label: t("proto.money.tile.overdue"), value: "$1,840.00", status: "bad", onPress: () => setSumOn((x) => (x === "o" ? "" : "o")), selected: sumOn === "o", testID: "showcase-sum-overdue" },
        ]}
      />
      <Collapsible testID="showcase-collapsible" title={t("ds.proto.details")}>
        <T v="body">{t("ds.proto.detailsText")}</T>
      </Collapsible>
      <Collapsible testID="showcase-collapsible-count" title={t("ds.proto.done")} count={2} defaultOpen>
        <T v="body" tone="mut">{t("ds.proto.detailsText")}</T>
      </Collapsible>
      {/* #5146: the heading says a loss — the tone's icon and colour */}
      <Collapsible testID="showcase-collapsible-bad" tone="bad" title={t("est5146.pf.loss", { v: "−$200.00 (−20%)" })}>
        <T v="body">{t("ds.proto.detailsText")}</T>
      </Collapsible>
      {/* #5516: the sum of what is inside stands at the heading's right */}
      <Collapsible testID="showcase-collapsible-value" title={t("est.tot.cost")} value="−$956.00">
        <T v="body">{t("ds.proto.detailsText")}</T>
      </Collapsible>
      {/* #4022: the picture at the heading's right (a page of the drawing in an estimate), 64 × 40; the tap opens the part */}
      <Collapsible
        testID="showcase-collapsible-preview"
        title={t("ds.proto.details")}
        preview={
          <View style={{ flex: 1, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
            <Icon name="measure" s={size.iconSm} color={c.mut} />
          </View>
        }
      >
        <T v="body">{t("ds.proto.detailsText")}</T>
      </Collapsible>
      <Card>
        <View style={{ gap: space[2] }}>
          <T v="heading">{t("ds.proto.top")}</T>
          <MainStep placement="top" main={{ label: `${t("ds.proto.issue")} · $3,078.00`, onPress: said(t("ds.proto.issue")), reason: t("ds.proto.issueReason"), testID: "showcase-main-top" }} />
        </View>
      </Card>
      {/* #3348 (founder 02.12: «давай на всю длину и подсказку над ней»): the editor's bar — the hint over the button, the button across */}
      <View style={{ gap: space[2] }} testID="showcase-bar-hint">
        <T v="heading">{t("ds.proto.barHint")}</T>
        <MainStep placement="bar" main={{ label: t("ds.tpl.save"), onPress: said(t("ds.tpl.saveReason")), reason: t("ds.tpl.saveReason"), testID: "showcase-main-hint" }} />
        {/* #3878 (DS Б1 «Клавиатура»): «what will happen» (`note`) steps aside while the keyboard is up; «why early» (above) stays */}
        <MainStep placement="bar" main={{ label: t("ds.tpl.save"), onPress: said(t("ds.tpl.save")), reason: t("ds.proto.barNote"), note: true, testID: "showcase-main-note" }} />
        <T v="caption" tone="mut">
          {t("ds.proto.barHintKb")}
        </T>
        <TextField type="text" value={kbDemo} onChangeText={setKbDemo} label={t("ds.proto.barHintKbField")} placeholder={t("ds.proto.barHintKbField")} testID="showcase-bar-hint-field" />
      </View>
      <View style={{ gap: space[2] }} testID="showcase-bar-plain">
        <T v="heading">{t("ds.proto.barPlain")}</T>
        <MainStep placement="bar" main={{ label: t("ds.tpl.save"), onPress: said(t("ds.tpl.save")), testID: "showcase-main-plain" }} />
      </View>
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("ds.proto.pair")}</T>
        <MainStep
          placement="bar"
          main={{ label: t("ds.proto.sendEst"), onPress: said(t("ds.proto.sendEst")), reason: t("ds.proto.issueReason"), testID: "showcase-main-pair" }}
          second={{ label: t("ds.proto.newEst"), onPress: said(t("ds.proto.newEst")), testID: "showcase-main-second" }}
        />
      </View>
      {/* #2381: the editor's bar with edits — «Итого» on the left, «Отменить» (ghost) before «Готово» */}
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("k1.unsaved")}</T>
        <MainStep
          placement="bar"
          main={{ label: t("proto.est.done"), onPress: said(t("proto.est.done")), testID: "showcase-main-done" }}
          total={{ label: t("ue.total"), value: "$772.36", testID: "showcase-main-total", compact: true }}
          aside={{ label: t("k1.cancel"), onPress: said(t("k1.cancel")), testID: "showcase-main-aside" }}
        />
      </View>
      {/* #2935 (founder 27.11, «как у Джобер»): the estimate editor's bar — «Итого» on the left, «Готово» (unfilled) before «Отправить» */}
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("ds.proto.sendBar")}</T>
        <MainStep
          placement="bar"
          main={{ label: t("est.bar.send"), onPress: said(t("est.bar.send")), testID: "showcase-main-send" }}
          total={{ label: t("ue.total"), value: "$772.36", testID: "showcase-main-send-total", compact: true }}
          aside={{ label: t("proto.est.done"), onPress: said(t("proto.est.done")), outline: true, testID: "showcase-main-send-done" }}
          above={<Banner tone="warn" compact title={`${t("est5146.noPrice", { n: 1 })} · ${t("est5146.noCost", { n: 2 })}`} facts={[t("est5146.noPrice", { n: 1 }), t("est5146.noCostAfter", { n: 2 })]} action={{ label: t("est.np.action"), onPress: said(t("est.np.action")) }} />}
        />
        {/* review 27.11: a sent one — «Отправить изменения»; «Итого · налог» on the caption line; no room beside the buttons — the total's own line */}
        <MainStep
          placement="bar"
          main={{ label: t("r1.est.sendChanges"), onPress: said(t("r1.est.sendChanges")), testID: "showcase-main-resend" }}
          total={{ label: t("ue.total"), value: "$123,456.78", sub: t("px3.est.tax", { sum: "$9,144.95" }), testID: "showcase-main-resend-total", compact: true }}
          aside={{ label: t("proto.est.done"), onPress: said(t("proto.est.done")), outline: true, testID: "showcase-main-resend-done" }}
        />
        {/* #5571: a technician's draft — the office sends: the words in the button's place */}
        <MainStep placement="bar" main={null} words={t("est2.bar.officeSends")} testIDBase="showcase-main-words" total={{ label: t("ue.total"), value: "$772.36", testID: "showcase-main-words-total", compact: true }} />
      </View>
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("ds.proto.outline")}</T>
        <MainStep placement="bar" main={{ label: t("ds.proto.restore"), onPress: said(t("ds.proto.restore")), outline: true, testID: "showcase-main-outline" }} />
      </View>
      <View style={{ gap: space[2] }}>
        <T v="heading">{t("ds.proto.totalBar")}</T>
        <MainStep
          placement="bar"
          main={{ label: t("ds.proto.ready"), onPress: said(t("ds.proto.ready")), testID: "showcase-main-total" }}
          total={{ label: t("ds.proto.total"), value: "$772.40", open: totalOpen, onPress: () => setTotalOpen((o) => !o), testID: "showcase-main-total-sum" }}
        />
      </View>
    </View>
    {/* the five screen templates (ui/templates/*) — on the same screen «Детали экранов» */}
    <SectionTitle title={t("ds.sec.protoTemplates")} />
    <PartsTemplates />
    </>
  );
}
