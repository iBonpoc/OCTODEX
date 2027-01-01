import { APP_NAME } from "@/config/product";
import { isSignedEstimate } from "@/features/estimate/notesTerms";
import { PayMethodField, usePayWay } from "@/features/payments/PayMethodField";
import { seeCosts } from "./access";
import { cashOr, foreignJob, isForeign } from "./foreignDeal";
import { officeEstimate } from "./techPrices";
import { canPlan } from "@/features/schedule";
import { useHeldSheet } from "@/ui/heldSheet";
import { useCallback, useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useFocusEffect, type Href } from "expo-router";
import { useWatchEstimate } from "@/features/useWatchEstimate";
import { jobFigures, owedByJob, wholeFigures } from "@/features/client/nextStep";
import { creditAside, moneyBack } from "@/features/contractKind";
import { canSeeProfit } from "@/nav/roles";
import { rowAddress } from "@/features/recordRows";
import { isOpenVisit } from "@/features/schedule";
import { dayOffsetOf, isoDayKey } from "@/features/calendar";
import { HeadSummary } from "@/ui/headSummary";
import { haptics } from "@/ui/haptics";
import { rhythm, space, type StatusName, size } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { DB, Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { asSigned, portalFromEstimate } from "@/cloud/portal";
import { canWriteChangeOrder, hasApprovedChangeOrder } from "@/features/changeOrder/changeOrderSheetRule";
import { profitWords } from "@/features/estimate/lineProfitWords";
import { issueCount, isUniversal, mainOption, mayForce, profitView, unsummed, optionTotals, withAddons, sendIssues } from "@/features/estimateDoc";
import { canEditEstimateTemplates } from "@/features/estimateTemplate";
import { ContractStatement } from "@/features/ContractStatement";
import { canSignOnline, estimateFileName, estimateHtml, saveEstimatePdf } from "@/features/estimatePdf";
import { companyToday } from "@/features/zone";
import { offersEstimateCopy } from "@/features/signedCopyRule";
import { clientLink, copyText } from "@/features/sendEstimate";
import { canServe } from "@/features/clients";
import { estimateNotes } from "@/modules/registry";
import { Button, IconButton, StatusChip } from "@/ui/controls";
import { useRequiredForm } from "@/ui/requiredForm";
import { T } from "@/ui/primitives";
import { HelpButton, Menu, Sheet, useToast } from "@/ui/overlays";
import { Card, RowView, useFooterShown } from "@/ui/surfaces";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { cardHint, estimateMain } from "@/features/card/mainAction";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { canChangeEstimateCategory, clientWaitsForChange, draftSendKey, draftWentOut, estimateView, isEstimateEditable, sentOnceAt } from "@/features/estimateStatus";
import { ServiceCategoryRow, ServiceCategorySheet } from "@/features/ServiceCategoryPicker";
import { canCountersign, canManageLinkAs, canSeeClientLinkOf, mySignature } from "@/features/estimateSign";
import { StatusNote } from "@/ui/statusNote";
import { UnsentEdits } from "@/features/estimate/UnsentEdits";
import { joinAddress } from "@/features/addressLine";
import { DrawingPagePick } from "@/features/estimate/DrawingPagePick";
import { photosFor, usePagePhotos } from "@/features/usePagePhotos";
import { useRecountHold } from "./recountHold";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { ContactRow } from "@/ui/contactRow";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { MainStep } from "@/ui/mainStep";
import { useDevice } from "@/theme/ThemeProvider";
import { hasRelatedRows } from "@/features/relatedRows";
import { estimateSum } from "./estimate/sumText";
import { Banner } from "@/ui/banner";
import { estimateNoPrice, noPriceIds, openIds, totalShown } from "./estimate/noPrice";
import { estimateAddress } from "@/features/estimate/estimateAddress";
import { initialsOf } from "@/features/invoice/moneySummary";
import { canOpen } from "@/nav/roles";
import { ObjectScreen, type MainAction, type MoreAction } from "@/ui/templates";
import { useTrash } from "@/features/useTrash";
import { estimateRemind } from "@/features/estimateRemind";
import { leadSettingsOf } from "@/features/leadSettings";
import { mailtoHref, smsHref, telHref } from "@/features/contactLinks";
import { optionNameOf, chooseOf, SendCheck } from "@/features/estimate/send/SendCheck";
import { SendSheet } from "@/features/estimate/send/SendSheet";
import { openLine, ClientDocSheet } from "@/features/estimate/sign/ClientDocSheet";
import { OnSiteSign } from "@/features/estimate/sign/OnSiteSign";
import { CountersignCard, ReasonSheets } from "@/features/estimate/sign/CountersignCard";
import { LegacyBody } from "@/features/estimate/sign/LegacyBody";
import { SignedVisits, ApprovedCard, DeclinedCard } from "@/features/estimate/card/SignedParts";
import { ModuleNoteCard } from "@/features/estimate/card/ModuleNoteCard";
import { SaveTemplateSheet } from "@/features/estimate/card/SaveTemplateSheet";


/** under the estimate's title (its screen and the panel on 1280): «client · address, city» */
export function estimateSubtitle(db: DB, e: Estimate): string {
  const customer = db.customers.find((c) => c.id === e.customerId);
  const property = db.properties.find((p) => p.id === e.propertyId);
  return [customer?.name, joinAddress(property?.address, property?.city)].filter(Boolean).join(" · ");
}

/**
 * The estimate card's body: status, lines, send / PDF / on-site signature, deposit → job. The same body on the
 * estimate's own screen (`/estimate/<id>`) and in the panel beside the list on 1280 (`/estimates?open=<id>`,
 * docs/specs/06-list-cards.md «Панель 1280»). `openSend` — the screen's `?send=1` (the send sheet opens at once).
 */
/**
 * Where the card's actions stand (#1412, DS §7.3, §8.9, Б4): `more` — «⋯» with the other actions (the screen's header, the panel's
 * header row), `main` — the one main button, the estimate's next step (the screen's pinned bar on a phone, the top of the content
 * from 820), `body` — the rest. No frame: «⋯» and the main button in one row above the body.
 */
export type EstimateFrame = (parts: { more: ReactNode; main: ReactNode | null; mainBar: ReactNode | null; body: ReactNode }) => ReactElement;

type EstAction = "edit" | "client" | "template" | "pdf" | "revoke";

/**
 * What the estimate's screen (`EstimateObject`) and the panel beside the list on 1280 (`EstimateCardBody`) share: who may do what,
 * the PDF with its C5 check, «⋯»'s actions and the sheets they open (send, PDF check, «Сохранить как шаблон»).
 */
function useEstimateCore(e: Estimate, openSend?: boolean) {
  useWatchEstimate(e.id);
  const store = useStore();
  const { db } = store;
  const { t, tn, money: money0, day } = useI18n();
  // #4986 PR-3: another person's deal of a salesman — no sums («—», never $0), no change, send, sign, PDF or client page
  const foreign = isForeign(e);
  // #5146: the technician — an estimate the office made has no prices for him (its deposit stays: he takes it)
  const office = !foreign && officeEstimate(e, { role: store.role, me: db.me });
  const hidden = foreign || office;
  // the client's signature (or the company's) on his phone: the document with its prices, opened by its own button
  const [signOpen, setSignOpen] = useState(false);
  // (the server gives the sums of what is signed here, offline too; without them there is nothing to sign)
  const maySign = !e.pricesHidden && canCountersign(db, db.me) && (e.status === "sent" || e.status === "awaiting_countersign");
  const openSign = office && maySign && !signOpen ? { label: t(e.status === "sent" ? "chg.signTitle" : "est.countersign.sign"), onPress: () => setSignOpen(true), testID: "est-open-sign" } : undefined;
  // what is under the sum: read without prices, until the signature is opened
  const closed = hidden && !(office && maySign && signOpen);
  const money = (cents: number) => cashOr(hidden, cents, money0);
  // rule 33: what is hidden and where it is seen — the client's signature opens the sums; no right to sign — who has it; signed — the visit
  const hiddenWords = foreign
    ? t("foreign.note")
    : openSign
      ? t("techPrice.sign", { button: openSign.label })
      : (e.status === "sent" || e.status === "awaiting_countersign") && !canCountersign(db, db.me)
        ? `${t("techPrice.estimate")} ${t("est.countersign.noRightOnSite")}`
        : e.status === "approved"
          ? `${t("techPrice.estimate")} ${t("techPrice.due")}`
          : t("techPrice.estimate");
  const toast = useToast();
  // #1113: who may send — the office side (a tech with the link could sign as the client, spec 35 §4д п.10); `?send=1`
  // opens the sheet only for them
  const maySend = !foreign && canServe(db, e.customerId) && canSeeClientLinkOf(db, store.role, e);
  const [sendOpen, setSendOpen] = useState(!!openSend && maySend);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const customer = db.customers.find((c) => c.id === e.customerId);
  const property = db.properties.find((p) => p.id === e.propertyId);
  // #3058: a draft that went out before reads «Изменена после отправки»
  const st = estimateView(e);
  const q = (msg: string) => (store.online ? msg : t("offline.queued"));
  const universal = isUniversal(e);
  const facts = [
    e.depositCents && !foreign ? t("est.deposit", { amount: money0(e.depositCents) }) : null,
    e.sentAt ? `${t("st.sent")} ${day(e.sentAt)}` : null,
    universal ? t("ue.nOptions", { n: e.doc.options.length }) : null,
  ].filter(Boolean);
  const tplHeld = useHeldSheet(universal && tplOpen ? e : null); // the sheet goes out before it is unmounted (#1163)
  // the office: the profit, or why it is not counted (debt 5); who may not see costs (a tech, sales without view_costs —
  // the server's app.can_view_costs, features/access.ts seeCosts) never sees it: their lines come without costs (review PR-A №1)
  const margin = !foreign && seeCosts(db, store.role, store.mode) ? profitView(e) : null;
  const job = db.jobs.find((j) => j.estimateId === e.id);

  // C5 for the PDF (spec 33 П23.10): an unsigned estimate's PDF goes to the client by hand — the same check as «Отправить»
  const pdfIssues = (e.status === "draft" || e.status === "sent") && e.doc ? sendIssues(e.doc, { firstSend: e.status === "draft" && !sentOnceAt(e) }) : null;
  // C5b (spec 33 П23.11): the modules' words on an open estimate (e.g. «the measurement changed after it»)
  const notes = estimateNotes(db, e);
  const photoOf = usePagePhotos(e);
  const pdf = (checked = false) => {
    // no PDF of another person's deal (its sums are not here); the button is not shown — said, should a path still reach it (rule 33)
    if (hidden) return toast.show(t(foreign ? "foreign.refused" : "techPrice.estimate"), undefined, { tone: "bad" });
    // #5314: «Всё равно» never makes a document of a price that waits for a choice
    if (checked && pdfIssues && !mayForce(pdfIssues)) return;
    if (!checked && pdfIssues && (issueCount(pdfIssues) > 0 || notes.some((n) => !n.hold))) return setPdfOpen(true);
    setPdfOpen(false);
    const p = asSigned(portalFromEstimate(db, e, store.companyName ?? APP_NAME));   // #5384: signed — as it was signed
    // #4852: «Review and sign online: …» — the client's live link (a draft's is not published yet)
    const signUrl = e.token && !e.linkRevokedAt && !store.estimateSendHold(e.id) && canSignOnline(e, companyToday()) ? clientLink(e.token) : undefined;
    void photosFor(p.doc?.pages, photoOf).then((photos) => saveEstimatePdf(estimateHtml(p, { lang: p.lang, signUrl, photos }), estimateFileName(p))).catch(() => toast.show(t("err.pdfSave"), undefined, { tone: "bad" }));
  };

  // #1412: one main button (the next step) and «⋯» with the rest in Б4's order (Изменить, PDF, the rest; the dangerous last; «…» where a
  // sheet asks for more) — no row of pills under the card
  // a client-signed estimate changes only through «don't sign — change it» (with a reason)
  const canEdit = !hidden && universal && isEstimateEditable(e.status) && e.status !== "awaiting_countersign";
  // sending (and its «Copy link») is the office side's: a tech with the link could sign as the client (spec 35 §4д п.10)
  const canSend = universal && (e.status === "draft" || e.status === "sent") && maySend;
  // E2b: only an unsigned link can be revoked (the signed client keeps their copy); director and office
  const canRevoke = !foreign && universal && !!e.token && !e.linkRevokedAt && (e.status === "sent" || e.status === "draft") && canManageLinkAs(store.db, store.db.me, store.role);
  const actions: { key: EstAction; label: string; icon: "pencil" | "user" | "copy" | "invoice" | "close"; destructive?: boolean; undoable?: boolean; testID: string }[] = [
    ...(canEdit ? [{ key: "edit" as const, label: t("ue.edit"), icon: "pencil" as const, testID: "est-act-edit" }] : []),
    ...(universal && !hidden ? [{ key: "pdf" as const, label: t("ue.pdf"), icon: "invoice" as const, testID: "est-act-pdf" }] : []),
    // the client's page only for the office side (spec 35 §4д п.10)
    ...(universal && !foreign && e.token && canSeeClientLinkOf(db, store.role, e) ? [{ key: "client" as const, label: t("ue.openClient"), icon: "user" as const, testID: "est-act-client" }] : []),
    // E3 (spec 07 §11): any status; the director and the office (the server refuses others — never queued)
    ...(universal && !foreign && e.doc && canEditEstimateTemplates(store.role) && !store.db.estimateTemplatesMissing ? [{ key: "template" as const, label: t("est.view.saveTemplate"), icon: "copy" as const, testID: "est-act-template" }] : []),
    // undone by the toast's «Отменить» (rule 5): no dialog (Б4 — a dialog only for what cannot be undone)
    ...(canRevoke ? [{ key: "revoke" as const, label: t("est.revoke.button"), icon: "close" as const, destructive: true, undoable: true, testID: "est-act-revoke" }] : []),
  ];
  const act = (k: EstAction) => {
    if (foreign) return toast.show(t("foreign.refused"), undefined, { tone: "bad" });
    if (k === "edit") router.push(`/estimate/new?id=${e.id}`);
    else if (k === "client" && e.token) router.push(`/p/${e.token}`);
    else if (k === "template") setTplOpen(true);
    else if (k === "pdf") pdf();
    else if (k === "revoke") toast.show(t("est.revoke.done"), store.revokeEstimateLink(e.id));
  };
  const sheets = (
    <>
      {universal && maySend ? <SendSheet e={e} visible={sendOpen} onClose={() => setSendOpen(false)} /> : null}
      {tplHeld.value ? <SaveTemplateSheet key={tplHeld.opening} e={tplHeld.value} visible={tplHeld.visible} onExited={tplHeld.onExited} onClose={() => setTplOpen(false)} /> : null}
      {pdfIssues ? (
        <Sheet visible={pdfOpen} onClose={() => setPdfOpen(false)} title={t("ue.pdf")}>
          <SendCheck
            id="pdf-check"
            onLeave={() => setPdfOpen(false)}
            issues={pdfIssues}
            canForce={mayForce(pdfIssues)}
            onChoose={chooseOf(notes, () => setPdfOpen(false))}
            optionName={optionNameOf(e.doc)}
            onEdit={() => {
              setPdfOpen(false);
              router.push(`/estimate/new?id=${e.id}`);
            }}
            onForce={() => pdf(true)}
            notes={notes.filter((n) => !n.hold)}
            forceLabel="ue.check.forcePdf"
            titles={["ue.check.pdfReview", "ue.check.pdfBlocked"]}
          />
        </Sheet>
      ) : null}
    </>
  );
  return { foreign, office, hidden, hiddenWords, closed, openSign, signOpen, store, db, t, tn, money, money0, day, toast, maySend, sendOpen, setSendOpen, customer, property, st, q, universal, facts, margin, job, notes, pdf, canEdit, canSend, canRevoke, actions, act, sheets };
}

export function EstimateCardBody({ e, openSend, frame }: { e: Estimate; openSend?: boolean; frame?: EstimateFrame }) {
  const { foreign, office, hidden, hiddenWords, closed, openSign, store, db, t, money, money0, day, toast, setSendOpen, st, q, universal, facts, margin, job, notes, canEdit, canSend, actions, act, sheets } = useEstimateCore(e, openSend);
  // #4858 PR3б-2: «Способ ⌄» of the deposit; #4573: none picked beforehand — the button leads to the field
  const depForm = useRequiredForm();
  const depWay = usePayWay(db.company?.payment, depForm);
  const takeDeposit = () => {
    const w = depWay.pick;
    if (w.ready) toast.show(q(t("est.depositToast", { amount: money0(e.depositCents ?? 0) })), store.payDeposit(e.id, w.method, undefined, w.methodLabel));
  };
  const moreRef = useRef<ComponentRef<typeof View>>(null);
  const [moreAt, setMoreAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const label = [e.number, e.title].filter(Boolean).join(" · ");
  const more = actions.length ? (
    <View ref={moreRef} collapsable={false} testID="est-more">
      <IconButton
        icon="more"
        label={label ? `${t("est.actions")}: ${label}` : t("est.actions")}
        onPress={() => moreRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => setMoreAt({ x, y, w, h }))}
      />
    </View>
  ) : null;
  // the panel's one filled button: the technician — opens the signature (#5146), else the send
  const sendButton = (bar: boolean) =>
    canSend || openSign ? (
      <View testID={openSign?.testID ?? "est-send"} style={bar ? undefined : { alignSelf: "flex-start" }}>
        {/* a sent estimate is sent again (not «Отправить клиенту» — it reads as not sent yet); a draft that went out — «Отправить
            изменения» (#3160, as the object's step); from 820 as wide as its words */}
        <Button
          label={openSign?.label ?? t(e.status === "sent" ? "est.view.sendAgain" : draftSendKey(e))}
          icon={openSign ? "signature" : "send"}
          size={bar ? "bar" : undefined}
          full={bar}
          onPress={openSign?.onPress ?? (() => setSendOpen(true))}
        />
      </View>
    ) : null;

  const body = (
    <>
      <Card status={st.s}>
        <RowView style={{ justifyContent: "space-between" }}>
          {/* beside the status chip in the 360 panel the name needs a third line before «…» (#1728) */}
          <T v="heading" style={{ flex: 1 }} numberOfLines={3}>
            {e.number ? `${e.number} · ` : ""}
            {e.title}
          </T>
          <StatusChip status={st.s} label={t(st.l)} draft={st.d} />
        </RowView>
        <T v="display" tabular>
          {hidden ? t("foreign.hidden") : estimateSum(e, money, t)}
        </T>
        <RowView style={{ flexWrap: "wrap" }}>
          {margin && margin.kind !== "missing" ? (
            <View testID="est-margin">
              <T v="caption" tone="mut">
                {profitWords(margin, t, money)}
              </T>
            </View>
          ) : null}
          {margin?.kind === "missing" ? (
            <View testID="est-margin-missing" style={{ maxWidth: "100%" }}>
              <StatusChip status="warn" soft label={t("est5516.noCost", { n: margin.lines })} />
            </View>
          ) : null}
          {/* the facts joined by «·» between them, not before the first one (#1427 031) */}
          {facts.length ? (
            <T v="caption" tone="mut">
              {facts.join(" · ")}
            </T>
          ) : null}
        </RowView>
        {e.viewedAt && e.status === "sent" ? (
          <StatusChip status="info" label={t("ue.viewed", { date: day(e.viewedAt) })} />
        ) : null}
      </Card>

      {/* #5381: edited after the send and left without «Готово» — the edits are on this phone only */}
      <UnsentEdits list={[e]} />
      {canSend && clientWaitsForChange(e, store.queue) ? <StatusNote tone="info" testID="est-client-waits">{t("c5381.clientSees")}</StatusNote> : null}
      {closed ? <View testID={foreign ? "est-foreign" : "est-no-prices"}><StatusNote tone="info">{hiddenWords}</StatusNote></View> : null}
      {notes.filter((n) => n.hold).map((n) => (
        <Banner key={`${n.module}-${n.id}`} tone={n.hold!.stops ? "warn" : "info"} title={t(n.hold!.titleKey, { what: n.hold!.what(t) })} hint={t(n.hintKey)} action={hidden ? undefined : { label: t(n.labelKey), onPress: () => router.push(n.hold!.href as never) }} />
      ))}
      {notes.filter((n) => !n.hold).map((n) => (
        <ModuleNoteCard key={`${n.module}-${n.id}`} n={n} readOnly={hidden} />
      ))}

      {/* T2 (S16): the direction of the business; read-only once the client signed — the job keeps its own */}
      <ServiceCategoryRow
        value={e.serviceCategoryId}
        readOnly={hidden || !canChangeEstimateCategory(e.status, store.role)}
        onChange={(cid) => toast.show(q(t("dir.changed")), store.setEstimateCategory(e.id, cid))}
      />

      {canEdit ? <DrawingPagePick e={e} /> : null}

      {universal ? (
        <>
          {e.status === "draft" && store.role === "tech" && canServe(db, e.customerId) ? <View testID="est-send-office"><T v="caption" tone="mut">{t("est.tech.officeSends")}</T></View> : null}
          {e.status === "approved" && e.approval ? (
            <ApprovedCard e={e} jobId={job?.id} />
          ) : closed && e.doc && e.status !== "declined" ? (
            <ClientDocSheet e={e} optionId={e.approval?.optionId ?? mainOption(e.doc).id} addonIds={e.approval?.addonIds ?? []} />
          ) : e.status === "awaiting_countersign" ? (
            <>
              <CountersignCard e={e} />
              {office && e.doc ? <ClientDocSheet priced e={e} optionId={e.approval?.optionId ?? mainOption(e.doc).id} addonIds={e.approval?.addonIds ?? []} /> : null}
            </>
          ) : e.status === "declined" ? (
            <DeclinedCard e={e} />
          ) : (
            <OnSiteSign e={e} />
          )}
        </>
      ) : (
        <LegacyBody e={e} closed={closed} />
      )}

      {job && e.status === "approved" ? <ContractStatement jobId={job.id} /> : null}

      {!foreign && !job && e.status === "approved" && e.depositCents ? (
        <Card status={e.depositPaidAt ? "ok" : "warn"}>
          <RowView style={{ gap: space[2] }}>
            <T v="caption" tone="mut">
              {e.depositPaidAt ? t("est.depositPaid") : t("est.depositDue")}
            </T>
            {e.depositPaidAt || store.role === "tech" ? null : <HelpButton title={t("est.depositDue")} text={t("c5280.deposit")} testID="est-deposit-help" />}
          </RowView>
          <T v="title" tabular>
            {money0(e.depositCents)}
          </T>
          {!e.depositPaidAt ? (
            <>
              <PayMethodField {...depWay.field} label={t("rcpt.method")} testID="est-deposit-method" />
              <Button
                label={t("est.recordDeposit")}
                icon="dollar"
                full
                testID="est-record-deposit"
                onPress={() => depForm.submit(depWay.problems, takeDeposit)}
              />
            </>
          ) : (
            <StatusChip status="ok" label={t("est.depositPaid")} />
          )}
        </Card>
      ) : null}

      {sheets}
      <Menu
        visible={!!moreAt}
        anchor={moreAt}
        title={t("est.actions")}
        items={actions.map(({ key, label: l, icon, destructive, undoable, testID }) => ({ key, label: l, icon, destructive, undoable, testID }))}
        onSelect={(k) => {
          setMoreAt(null);
          act(k);
        }}
        onClose={() => setMoreAt(null)}
      />
    </>
  );
  const main = sendButton(false);
  const mainBar = sendButton(true);
  if (frame) return frame({ more, main, mainBar, body });
  return (
    <>
      {more || main ? (
        <RowView style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>{main}</View>
          {more}
        </RowView>
      ) : null}
      {body}
    </>
  );
}

type EstMore = EstAction | "reopen" | "decline" | "copyLink" | "changeOrder";

/**
 * «Смета — просмотр» — the Object template (DS §12.11 #2350, LAYOUT-RULES §3, BUILD-SPEC §2.8, object-cards «Смета»).
 * The screen's one job: bring the estimate to a signature and a deposit — «Отправить → Подписать → Задаток».
 * #4822 п.Б (founder 19.12, макет «как есть | как будет» одобрен): the head is two lines — «Смета · EST-0001 · ◷ Отправлена» over
 * the work with the SHORT address («Roof repair · 6121 Glade Ave»), the facts one quiet line under it («$895.86 · маржа 63%»); the row of
 * actions «Изменить · Открыть PDF · Связано» (the drawing is a row of «Связано» only, never a tile of its own); «Направление» a row of
 * the facts' group; no «Итого» card and no tabs — the lines, their total and, at the very end, the signature (the client's on site,
 * the company's countersignature). ONE main step by the state: draft → «Отправить клиенту»; sent → «Напомнить»; signed by the client →
 * «Подписать договор» (the saved signature; none — the pad at the end is the step); approved → «Запланировать работу».
 * «⋯»: «Написать письмо», «Копировать ссылку», «Как видит клиент», «Сохранить как шаблон», «Не подписывать — изменить», «Отказать»,
 * «Отозвать ссылку» (red, last).
 */
export function EstimateObject({ e, openSend, back }: { e: Estimate; openSend?: boolean; back: () => void }) {
  const { foreign, office, hidden, hiddenWords, closed, openSign, signOpen, store, db, t, tn, money, day, toast, setSendOpen, maySend, customer, property, st, q, universal, margin, job, notes, pdf, canEdit, canSend, actions, act, sheets } = useEstimateCore(e, openSend);
  const help = useHelp("estimate");
  const { moneyWhole } = useI18n();
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 keep the step in the content
  const footerOn = useFooterShown();
  const { device } = useDevice();
  const [ask, setAsk] = useState<"reopen" | "decline" | null>(null);
  // #5432: a sent one not needed any more — its link is taken back; one waiting for our signature — refused
  const trash = useTrash("estimate", e.id, {
    after: back,
    testID: "est-act-delete",
    way: (block) =>
      block === "sentOnce" && actions.some((x) => x.key === "revoke")
        ? { text: `${t("c5432.why.sent")} ${t("c5432.why.sentDo")}`, go: { label: t("est.revoke.button"), onPress: () => act("revoke") } }
        : countersign && manage
        ? { text: `${t("c5432.why.signed")} ${t("c5432.why.declineDo")}`, go: { label: t("est.decline.button"), onPress: () => setAsk("decline") } }
        : {},
  });
  // #4822 п.Б: «Связано» of the row of actions opens the header's panel (the client's people, the place, «Связано» with the drawing)
  const [relOpen, setRelOpen] = useState(false);
  // #5105: the direction is picked in its own sheet — «⌄» steps aside first and comes back after (two sheets never stand together)
  const [pickDir, setPickDir] = useState(false);
  const afterRel = useRef<(() => void) | null>(null);
  const leaveRel = (then: () => void) => {
    afterRel.current = then;
    setRelOpen(false);
  };
  // a row of «Связано» goes to another screen: the sheet does not stay over it
  useFocusEffect(useCallback(() => () => setRelOpen(false), []));
  // #4822 п.Б (crm review): the client ticked the consent at the end — the phone is in their hands: the office bar (its step, the
  // client's Call · Text · Route) steps aside, as it did on the old «Подпись на месте» tab
  const [signing, setSigning] = useState(false);
  // #5461: the sum in the client's eyes does not change while he signs
  useRecountHold(signing);
  const planner = canPlan([store.role]);
  const visits = job ? db.visits.filter((v) => v.jobId === job.id) : [];
  const mine = mySignature(db, db.me);
  const signer = canCountersign(db, db.me);
  const manage = canManageLinkAs(db, db.me, store.role);
  const a = e.approval;
  const countersign = universal && e.status === "awaiting_countersign";
  const toSchedule = e.status === "approved" && !!job && visits.length === 0 && planner;
  // the fact after the status «Отправлена» — never the word twice (#4074, design review #4066)
  const sentOn = e.sentAt ? t("est.head.sentOn", { date: day(e.sentAt) }) : undefined;
  // #2997, спека 68 В8 (в): «Напомнить» видна всегда; до срока компании (remindDays) — тихая, со счётом дней; срок прошёл — главная
  const remind = estimateRemind(e, leadSettingsOf(db.company).remindDays);
  const sentReason = !remind
    ? sentOn
    : remind.overdue
      ? tn("oc.est.noAnswer", remind.days)
      : e.viewedAt
        ? t("proto.est.reason.viewed", { date: day(e.viewedAt) })
        : remind.days === 0
          ? t("est.head.sentToday")
          : tn("est.head.sentAgo", remind.days);
  const clientSigned = a?.at ? t("est.countersign.clientSigned", { name: a.signerName, date: day(a.at) }) : t("est.countersign.clientSignedNoDate");

  // #4810 ч.4 (DS §8.9б, rule 34): WHETHER the card has a main step — `estimateMain` decides, by the state and the role (one source for
  // every card); what the button says and does — the lines below. «Напомнить» keeps its place for anyone who may send (спека 68 В8)
  const rule = estimateMain({
    status: e.status,
    role: store.role,
    canSend: !!canSend,
    canCountersign: !closed && !!(countersign && signer && mine),
    firstName: customer?.name.split(/\s+/)[0],
    jobScheduled: visits.length > 0,
    foreign,
  });
  // the one-line hint (`cardHint`): sent, no answer past the company's days → «N дн без ответа · действует до …»; waiting for the company's
  // signature and this person may not sign → «Ждёт подписи компании»; else the step's own reason (viewed on…, sent on…)
  const estHint = cardHint({
    kind: "estimate",
    // only for who has the «Напомнить» next to it (rule 33: what is wrong → the button that fixes it)
    noReplyDays: canSend && e.status === "sent" && remind?.overdue ? remind.days : undefined,
    validUntil: e.validUntil,
    waitOfficeSign: countersign && !signer,
  });
  const hintParts: { strong?: string; text?: string; tone: StatusName } | undefined =
    estHint?.key === "estimate_no_reply"
      ? { strong: tn("card.hint.estimate.noReply", estHint.days), ...(estHint.validUntil ? { text: t("card.hint.validUntil", { date: day(estHint.validUntil) }) } : {}), tone: estHint.tone }
      : estHint?.key === "estimate_wait_office"
        ? { strong: t("card.hint.waitOfficeSign"), text: clientSigned, tone: estHint.tone }
        : undefined;
  const hintLine = hintParts ? [hintParts.strong, hintParts.text].filter(Boolean).join(" · ") : undefined;
  const clientWaits = clientWaitsForChange(e, store.queue);
  const sendStep: MainAction | undefined = canSend
    ? e.status === "sent"
      ? // #4019 (DS §12.13.0 «Шаги по типам»): the sent estimate's main step is «Напомнить» — filled
        { label: t("proto.est.main.remind"), onPress: () => setSendOpen(true), reason: hintLine ?? sentReason, testID: "est-send" }
      : draftWentOut(e)
        ? // #3160: it went out before and was edited — the client has the older version (the chip: «Изменена после отправки»)
          { label: t(draftSendKey(e)), onPress: () => setSendOpen(true), reason: clientWaits ? t("c5381.clientSees") : t("proto.est.reason.sentOn", { date: day(sentOnceAt(e)!) }), testID: "est-send" }
        : { label: t("ue.send"), onPress: () => setSendOpen(true), reason: t("proto.est.reason.notSeen"), testID: "est-send" }
    : undefined;
  const signStep: MainAction | undefined =
    !foreign && countersign && signer && mine
      ? {
          label: t("est.countersign.sign"),
          // the saved signature signs at once («Отменить» on the toast); none yet — the pad at the end of the estimate is the step
          onPress: () => {
            haptics.success();
            toast.show(store.online ? t("est.countersign.done") : t("offline.queued"), store.countersignEstimate(e.id, { savedId: mine.id }));
          },
          reason: clientSigned,
          testID: "est-countersign-main",
        }
      : undefined;
  const scheduleStep: MainAction | undefined =
    toSchedule ? { label: t("sch.title"), onPress: () => router.push(`/job/schedule?jobId=${job!.id}`), reason: t("ue.toSchedule"), testID: "est-schedule-main" } : undefined;
  const nextVisit = visits.filter((v) => isOpenVisit(v) && dayOffsetOf(isoDayKey(v.start)) >= 0).sort((x, y) => x.start.localeCompare(y.start))[0];
  const planned = job?.status === "scheduled" && nextVisit ? t("c5105.jobPlanned", { when: day(nextVisit.start) }) : undefined;
  // #5124 п.3: the job is already planned — the step is the way to it. The job done: billing the rest (ContractStatement, the yellow
  // there) is the card's one step — never two
  const openJobStep: MainAction | undefined =
    job && job.status !== "done" && canOpen(store.role, `/job/${job.id}`) ? { label: t("card.main.open_job"), reason: planned, onPress: () => router.push(`/job/${job.id}`), testID: "est-open-job-main" } : undefined;
  const choose = canSend && canEdit && !hidden && e.status === "draft" ? notes.find((n) => n.hold?.stops)?.hold : undefined; // #5314
  const chooseStep: MainAction | undefined = choose ? { label: device === "phone" ? t("est.open.choose") : choose.step(t), a11y: choose.step(t), onPress: () => router.push(choose.href as never), reason: sendStep?.reason, testID: "est-choose" } : undefined;
  const step: MainAction | undefined = openSign ? openSign : chooseStep ? chooseStep :
    rule?.key === "send" || rule?.key === "remind" ? sendStep : rule?.key === "sign" ? signStep : rule?.key === "schedule_job" ? scheduleStep : rule?.key === "open_job" ? openJobStep : undefined;
  // what next, when there is no button for it (the client signed, the pad is at the end): the hint still says it
  const why = step?.reason ?? (countersign ? hintLine ?? clientSigned : e.status === "draft" && store.role === "tech" && canServe(db, e.customerId) ? t("est.tech.officeSends") : undefined);

  // #5105 (est1): of «1 день назад · не подписана» the first words carry the news, in the status tone
  const sentWords = e.status === "sent" && why?.includes(" · ") ? why.split(" · ") : undefined;

  const who = customer?.name ?? "";
  // DS §12.13.0 part 3 (#4015 PR 5): the client as one row — the name and the address; ☎ · SMS · маршрут; the tap opens the client
  const mail = mailtoHref(customer?.email);
  const open = (url: string) => void Linking.openURL(url).catch(() => undefined);
  // #4684: the contact row and «Маршрут» lead to the estimate's own property (a drawing's estimate — where it was drawn), else the client's
  const addr = customer ? estimateAddress(property, customer.billing, db.properties.filter((p) => p.customerId === customer.id), (n) => t("lst.moreN", { n })) : undefined;
  const contact = customer ? (
    <ContactRow
      testID="est-contact"
      // DS §12.13.0 п.3: the name — the big title is the work, not the person (the invoice shows the phone: its big title is the client)
      title={who || customer.phone}
      initials={initialsOf(who)}
      kind="document"
      contact={{ phone: customer.phone, email: customer.email, addr }}
      onOpen={canOpen(store.role, `/client/${customer.id}`) ? () => router.push(`/client/${customer.id}`) : undefined}
    />
  ) : null;
  // #4822 п.Б (DS §12.2а): «Изменить» and «Открыть PDF» are the row's, not «⋯»'s
  const moreList: MoreAction = [
    ...actions.filter((x) => x.key !== "pdf" && x.key !== "edit").map(({ key, label, icon, destructive, undoable, testID }) => ({ key, label, icon, destructive, undoable, testID })),
    // DS §12.13.0 part 3: the e-mail is not in the head — the phone's own mail app to the client, from «⋯»
    ...(mail ? [{ key: "mailClient", label: t("cl6.writeMail"), icon: "mail" as const, place: "send" as const, testID: "est-client-mail" }] : []),
    // MAP §4: the link — only in «⋯» and only from «sent» on (the draft has none); a plain copy: nothing is sent, the status stays
    ...(universal && maySend && !offersEstimateCopy(db, store.role, e) && e.token && !e.linkRevokedAt && e.status !== "draft" && e.status !== "declined" ? [{ key: "copyLink", label: t("est.menu.copyLink"), icon: "link" as const, place: "send" as const, testID: "est-act-copy-link" }] : []),
    // #3131 В3а (spec 82 §7): the approved estimate's «Доп. работы» — they belong to its job: the job opens with the sheet
    ...(e.status === "approved" && job && !foreignJob(db, job.id) && canWriteChangeOrder(db, store.role, job.id) ? [{ key: "changeOrder", label: t("chg.fab"), icon: "hammer" as const, testID: "est-act-change-order" }] : []),
    ...(countersign && manage ? [{ key: "reopen", label: t("est.reopen.button"), icon: "pencil" as const, testID: "est-act-reopen" }, { key: "decline", label: t("est.decline.button"), icon: "close" as const, testID: "est-act-decline" }] : []),
    ...(foreign ? [] : trash.items),
  ];
  const onMore = (k: string) => {
    const key = k as EstMore;
    if (key === "reopen" || key === "decline") return setAsk(key);
    if (k === "trash") return trash.run();
    if (key === "changeOrder") {
      if (job) router.push(`/job/${job.id}?co=1`);
      return;
    }
    if (k === "mailClient") {
      if (mail) open(mail);
      return;
    }
    if (key === "copyLink") {
      if (e.token) copyText(clientLink(e.token)).then(() => toast.show(t("ue.linkCopied")), () => toast.show(t("est.menu.copyLinkFail"), undefined, { tone: "bad" }));
      return;
    }
    act(key);
  };

  // #5105 (est1/est2, actions.md): «⌄» — «Связано» (the client, the address, the lead, the drawing, the job), «Направление», «Действует до»
  const validShown = !!e.validUntil && (e.status === "draft" || e.status === "sent");
  const details = (
    <ObjectFold
      testID="est-fold"
      // the client's phones and the route are the bar's Call · Text · Route (the contact row on wide) — not twice (rule 34)
      people={[]}
      name={who}
      places={[]}
      related={{ of: { type: "estimate", id: e.id }, hide: footerOn ? ["estimate"] : ["estimate", "customer"] }}
      facts={
        db.serviceCategories.length || validShown ? (
          <ListGroup>
            {db.serviceCategories.length ? (
              <ServiceCategoryRow group value={e.serviceCategoryId} readOnly={hidden || !canChangeEstimateCategory(e.status, store.role)} onChange={(cid) => toast.show(q(t("dir.changed")), store.setEstimateCategory(e.id, cid))} onOpen={() => leaveRel(() => setPickDir(true))} />
            ) : null}
            {validShown ? <GroupRow testID="est-fold-valid" lead={{ icon: "calendar" }} title={day(e.validUntil!)} subtitle={t("card.fact.valid")} /> : null}
          </ListGroup>
        ) : undefined
      }
    />
  );

  const hasDetails = validShown || db.serviceCategories.length > 0 || hasRelatedRows(db, { type: "estimate", id: e.id }, store.role, footerOn ? ["estimate"] : ["estimate", "customer"]);

  // #4134 (DS §8 «Строки без цены»): lines without a price — «Без цены» instead of $0.00, the send greyed by its check and one banner
  // at the top with the way out; the sums stay the engine's (`e.totalCents`, the $0 lines add nothing)
  const options = universal ? (e.doc?.options.length ?? 0) : 0;
  const np = !foreign && universal && e.doc && (e.status === "draft" || e.status === "sent") ? estimateNoPrice(e.doc, a?.optionId) : null;
  const held = !!np && np.all > 0;
  const openN = e.doc ? openIds(e.doc).size : 0; // #5314
  // #5314: the price waits for a choice — no sum, no deposit, no profit; the one step is the choice
  const wait = !hidden && (e.status === "draft" || e.status === "sent") ? notes.find((n) => n.hold?.stops)?.hold : undefined;
  const noSum = !hidden && (!!wait || unsummed(e));
  const shown = np ? totalShown({ totalCents: e.totalCents, noPrice: np.noPrice, lines: np.lines }) : null;
  // #5105 (est1/est2): the sum lives in its card — what the client still owes once the work goes on, else the estimate's sum with
  // the deposit and the tax; under the title the address (the deposit and the profit while the card speaks of the job's money)
  const showMoney = canSeeProfit(store.role) && !foreign;
  const jm = job && e.status === "approved" && showMoney && !job.cancelledAt && !foreignJob(db, job.id) ? jobFigures(job, { ...db, invoices: db.invoices.filter((i) => i.jobId === job.id) }) : null;
  const figs = jm ? wholeFigures(jm, moneyBack(db, job!)) : null;
  const figMoney = figs?.exact ? money : moneyWhole;
  const owed = job && figs ? owedByJob(db, job) : null;
  const docOption = e.doc ? (e.doc.options.find((o) => o.id === a?.optionId) ?? mainOption(e.doc)) : null;
  const tax = e.doc && docOption ? optionTotals(e.doc, withAddons(docOption, a?.addonIds ?? [])).tax : 0;
  // beside «Нет цены» no profit and no loss of a price nobody has set; what is spent is said
  const marginLine = margin && margin.kind !== "missing" && !noSum && (margin.kind === "spend" || shown?.kind !== "noPrice") ? profitWords(margin, t, moneyWhole) : undefined;
  const depositLine = e.depositCents && !foreign && shown?.kind !== "noPrice" ? t("c5105.deposit", { sum: moneyWhole(e.depositCents) }) : undefined;
  const streetTown = rowAddress(property ?? undefined) || addr || (property ? t("lead.noAddress") : undefined);
  const twoLines = streetTown?.replace(/, /, "\n");
  const subtitle = (figs ? [depositLine, marginLine] : [twoLines, marginLine]).filter(Boolean).join("\n");
  const depositInvoice = job ? db.invoices.find((i) => i.jobId === job.id && i.kind === "deposit") : undefined;
  const moneyCard = figs ? (
    <HeadSummary
      testID="est-money"
      label={t("c5105.toGet")}
      figure={figs.remaining === 0 ? "$0" : figMoney(figs.remaining)}
      aside={[
        hasApprovedChangeOrder(db, job!.id) ? `${t("chg.estimatePlus")} ${figMoney(figs.contract)}` : t("c5105.estimate", { sum: figMoney(figs.contract) }),
        t("c5105.paid", { sum: figs.paid === 0 ? "$0" : figMoney(figs.paid) }),
        ...creditAside(db, job!, figs.credit, t, figMoney),
      ]}
      note={owed && owed.cents > 0 ? `${t(owed.word)} ${figMoney(owed.cents)}` : undefined}
      open={canOpen(store.role, `/job/${job!.id}`) ? { onPress: () => router.push(`/job/${job!.id}?tab=money` as Href), testID: "est-money-open" } : null}
    />
  ) : hidden ? (
    // #5146: the technician takes the deposit — its sum stays, with the way to its invoice
    office && e.status === "approved" && e.depositCents && !e.depositPaidAt ? (
      <HeadSummary
        testID="est-deposit"
        label={t("inv.kind.deposit")}
        figure={moneyWhole(e.depositCents)}
        open={depositInvoice ? { onPress: () => router.push(`/invoice/${depositInvoice.id}`), testID: "est-deposit-open" } : null}
      />
    ) : null
  ) : (
    <HeadSummary
      testID="est-money"
      label={noSum ? undefined : t("c5105.estSum")}
      figure={noSum ? t("est.open.sum") : shown?.kind === "noPrice" ? t("est.np.total") : moneyWhole(e.totalCents)}
      aside={noSum || shown?.kind === "noPrice" ? undefined : [depositLine, tax ? t("c5105.tax", { sum: moneyWhole(tax) }) : undefined].filter((x): x is string => !!x)}
      note={[noSum ? wait?.unsummed(t) : shown?.kind === "sum" && shown.noPrice > 0 ? t("est.np.part", { n: shown.noPrice }) : undefined, options > 1 ? t("ue.nOptions", { n: options }) : undefined].filter(Boolean).join(" · ") || undefined}
    />
  );
  const marginMissing =
    margin?.kind === "missing" && !noSum ? (
      <View testID="est-facts">
        <ListGroup>
          <GroupRow
            compact
            testID="est-margin-missing"
            lead={{ icon: "alert", tone: "warn" }}
            title={t("est5516.noCost", { n: margin.lines })}
            wrap
            chevron={canEdit}
            onPress={canEdit ? () => router.push(`/estimate/new?id=${e.id}&noCost=1`) : undefined}
          />
        </ListGroup>
      </View>
    ) : null;

  const doc = e.doc;
  // #5381: the same right as the pencil; never a signed one, and not once the signature has begun — the phone is the client's and
  // the editor shows the costs: «Подписать» of the technician pressed, the consent ticked, a variant or an extra picked (`OnSiteSign`)
  const onLine = canEdit && !signOpen && !signing && !isSignedEstimate(e) ? (lineId: string) => openLine(e.id, lineId) : undefined;
  const docView = (() => {
    if (!universal || !doc) return <LegacyBody e={e} closed={closed} />;
    if (e.status === "approved" && a) return <ClientDocSheet e={e} optionId={a.optionId} addonIds={a.addonIds} />;
    // #4986 PR-3: another person's deal — the document to read (no sums), never a pad to sign it
    if (closed)
      return (
        <>
          {e.status === "declined" ? <DeclinedCard e={e} /> : null}
          <ClientDocSheet e={e} optionId={a?.optionId ?? mainOption(doc).id} addonIds={a?.addonIds ?? []} />
          {/* #4093 п.б: the signature's place is never silent — the technician's draft is signed after the office sends it */}
          {!foreign && e.status === "draft" ? (
            <View testID="sign-after-send">
              <T v="body" tone="mut">
                {t("est.signOnSite.afterSend")}
              </T>
            </View>
          ) : null}
        </>
      );
    if (e.status === "declined")
      return (
        <>
          <DeclinedCard e={e} />
          <ClientDocSheet e={e} optionId={mainOption(doc).id} addonIds={[]} onLine={onLine} />
        </>
      );
    // signed by the client: the company signs it — this status's one job, so its pad comes FIRST (crm review: never a long scroll to
    // the next step), then what the client chose; a saved signature is the step (the bar), the card keeps only «draw another»
    if (countersign)
      return (
        <>
          <CountersignCard e={e} onAsk={setAsk} savedInStep={step?.testID === "est-countersign-main"} />
          <ClientDocSheet priced e={e} optionId={a?.optionId ?? mainOption(doc).id} addonIds={a?.addonIds ?? []} />
        </>
      );
    if (e.status === "draft" || e.status === "sent") return <OnSiteSign e={e} noPriceMarks={held ? noPriceIds(doc) : undefined} openMarks={openN ? openIds(doc) : undefined} onActive={setSigning} onLine={onLine} />;
    return <ClientDocSheet e={e} optionId={a?.optionId ?? mainOption(doc).id} addonIds={a?.addonIds ?? []} />;
  })();
  // #4134 (variant В): lines without a price — the send stands greyed in place (the banner says why); on a phone it is not the bar's
  // yellow button then, it stands greyed at the top of the content
  const off = held && step?.testID === "est-send";
  const shownStep: MainAction | undefined = step && off ? { ...step, disabled: true } : step;
  const body = (
    <>
      {off && footerOn && !!customer && !signing && shownStep ? <MainStep placement="top" fit main={shownStep} /> : null}
      {closed ? <View testID={foreign ? "est-foreign" : "est-no-prices"}><StatusNote tone="info">{hiddenWords}</StatusNote></View> : null}
      {/* #5314: a choice the client has not made — said in its own words; when every line without a price waits for it, it is the one banner */}
      {notes.filter((n) => n.hold).map((n) => (
        <Banner
          key={`${n.module}-${n.id}`}
          tone={n.hold!.stops ? "warn" : "info"}
          testID={`module-${n.module}-${n.id}`}
          title={t(n.hold!.titleKey, { what: n.hold!.what(t) })}
          hint={t(n.hintKey)}
          action={hidden || (n.hold!.stops && step?.testID === "est-choose") ? undefined : { label: t(n.labelKey), onPress: () => router.push(n.hold!.href as never) }}
        />
      ))}
      {/* #5381: not while the client signs — the phone is in their hands */}
      {signing ? null : <UnsentEdits list={[e]} quiet={held} />}
      {held ? (
        // one banner on the screen (Б9); who edits the estimate (not the technician: he sets no prices) — the way to the editor
        canEdit && store.role !== "tech" ? (
          <Banner tone="warn" testID="est-noprice" title={t("est.np.title", { n: np!.all })} hint={t("est.np.hint")} action={{ label: t("est.np.setPrices"), onPress: () => router.push(`/estimate/new?id=${e.id}`) }} />
        ) : (
          <Banner tone="info" testID="est-noprice" title={t("est.np.title", { n: np!.all })} hint={t("est.np.tech")} />
        )
      ) : null}
      {notes.filter((n) => !n.hold).map((n) => (
        <ModuleNoteCard key={`${n.module}-${n.id}`} n={n} readOnly={hidden} />
      ))}
      {e.status === "draft" && store.role === "tech" && canServe(db, e.customerId) ? (
        <View testID="est-send-office">
          <T v="caption" tone="mut" numberOfLines={1}>
            {t("est.tech.officeSends")}
          </T>
        </View>
      ) : null}
      {e.status === "approved" && a ? <SignedVisits e={e} jobId={job?.id} /> : null}
      {canEdit && !signing && !signOpen ? <DrawingPagePick e={e} /> : null}
      {docView}
      {/* #2997: before the work is done the rest is not billed from the estimate — the statement's buttons are quiet (one accent) */}
      {job && e.status === "approved" ? <ContractStatement jobId={job.id} quiet={job.status !== "done"} /> : null}
      {e.status === "approved" && !job && e.depositCents && e.depositPaidAt ? <StatusNote tone="ok">{t("est.depositPaid")}</StatusNote> : null}
    </>
  );

  // #4692: the bottom bar on a phone — the hint (why this step), Call · Text · Route of the client, the one step
  const cardBar =
    customer && footerOn && !signing ? (
      <CardBar
        testID="est-bar"
        hintLines={clientWaits ? 2 : 1} // #5381: what the client sees now is read whole
        // the one fact of what next, with the status tone's icon; the head's lines keep the status and the sum
        hint={hintParts ?? (why ? (sentWords ? { strong: sentWords[0], text: sentWords.slice(1).join(" · "), tone: st.s } : { text: why, tone: step?.testID === "est-open-job-main" ? undefined : st.s }) : undefined)}
        side={cardSide({
          t,
          id: "est-contact",
          name: customer.name,
          phone: customer.phone,
          address: addr,
          onCall: () => void Linking.openURL(telHref(customer.phone) ?? "").catch(() => undefined),
          onText: () => void Linking.openURL(smsHref(customer.phone) ?? "").catch(() => undefined),
          onRoute: () => void Linking.openURL(mapsUrl(addr ?? "", Platform.OS as OS)).catch(() => undefined),
          // no phone / address: the client's card is where they are set (the office), else a word
          onFixPhone: () => (canOpen(store.role, `/client/${customer.id}`) ? router.push(`/client/${customer.id}`) : toast.show(t("proto.leads.noPhone"), undefined, { tone: "bad" })),
          onFixAddress: () => (property && canOpen(store.role, `/property/${property.id}`) ? router.push(`/property/${property.id}`) : canOpen(store.role, `/client/${customer.id}`) ? router.push(`/client/${customer.id}`) : toast.show(t("proto.leads.noPhone"), undefined, { tone: "bad" })),
        })}
        main={step && !off ? { label: step.label, onPress: step.onPress, testID: step.testID } : undefined}
      />
    ) : undefined;
  // 1280 (DS §12.12 «Десктоп»): the right column is the client's row over the money and the step — the step in one place
  const desktop = device === "desktop";
  const summary = (
    <View style={{ gap: rhythm.cardGap }}>
      {moneyCard}
      {marginMissing}
      {shownStep && !footerOn && (desktop || !signing) ? (
        <View testID="est-side-step">
          <MainStep placement="top" fit main={shownStep} />
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <ObjectScreen<never>
        testID="estimate-screen"
        help={help}
        back={back}
        header={{
          testID: "estimate-head",
          // #5105 (est1/est2): big — what it is about; the number over it, no kind word; the client is the top row's
          title: e.title || t("est.detail"),
          record: e.number || t("rec.kind.estimate"),
          recordOwner: customer?.name,
          status: { name: st.s, label: t(st.l), draft: st.d },
          details: hasDetails ? details : undefined,
          open: relOpen,
          onToggle: setRelOpen,
          detailsSheet: {
            // the group inside says «Связано» itself — the sheet does not say it twice
            title: t("c5105.estSheet"),
            onExited: () => {
              const then = afterRel.current;
              afterRel.current = null;
              then?.();
            },
          },
          labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) },
        }}
        subtitle={subtitle || (hidden ? t("foreign.hidden") : undefined)}
        statusLine
        subtitleAside={universal && !hidden ? <Button testID="est-act-pdf" label={t("c5105.pdf")} accessibilityLabel={t("pdf4093.open")} icon="doc" size="phone" variant="secondary" onPress={() => void pdf()} /> : undefined}
        // #5105 (actions.md): «Изменить» — the pencil of the top bar, only where it was a button before
        edit={canEdit ? { icon: "pencil", a11y: t("ue.edit"), onPress: () => act("edit"), testID: "est-act-edit" } : undefined}
        // on a phone the client's row is the bar's Call · Text · Route
        contact={footerOn && customer ? undefined : contact}
        cardBar={cardBar}
        summary={summary}
        sections={[]}
        section={undefined as never}
        onSection={() => {}}
        sectionsLabel=""
        more={moreList}
        onMore={onMore}
      >
        {body}
      </ObjectScreen>
      {sheets}
      <ServiceCategorySheet value={e.serviceCategoryId} visible={pickDir} onChange={(cid) => toast.show(q(t("dir.changed")), store.setEstimateCategory(e.id, cid))} onClose={() => setPickDir(false)} onExited={() => setRelOpen(true)} />
      {countersign ? <ReasonSheets e={e} sheet={ask} onClose={() => setAsk(null)} /> : null}
      {trash.sheet}
    </>
  );
}
