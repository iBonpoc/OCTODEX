/**
 * «Лист для бригады» (#5173, docs/specs/91; the founder approved the look 24.12): one screen for whoever goes to the job — whom to call and
 * where, how to get in, the notes, the plan of the house in whole feet, what comes off, what goes up, what to take along.
 * Opens from the job and from its visit («Лист для бригады» beside «Наряд»). Common parts only; no money anywhere; works offline.
 * /module/gutters/crew?job=<id>[&visit=<id>]
 */
import { useMemo, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, space } from "@octo/design-tokens";
import { companyForPortal } from "@/cloud/portal";
import { APP_NAME } from "@/config/product";
import { usePersistentState } from "@/data/persist";
import { useStore } from "@/data/store";
import { telHref } from "@/features/contactLinks";
import { docDay, docTime } from "@/features/docPdf";
import { OwnSheet } from "@/features/DocPagesView";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { initialsOf } from "@/features/invoice/moneySummary";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { useTheme } from "@/theme/ThemeProvider";
import { AccessNote } from "@/ui/accessNote";
import { Banner } from "@/ui/banner";
import { ContactRow } from "@/ui/contactRow";
import { Button, IconButton } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { FullscreenOverlay, useToast } from "@/ui/overlays";
import { Press, T } from "@/ui/primitives";
import { Card, Empty, RowView, Screen } from "@/ui/surfaces";
import { CREW_MARKS_KEY, markKey, marksOf, validMarks, withMark, type CrewMarks } from "./crewMarks";
import { crewSheetHtml, crewSheetName } from "./crewPdf";
import { crewCardPlan, crewPlan, type CrewPlan } from "./crewPlan";
import { crewSheet, lengthNote, type CrewHouse, type CrewRow, type TakeRow } from "./crewSheet";

export default function CrewScreen() {
  const store = useStore();
  const { db, role, mode } = store;
  const { t, lang } = useI18n();
  const toast = useToast();
  const params = useLocalSearchParams<{ job?: string; visit?: string }>();
  const jobId = typeof params.job === "string" ? params.job : "";
  const who = useMemo(() => ({ role, mode, me: db.me, ...(typeof params.visit === "string" ? { visitId: params.visit } : {}) }), [role, mode, db.me, params.visit]);
  const x = useMemo(() => crewSheet(db, jobId, who, t), [db, jobId, who, t]);
  const [marks, setMarks] = usePersistentState<CrewMarks>(CREW_MARKS_KEY, [], { validate: validMarks });
  const done = marksOf(marks, jobId);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const title = t("mod.gutters.crew.title");

  if (!x)
    return (
      <Screen title={title} back={back} help={{ body: t("mod.gutters.crew.help"), to: { href: "/jobs" as Href, label: t("helpscr.to.jobs") } }}>
        <Empty icon="note" title={t("mod.gutters.crew.gone")} hint={t("mod.gutters.crew.goneHint")} testID="crew-gone" action={<Button testID="crew-gone-jobs" label={t("helpscr.to.jobs")} variant="secondary" size="phone" onPress={() => router.replace("/jobs")} />} />
      </Screen>
    );

  const h = x.head;
  const when = h.when ? [docDay(h.when.start), h.when.allDay ? "" : docTime(h.when.start)].filter(Boolean).join(", ") : t("doc.wo.notScheduled");
  const job = db.jobs.find((j) => j.id === jobId);
  // the paper — in the crew's language (rule 7), as the work order
  const print = () => {
    const to = h.language ?? lang;
    const paper = crewSheet(db, jobId, who, tFor(to));
    if (paper) void saveEstimatePdf(crewSheetHtml(paper, companyForPortal(db, store.companyName ?? APP_NAME), to), crewSheetName(paper, to)).catch(() => toast.show(t("err.pdfSave")));
  };
  const openJob = { label: t("mod.gutters.crew.openJob"), onPress: () => router.push(`/job/${jobId}` as Href) };
  const callOffice = h.office ? { label: t("mod.gutters.crew.callOffice"), onPress: () => void Linking.openURL(telHref(h.office) ?? "").catch(() => undefined) } : undefined;
  // whoever may change the estimate goes to it; the crew asks the office
  const settle = role === "tech" ? (callOffice ?? openJob) : job?.estimateId ? { label: t("mod.gutters.crew.openEst"), onPress: () => router.push(`/estimate/${job.estimateId}` as Href) } : openJob;
  const check = (r: TakeRow) => {
    const key = markKey(r), on = done.has(key), set = (v: boolean) => setMarks((m) => withMark(m, jobId, key, v));
    // the whole row is the circle's press: gloves
    return (
      <GroupRow
        key={r.id}
        testID={`crew-check-${r.id}`}
        lead={{ done: on, label: `${t("mod.gutters.crew.mark")}: ${r.title}`, testID: `crew-done-${r.id}`, onToggle: set }}
        title={r.title}
        subtitle={r.note}
        value={r.value}
        onPress={() => set(!on)}
        whole
      />
    );
  };
  return (
    <Screen title={title} subtitle={`${h.number ? t("mod.gutters.crew.job", { n: h.number }) : h.title} · ${when}`} back={back} help={{ body: t("mod.gutters.crew.help"), to: { href: "/jobs" as Href, label: t("helpscr.to.jobs") } }} headerIcons={x.houses.length ? [{ icon: "doc", a11y: t("pdf4093.open"), testID: "crew-pdf", onPress: print }] : undefined} testID="crew-sheet">
      <ContactRow
        testID="crew-contact"
        title={h.contact?.name ?? h.address}
        subtitle={h.contact ? h.address : undefined}
        initials={h.contact ? initialsOf(h.contact.name) : undefined}
        kind="person"
        route
        contact={{ phone: h.contact?.phone, addr: h.address || undefined }}
      />
      <AccessNote testID="crew-access" label={t("job3.access")} codeWord={t("prop.gate")} text={h.access} code={h.gate} locked={h.gateLater ? t("proto.job.gateLater") : undefined} />
      {h.notes.length ? (
        <ListGroup title={t("wo.notes")} testID="crew-notes">
          {h.notes.map((n, i) => <GroupRow key={i} title={n} wrap compact />)}
        </ListGroup>
      ) : null}
      {x.changes.length ? <Rows title={t("mod.gutters.crew.changes")} rows={x.changes} foot={x.changesAsk ? t("mod.gutters.crew.changesAsk") : undefined} testID="crew-changes" /> : null}
      {x.unsigned ? <Banner tone="info" title={t("mod.gutters.crew.unsigned")} hint={t("mod.gutters.crew.unsignedHint")} testID="crew-unsigned" /> : null}
      {x.byEstimate ? <Banner tone="warn" title={t("mod.gutters.crew.differs")} hint={t("mod.gutters.crew.differsHint")} action={settle} testID="crew-differs" /> : null}
      {x.houses.length ? (
        <Banner tone="info" title={lengthNote(t, x).title} hint={lengthNote(t, x).hint} testID="crew-about" />
      ) : (
        <Empty
          icon={x.none === "estimate" ? "lock" : "ruler"}
          title={t(x.none === "estimate" ? "mod.gutters.crew.noEst" : "mod.gutters.crew.noPlan")}
          hint={t(x.none === "estimate" ? "mod.gutters.crew.noEstHint" : "mod.gutters.crew.noPlanHint")}
          testID={x.none === "estimate" ? "crew-no-estimate" : "crew-no-plan"}
          action={<Button testID="crew-none-act" label={(x.none === "estimate" ? (callOffice ?? openJob) : openJob).label} variant="secondary" size="phone" onPress={(x.none === "estimate" ? (callOffice ?? openJob) : openJob).onPress} />}
        />
      )}
      {x.houses.map((o) => <House key={o.id} o={o} />)}
      {x.byEstimate ? <Rows title={t("mod.gutters.crew.byEst")} rows={x.byEstimate} testID="crew-by-estimate" /> : null}
      <Rows title={t("mod.gutters.crew.also")} rows={x.also} testID="crew-also" />
      {x.take.map((g) => (
        <ListGroup key={g.key} title={g.title} testID={`crew-take-${g.key}`}>
          {g.rows.map(check)}
        </ListGroup>
      ))}
    </Screen>
  );
}

const Rows = ({ title, rows, foot, testID }: { title: string; rows: CrewRow[]; /** one sentence under the rows */ foot?: string; testID: string }) =>
  rows.length ? (
    <ListGroup title={title} testID={testID} inset={space[4]}>
      {rows.map((r) => <GroupRow key={r.id} testID={`${testID}-${r.id}`} title={r.mark} whole lines={r.text ? [{ text: r.text, wrap: true }] : undefined} value={r.value} />)}
      {foot ? <GroupRow testID={`${testID}-foot`} title={foot} wrap compact /> : null}
    </ListGroup>
  ) : null;

/** over the whole screen the plan's words are this much bigger than in the card: read at arm's length */
const ZOOM = 1.3;
/** the share of the screen a wide window gives the plan: the legend stays in view under it */
const PLAN_SHARE = 0.75;

/** one drawing: its plan in a card and over the whole screen, what comes off, what goes up */
function House({ o }: { o: CrewHouse }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const [full, setFull] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // a wide window gives the plan no more than a column of the sheet: its words keep the size of the screen's text
  const card = useMemo(() => (w ? crewCardPlan(o.drawing, Math.min(w, layout.formMax), layout.formMax / 2, w < layout.formMax, o) : null), [o, w]);
  const wide = Math.min(box.w, layout.contentMax);
  const big = useMemo(() => {
    if (!full || !box.w) return null;
    // a standing screen, a phone or a tablet: a wide house is turned and takes the height
    const tall = box.h > box.w;
    return crewPlan(o.drawing, { w: wide / ZOOM, ...(tall ? {} : { maxH: (box.h * PLAN_SHARE) / ZOOM }), lengths: true, tall, most: ZOOM }, o);
  }, [o, full, box, wide]);
  const said = `${t("mod.gutters.drawing")}. ${o.legend}`;
  const lost = (p: CrewPlan) => (p.noRoom.length ? <T v="caption" tone="mut">{t("mod.gutters.crew.noRoom", { list: p.noRoom.map((r) => `№\u00a0${r.n} ≈${r.ft}′`).join(", ") })}</T> : null);
  return (
    <View style={{ gap: space[4] }}>
      {o.label ? <T v="heading">{o.label}</T> : null}
      <Card>
        <Press testID="crew-plan" onPress={() => setFull(true)} accessibilityRole="button" accessibilityLabel={`${t("mod.gutters.crew.full")}. ${o.legend}`}>
          <View style={{ alignItems: "center" }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
            {card ? <View style={{ width: Math.min(w, layout.formMax) }}><OwnSheet sheet={card.plan} label={said} testID={card.lengths ? "crew-plan-lengths" : "crew-plan-numbers"} /></View> : null}
          </View>
        </Press>
        <T v="caption" tone="mut">{o.legend}</T>
        {card?.lengths ? lost(card.plan) : null}
        <RowView>
          <Button testID="crew-plan-full" label={t("mod.gutters.crew.full")} icon="expand" variant="secondary" size="phone" onPress={() => setFull(true)} />
        </RowView>
      </Card>
      <FullscreenOverlay visible={full} onClose={() => setFull(false)} testID="crew-plan-view">
        <View style={{ flex: 1, backgroundColor: c.surf, paddingTop: inset.top + space[2] }} onLayout={(e) => setBox({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
          <RowView style={{ paddingHorizontal: space[4], justifyContent: "space-between" }}>
            <IconButton testID="crew-plan-close" icon="close" label={t("common.close")} onPress={() => setFull(false)} />
            <T v="heading">{t(o.drawing.runs.some((r) => r.byPhoto) ? "mod.gutters.crew.fullPhoto" : "mod.gutters.crew.fullTitle")}</T>
            <View style={{ width: space[8] }} />
          </RowView>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ alignItems: "center", paddingVertical: space[2] }}>
            {big ? <View style={{ width: wide }}><OwnSheet sheet={big} label={said} testID={big.turned ? "crew-full-turned" : "crew-full-plan"} /></View> : null}
          </ScrollView>
          <View testID="crew-plan-legend" style={{ paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: inset.bottom + space[4], gap: space[1] }}>
            {big ? lost(big) : null}
            <T v="caption" tone="mut">{o.legend}</T>
          </View>
        </View>
      </FullscreenOverlay>
      <Rows title={t("mod.gutters.crew.strip")} rows={o.strip} testID="crew-strip" />
      <Rows title={t("mod.gutters.crew.put")} rows={o.put} testID="crew-put" />
    </View>
  );
}
