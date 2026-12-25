/**
 * «Лист для бригады» (#5173, docs/specs/91; the founder approved the look 24.12): one screen for whoever goes to the job — whom to call and
 * where, how to get in, the notes, the plan of the house in whole feet, what comes off, what goes up, what to take along, what to do before
 * leaving. Opens from the job («＋» → «Лист для бригады») and from its visit. Common parts only; no money anywhere; works offline.
 * /module/gutters/crew?job=<id>[&visit=<id>]
 */
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { layout, space } from "@octo/design-tokens";
import { companyForPortal } from "@/cloud/portal";
import { APP_NAME } from "@/config/product";
import { usePersistentState } from "@/data/persist";
import { useStore } from "@/data/store";
import { docDay, docTime } from "@/features/docPdf";
import { OwnSheet } from "@/features/DocPagesView";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { initialsOf } from "@/features/invoice/moneySummary";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { moduleHref } from "@/modules/registry";
import { useTheme } from "@/theme/ThemeProvider";
import { AccessNote } from "@/ui/accessNote";
import { Banner } from "@/ui/banner";
import { ContactRow } from "@/ui/contactRow";
import { Button, IconButton } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { FullscreenOverlay, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Empty, RowView, Screen } from "@/ui/surfaces";
import { CREW_MARKS_KEY, marksOf, validMarks, withMark, type CrewMarks } from "./crewMarks";
import { crewSheetHtml, crewSheetName } from "./crewPdf";
import { crewCardPlan, crewPlan, type CrewPlan } from "./crewPlan";
import { crewSheet, type CrewHouse, type CrewRow } from "./crewSheet";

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
  const check = (id: string, name: string, value?: string, note?: string) => (
    <GroupRow
      key={id}
      testID={`crew-check-${id}`}
      lead={{ done: done.has(id), label: `${t("mod.gutters.crew.mark")}: ${name}`, testID: `crew-done-${id}`, onToggle: (on) => setMarks((m) => withMark(m, jobId, id, on)) }}
      title={name}
      subtitle={note}
      value={value}
      wrap
    />
  );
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
      {x.houses.length ? (
        <Banner tone="info" title={t("mod.gutters.crew.about")} hint={t("mod.gutters.crew.aboutHint")} testID="crew-about" />
      ) : (
        <Empty
          icon="ruler"
          title={t("mod.gutters.crew.noPlan")}
          hint={t("mod.gutters.crew.noPlanHint")}
          testID="crew-no-plan"
          action={job?.propertyId ? <Button testID="crew-measure" label={t("mod.gutters.measure")} icon="measure" size="phone" onPress={() => router.push(`${moduleHref("gutters", "draw")}?property=${encodeURIComponent(job.propertyId)}` as Href)} /> : undefined}
        />
      )}
      {x.houses.map((o) => <House key={o.id} o={o} />)}
      {x.take.map((g) => (
        <ListGroup key={g.key} title={g.title} testID={`crew-take-${g.key}`}>
          {g.rows.map((r) => check(r.id, r.title, r.value, r.note))}
        </ListGroup>
      ))}
      <ListGroup title={t("mod.gutters.crew.leave")} testID="crew-leave">
        {check("leave-photo", t("mod.gutters.crew.leave.photo"))}
        {check("leave-rest", t("mod.gutters.crew.leave.rest"))}
      </ListGroup>
    </Screen>
  );
}

const Rows = ({ title, rows, testID }: { title: string; rows: CrewRow[]; testID: string }) =>
  rows.length ? (
    <ListGroup title={title} testID={testID} inset={space[4]}>
      {rows.map((r) => <GroupRow key={r.id} testID={`${testID}-${r.id}`} title={r.mark} wrap lines={[{ text: r.text, wrap: true }]} value={r.value} />)}
    </ListGroup>
  ) : null;

/** one drawing: its plan in a card and over the whole screen, what comes off, what goes up */
function House({ o }: { o: CrewHouse }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const top = useSafeAreaInsets().top;
  const [w, setW] = useState(0);
  const [full, setFull] = useState(false);
  const [fw, setFw] = useState(0);
  // a wide window gives the plan no more than a column of the sheet: its words keep the size of the screen's text
  const card = useMemo(() => (w ? crewCardPlan(o.drawing, Math.min(w, layout.formMax), layout.formMax / 2, w < layout.formMax) : null), [o.drawing, w]);
  const big = useMemo(() => (full && fw ? crewPlan(o.drawing, { w: Math.min(fw, layout.contentMax), lengths: true, tall: fw < layout.formMax }) : null), [o.drawing, full, fw]);
  const said = `${t("mod.gutters.drawing")}. ${o.legend}`;
  const lost = (p: CrewPlan) => (p.noRoom.length ? <T v="caption" tone="mut">{t("mod.gutters.crew.noRoom", { list: p.noRoom.map((r) => `№\u00a0${r.n} ≈${r.ft}′`).join(", ") })}</T> : null);
  return (
    <View style={{ gap: space[4] }}>
      {o.label ? <T v="heading">{o.label}</T> : null}
      <Card>
        <View testID="crew-plan" style={{ alignItems: "center" }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
          {card ? <View style={{ width: Math.min(w, layout.formMax) }}><OwnSheet sheet={card.plan} label={said} testID={card.lengths ? "crew-plan-lengths" : "crew-plan-numbers"} /></View> : null}
        </View>
        <T v="caption" tone="mut">{o.legend}</T>
        {card?.lengths ? lost(card.plan) : null}
        <RowView>
          <Button testID="crew-plan-full" label={t("mod.gutters.crew.full")} icon="expand" variant="secondary" size="phone" onPress={() => setFull(true)} />
        </RowView>
      </Card>
      <FullscreenOverlay visible={full} onClose={() => setFull(false)} testID="crew-plan-view">
        <View style={{ flex: 1, backgroundColor: c.surf, paddingTop: top + space[2] }} onLayout={(e) => setFw(Math.round(e.nativeEvent.layout.width))}>
          <RowView style={{ paddingHorizontal: space[4], justifyContent: "space-between" }}>
            <IconButton testID="crew-plan-close" icon="close" label={t("common.close")} onPress={() => setFull(false)} />
            <T v="heading">{t("mod.gutters.crew.fullTitle")}</T>
            <View style={{ width: space[8] }} />
          </RowView>
          <ScrollView contentContainerStyle={{ alignItems: "center", paddingVertical: space[2] }}>
            {big ? <View style={{ width: Math.min(fw, layout.contentMax) }}><OwnSheet sheet={big} label={said} /></View> : null}
            {big ? <View style={{ paddingHorizontal: space[4] }}>{lost(big)}</View> : null}
          </ScrollView>
        </View>
      </FullscreenOverlay>
      <Rows title={t("mod.gutters.crew.strip")} rows={o.strip} testID="crew-strip" />
      <Rows title={t("mod.gutters.crew.put")} rows={o.put} testID="crew-put" />
    </View>
  );
}
