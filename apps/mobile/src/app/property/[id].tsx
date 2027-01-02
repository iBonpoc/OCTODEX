/**
 * Property card (docs/specs/13-app-structure.md §3.3 «Объект», wave 4a-2): lives only inside its client («‹ Client»).
 * The one header «Объект | 1420 Oak Grove Ave / Pasadena, CA 91103» (DS §12.12 «Объект»: the address once, never cut to «1420 Oak
 * Grov…» as a 30 title; the client is «‹» — not a second line under it, #2350); the card: label and kind, «✎», Маршрут · Клиент tiles;
 * «Записать на оценку» (the card's step, #1474), «＋ Смета»; «now at this property»; access notes and
 * the gate code (a tech sees it only on the visit day and the day before). Below — rows with counters, each opens its
 * list at /property/<id>?s=<row>: people of the property, leads, jobs, estimates, invoices, visits, tasks, notes, files, history.
 */
import { estimateSum } from "@/features/estimate/sumText";
import { NO_MONEY, isForeign } from "@/features/foreignDeal";
import { hasAddress } from "@/features/addressLine";
import { scheduleSettingsOf } from "@/features/scheduleSettings";
import { OBJECT_ICON, OBJECT_WORD, objectTitle } from "@/features/objectRow";
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { canSeeGateCode, canSeeProperty, propertyMapQuery, propertyHead, propertyNow, propertyTitle } from "@/features/properties";
import { isPropertyRow, propertyCounts, propertyRecords, propertyRowsFor, type PropertyRow } from "@/features/propertyRows";
import { PropertySection, propertyRowLabel, RowCount } from "@/features/client/PropertySections";
import { AccessSheet, PropertySheet } from "@/features/client/PropertySheets";
import { jobStatusView } from "@/features/jobs";
import { canServe, visibleClients } from "@/features/clients";
import { ActionRow } from "@/ui/multiValueField";
import { ContactRow } from "@/ui/contactRow";
import { ObjectScreen } from "@/ui/templates";
import type { IconAction } from "@/ui/templates";
import type { IconRowItem } from "@/ui/iconRow";
import { useDevice } from "@/theme/ThemeProvider";
import { Icon, T, type IconKey } from "@/ui/primitives";
import { Card, Empty, ListRow, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { CardGrid, ListCard } from "@/ui/listCard";
import { estView } from "@/features/boards";
import { space } from "@octo/design-tokens";
import { useToast } from "@/ui/overlays";
import { VisitFormSheet } from "@/features/VisitForm";
import { ModulePlaces } from "@/modules/ModulePlaces";
import { uid } from "@/features/estimateDoc";

const ROW_ICON: Record<PropertyRow, IconKey> = {
  people: "users",
  leads: "inbox",
  jobs: "wrench",
  estimates: "invoice",
  invoices: "wallet",
  visits: "calendar",
  tasks: "check",
  notes: "note",
  files: "image",
  history: "clock",
};

export default function PropertyScreen() {
  const { id, s: sec } = useLocalSearchParams<{ id: string; s?: string }>();
  const store = useStore();
  const { db, role } = store;
  const { t, tn, money, moneyWhole, day, time } = useI18n();
  const help = useHelp("property");
  const [sheet, setSheet] = useState<"edit" | "access" | null>(null);
  const [inspect, setInspect] = useState(false);
  const toast = useToast();
  const { wide } = useDevice();
  const p = db.properties.find((x) => x.id === id);
  const back = () => (router.canGoBack() ? router.back() : router.replace(p ? (sec ? `/property/${p.id}` : `/client/${p.customerId}`) : "/clients"));
  if (!p)
    return (
      <Screen title={t("prop.card")} back={back}>
        <Empty icon="home2" title={t("client.empty.properties")} />
      </Screen>
    );
  // #2016: a property of a client this role does not see is closed (the tech: also his own inspection's address)
  if (!canSeeProperty(db, role, p, visibleClients))
    return (
      <Screen title={t("prop.card")} back={back}>
        <View testID="property-no-access">
          <Empty icon="home2" title={t("propGuard.noAccess")} />
        </View>
      </Screen>
    );
  const c = db.customers.find((x) => x.id === p.customerId);
  const office = role !== "tech";
  // #5331: no address — adding it is the card's step (rule 34: one place; no «Изменить» beside it, no visit to nowhere)
  const noAddress = !hasAddress({ address: p.address, city: p.place ? p.place.city : p.city, zip: p.place?.zip });
  // «не обслуживаем»: nothing new for this property — no «＋», no inspection (S4 / S5 / S17, Customer §5)
  const servable = canServe(db, p.customerId);
  const rows = propertyRowsFor(role);
  // from 820 the list's «＋» stands in the header on the right, not over the grid (DS §12.2, #1664); an empty list keeps its own
  const listAdd: IconAction[] | undefined =
    wide && (sec === "jobs" || sec === "estimates") && propertyRecords(db, p, role)[sec].length && office && servable
      ? [{ icon: "plus", a11y: t(sec === "jobs" ? "path.jobNew" : "path.estimateNew"), testID: `property-section-new-${sec === "jobs" ? "job" : "estimate"}`, onPress: () => router.push((sec === "jobs" ? `/job/new?customerId=${p.customerId}&propertyId=${p.id}` : `/estimate/new?customerId=${p.customerId}&propertyId=${p.id}`) as never) }]
      : undefined;
  // a row's own list: the same address with ?s=<row>
  if (isPropertyRow(sec) && rows.includes(sec))
    return (
      <Screen title={t(propertyRowLabel(sec))} subtitle={propertyTitle(p) || t("lead.noAddress")} back={back} headerIcons={listAdd}>
        <PropertySection p={p} s={sec} />
      </Screen>
    );
  const r = propertyRecords(db, p, role);
  const counts = propertyCounts(r);
  const now = propertyNow(db, p.id);
  const gateOk = canSeeGateCode(db, role, p.id);
  const open = (k: typeof sheet) => setSheet(k);
  const overview = (
    <>
      {office && servable ? (
        <VisitFormSheet
          visible={inspect}
          onClose={() => setInspect(false)}
          title={t("lead.next.book")}
          saveLabel={t("lead.next.book")}
          init={{ durationMin: scheduleSettingsOf(db.company).inspectionMin, propertyId: p.id }}
          onSave={(v) => {
            const visitId = uid();
            const r = store.addInspection(p.id, { ...v, visitId });
            toast.show(t("vf.inspectionSaved", { date: day(v.start), time: time(v.start) }), r.undo);
            return visitId;
          }}
        />
      ) : null}

      <SectionTitle title={t("prop.now")} />
      {now.estimates.length || now.jobs.length || now.nextVisit ? (
        <>
          {/* the next visit is one hint, not a list (06 «10а, остаток» п.6): Card + ListRow */}
          {now.nextVisit ? (
            <Card style={{ paddingVertical: space[1] }}>
              <ListRow
                title={`${day(now.nextVisit.start)} · ${time(now.nextVisit.start)}`}
                subtitle={t("prop.nextVisit")}
                left={<Icon name="calendar" />}
                onPress={() => router.push(`/visit/${now.nextVisit!.id}`)}
              />
            </Card>
          ) : null}
          {/* open jobs and estimates of the property: related objects → compact list cards */}
          {now.jobs.length || now.estimates.length ? (
            <CardGrid>
              {[
                ...now.jobs.map((j) => (
                  <ListCard
                    key={j.id}
                    density="compact"
                    testID={`property-now-job-${j.id}`}
                    lead={{ kind: "icon", icon: OBJECT_ICON.job }}
                    title={objectTitle("job", t(OBJECT_WORD.job), j.number)}
                    when={j.title || undefined}
                    status={{ tone: jobStatusView[j.status].status, label: t(jobStatusView[j.status].label) }}
                    onPress={() => router.push(`/job/${j.id}`)}
                  />
                )),
                ...now.estimates.map((e) => (
                  <ListCard
                    key={e.id}
                    density="compact"
                    testID={`property-now-estimate-${e.id}`}
                    lead={{ kind: "icon", icon: OBJECT_ICON.estimate }}
                    title={objectTitle("estimate", t(OBJECT_WORD.estimate), e.number)}
                    when={e.title || undefined}
                    value={office ? (isForeign(e) ? NO_MONEY : estimateSum(e, moneyWhole, t)) : undefined}
                    status={{ tone: estView(e).s, label: t(estView(e).l), draft: estView(e).d }}
                    onPress={() => router.push(`/estimate/${e.id}`)}
                  />
                )),
              ]}
            </CardGrid>
          ) : null}
        </>
      ) : (
        <T v="caption" tone="mut">
          {t("prop.nothingNow")}
        </T>
      )}

      {/* creating is not in the actions row (§12.2а: it opens what exists): its own rows, rule 34 */}
      {office && servable ? (
        <View testID="prop-add">
          <ActionRow testID="prop-new-estimate" icon="estimate" label={t("path.estimateNew")} onPress={() => router.push(`/estimate/new?customerId=${p.customerId}&propertyId=${p.id}` as never)} />
          <ActionRow testID="prop-new-job" icon="wrench" label={t("path.jobNew")} onPress={() => router.push(`/job/new?customerId=${p.customerId}&propertyId=${p.id}` as never)} />
        </View>
      ) : null}

      <SectionTitle title={t("prop.access")} />
      {/* rule 33: an empty card says what to do and has the button right here (the office); «Код доступа» is also in «⋯» */}
      {office && !p.accessNotes && !p.gateCode && gateOk ? (
        <Card>
          <ActionRow testID="prop-add-access" icon="plusCircle" label={t("prop.addAccess")} hint={t("prop.noAccess")} onPress={() => open("access")} />
        </Card>
      ) : (
        <Card>
          <T v="body" tone={p.accessNotes ? undefined : "mut"}>
            {p.accessNotes || t("prop.noAccess")}
          </T>
          <RowView>
            <Icon name="home2" />
            {gateOk ? (
              <T v="body" w="semibold">
                {p.gateCode ? `${t("prop.gate")}: ${p.gateCode}` : t("prop.noGate")}
              </T>
            ) : (
              <T v="caption" tone="mut">
                {t("prop.gateHidden")}
              </T>
            )}
          </RowView>
        </Card>
      )}

      {/* add-on modules' place (docs/specs/33 П15): nothing unless a module is switched on */}
      <ModulePlaces place="property" ctx={{ customerId: p.customerId, propertyId: p.id, leadIds: db.leads.filter((l) => l.propertyId === p.id).map((l) => l.id) }} />

      {/* rows with counters (13 §3.3): details of this one property, each opens its own list */}
      <View testID="property-rows">
        <Card>
          {rows.map((row) => {
            const n = counts[row];
            return (
              <ListRow
                key={row}
                title={t(propertyRowLabel(row))}
                left={<Icon name={ROW_ICON[row]} />}
                right={n !== undefined ? <RowCount n={n} /> : undefined}
                onPress={() => router.push(`/property/${p.id}?s=${row}`)}
              />
            );
          })}
        </Card>
      </View>
    </>
  );

  // rule 34 + DS §12.2а: «Изменить» first, then what opens the existing (works, estimates); the client — in the contact row; creating —
  // its own rows in the body (an address has no «＋», п.10); «Код доступа» — rare, in «⋯»
  const actions: IconRowItem[] | undefined = office
    ? [
        ...(noAddress ? [] : [{ icon: "pencil" as const, a11y: t("prop.card"), label: t("common.edit"), testID: "prop-edit", onPress: () => open("edit") }]),
        { icon: "wrench", a11y: t(propertyRowLabel("jobs")), label: t(propertyRowLabel("jobs")), testID: "prop-jobs", onPress: () => router.push(`/property/${p.id}?s=jobs`) },
        { icon: "invoice", a11y: t(propertyRowLabel("estimates")), label: t(propertyRowLabel("estimates")), testID: "prop-estimates", onPress: () => router.push(`/property/${p.id}?s=estimates`) },
      ]
    : undefined;
  const contact = c ? (
    <ContactRow
      testID="prop-contact"
      title={c.name}
      initials={c.name.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "#"}
      kind="person"
      contact={{ phone: c.phone || undefined, addr: propertyMapQuery(p) || undefined }}
      onOpen={() => router.push(`/client/${c.id}`)}
    />
  ) : undefined;
  const kindLine = [p.label, p.kind ? t(`prop.kind.${p.kind}` as DictKey) : undefined, p.stories ? tn("ov3068.stories", p.stories, { n: p.stories }) : undefined];
  return (
    <ObjectScreen
      testID="property-screen"
      help={help}
      back={back}
      // DS §12.13 «Шапка» (#2841, ревью design/crm): the object is named by its street, one line fitted like any title; the city,
      // state and zip — a whole line under it (no column right of the rule, no «…»)
      header={{
        testID: "prop-head",
        title: propertyHead(p).title || t("lead.noAddress"),
        record: "Объект",
        labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (k) => t("ds.proto.moreN", { n: k }) },
      }}
      subtitle={[propertyHead(p).subtitle, ...kindLine].filter(Boolean).join(" · ")}
      actions={actions?.filter((a) => a.testID !== "prop-edit")}
      edit={office ? { icon: "pencil", a11y: t("common.edit"), onPress: () => open("edit"), testID: "prop-edit" } : undefined}
      contact={contact}
      // the card's step: an inspection without a lead (docs/specs/03 §5.1); the office only, never for «не обслуживаем» (#1474)
      main={
        office && noAddress
          ? { label: t("card.bar.addAddress"), icon: "plusCircle", onPress: () => open("edit"), testID: "prop-add-address" }
          : office && servable
            ? { label: t("lead.next.book"), icon: "calendar", onPress: () => setInspect(true), testID: "prop-main" }
            : undefined
      }
      sections={[]}
      section=""
      onSection={() => {}}
      sectionsLabel={t("prop.card")}
      more={office ? [{ key: "access", label: t("prop.access"), icon: "home2", testID: "prop-act-access" }] : []}
      onMore={(k) => {
        if (k === "access") open("access");
      }}
    >
      {overview}

      <PropertySheet value={sheet === "edit" ? p : null} onClose={() => setSheet(null)} />
      <AccessSheet value={sheet === "access" ? p : null} onClose={() => setSheet(null)} />
    </ObjectScreen>
  );
}
