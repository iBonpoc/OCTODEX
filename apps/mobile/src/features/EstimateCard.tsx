import { APP_NAME } from "@/config/product";
import { isSignedEstimate } from "@/features/estimate/notesTerms";
import { PayMethodField, usePayWay } from "@/features/payments/PayMethodField";
import { recordLine } from "@/ui/recordLine";
import { seeCosts } from "./access";
import { cashOr, foreignJob, isForeign } from "./foreignDeal";
import { officeEstimate } from "./techPrices";
import { canPlan, visitWhen } from "@/features/schedule";
import { useHeldSheet } from "@/ui/heldSheet";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactElement, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useFocusEffect, type Href } from "expo-router";
import { useWatchEstimate } from "@/features/useWatchEstimate";
import { jobFigures, owedByJob, wholeFigures } from "@/features/client/nextStep";
import { creditAside, moneyBack } from "@/features/contractKind";
import { canSeeProfit } from "@/nav/roles";
import { useRowWords } from "@/features/client/ClientSections";
import { rowAddress, visitRow } from "@/features/recordRows";
import { isOpenVisit } from "@/features/schedule";
import { dayOffsetOf, isoDayKey } from "@/features/calendar";
import { HeadSummary } from "@/ui/headSummary";
import { ActionRow } from "@/ui/multiValueField";
import { Icon } from "@/ui/primitives";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "@/ui/haptics";
import { rhythm, space, type StatusName, size } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { DB, Estimate, EstimateDoc } from "@/data/types";
import { deliverThenMark } from "./sendOrder";
import { I18nOverride, useI18n, type DictKey } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { asSigned, companyForPortal, portalFromEstimate } from "@/cloud/portal";
import { ChosenVariant, EstimateView } from "@/features/EstimateView";
import { identicalPair, ownAddons } from "@/features/estimate/compareOptions";
import { SignBlock, SignConsent, useConsentShown } from "@/features/SignBlock";
import { canWriteChangeOrder, hasApprovedChangeOrder } from "@/features/changeOrder/changeOrderSheetRule";
import { SignaturePad, SignaturePreview } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { profitWords } from "@/features/estimate/lineProfitWords";
import { clientDoc, issueCount, isUniversal, mainOption, mayForce, profitView, unsummed, optionTotals, withAddons, newToken, SEND_ISSUE_KINDS, sendIssues, type SendIssues } from "@/features/estimateDoc";
import { canEditEstimateTemplates, cleanEstimateTemplate, ESTIMATE_TEMPLATE_NAME_MAX, templateOfEstimate } from "@/features/estimateTemplate";
import { ContractStatement } from "@/features/ContractStatement";
import { canSignOnline, estimateFileName, estimateHtml, saveEstimatePdf } from "@/features/estimatePdf";
import { companyToday } from "@/features/zone";
import { SignedCopy } from "@/features/SignedCopy";
import { offersEstimateCopy } from "@/features/signedCopyRule";
import { beforeSend, clientLink, copyText, estimateMessage, openEmail, openSms } from "@/features/sendEstimate";
import type { GuardedUndo } from "@/data/undo";
import { canServe } from "@/features/clients";
import { estimateNotes, placeActions, softNotes, pressNote, type ModuleEstimateStore, type ModuleNote } from "@/modules/registry";
import { useModulePress } from "@/modules/ModulePlaces";
import { estimateLanguage, peopleOf } from "@/data/people";
import type { ConsentShown } from "@/data/esign";
import { termsForClient } from "@/features/estimateTerms";
import { Button, IconButton, StatusChip, TextField } from "@/ui/controls";
import { useRequiredForm } from "@/ui/requiredForm";
import { T } from "@/ui/primitives";
import { HelpButton, Menu, Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { Card, Divider, RowView, SectionTitle, useFooterShown } from "@/ui/surfaces";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { cardHint, estimateMain } from "@/features/card/mainAction";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { canChangeEstimateCategory, clientWaitsForChange, draftSendKey, draftWentOut, estimateStatusView, estimateView, isEstimateEditable, sentOnceAt } from "@/features/estimateStatus";
import { ServiceCategoryRow, ServiceCategorySheet } from "@/features/ServiceCategoryPicker";
import { canCountersign, canManageLinkAs, canSeeClientLinkOf, canSignDraftOnSite, hisWarning, mySignature } from "@/features/estimateSign";
import { EstimateReasonSheet } from "@/features/EstimateReasonSheet";
import { StatusNote } from "@/ui/statusNote";
import { cardOfEstimate } from "@/data/estimateConflict";
import { useRejectedEstimateChoice } from "./RejectedEstimateChoice";
import { UnsentEdits } from "@/features/estimate/UnsentEdits";
import { lossCheck, lossWords } from "@/features/estimate/lossCheck";
import { joinAddress } from "@/features/addressLine";
import { ClientView } from "@/features/estimate/ClientView";
import { DrawingPagePick } from "@/features/estimate/DrawingPagePick";
import { freshPages } from "@/features/estimate/freshPages";
import { photosFor, usePagePhotos } from "@/features/usePagePhotos";
import { heldWhile, useRecountHold } from "./recountHold";
import { docMoney } from "@/features/estimate/rowLine";
import { ActionList, type ActionItem } from "@/ui/actionList";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { ContactRow } from "@/ui/contactRow";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { propertyTitle } from "@/features/properties";
import { MainStep } from "@/ui/mainStep";
import { useDevice } from "@/theme/ThemeProvider";
import { hasRelatedRows } from "@/features/relatedRows";
import type { DocLang } from "@/i18n/translate";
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
  const photoOf = usePagePhotos();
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
          <Banner tone="warn" testID="est-noprice" title={t("est.np.title", { n: np!.all })} hint={t("est.np.hint")} action={{ label: t("est.np.action"), onPress: () => router.push(`/estimate/new?id=${e.id}`) }} />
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

/** #5105 (est2): who signed, then the job's visits as the detailed rows of every list and «Ещё один выезд» */
function SignedVisits({ e, jobId }: { e: Estimate; jobId?: string }) {
  const { t, day } = useI18n();
  const words = useRowWords();
  const { db, role } = useStore();
  const { c } = useTheme();
  const planner = canPlan([role]);
  const visits = jobId ? db.visits.filter((v) => v.jobId === jobId).sort((x, y) => x.start.localeCompare(y.start)) : [];
  const a = e.approval!;
  return (
    <>
      <View testID="est-signed">
      <Card>
        <RowView style={{ gap: space[2] }}>
          <Icon name="signature" s={size.iconSm} color={c.status.ok.text} />
          <T v="body" w="semibold" tone="ok" style={{ flex: 1 }}>
            {t("c5105.signedOn", { when: day(a.at), name: a.signerName })}
          </T>
        </RowView>
        {e.countersign ? (
          <T v="caption" tone="mut">
            {t("c5105.byCompany")}: <T v="caption" tone="ink">{e.countersign.signerName}</T>
          </T>
        ) : null}
        <EstimateCopy e={e} />
        {jobId && visits.length === 0 ? (
          <>
            <StatusChip status="warn" label={t("st.toSchedule")} />
            <T v="caption" tone="mut">
              {t("ue.toSchedule")}
            </T>
          </>
        ) : null}
      </Card>
      </View>
      {jobId && visits.length ? (
        <>
          <SectionTitle title={t(visits.some((v) => isOpenVisit(v)) ? "c5105.visitsPlanned" : "tab.visits")} />
          <ListGroup separate testID="est-visits">
            {visits.map((v) => (
              <GroupRow key={v.id} testID={`est-visit-${v.id}`} {...visitRow(db, v, words)} onPress={() => router.push(`/visit/${v.id}`)} />
            ))}
          </ListGroup>
          {planner ? (
            <ListGroup>
              <ActionRow testID="est-visit-another" label={t("sch.another")} icon="plus" tone="acc" inGroup onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} />
            </ListGroup>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** #5330: the client's copy of the estimate they signed, by the signature */
function EstimateCopy({ e, main }: { e: Estimate; main?: ComponentProps<typeof SignedCopy>["main"] }) {
  const { db, role } = useStore();
  return offersEstimateCopy(db, role, e) ? <SignedCopy main={main} doc={{ kind: "estimate", id: e.id }} customerId={e.customerId} lang={estimateLanguage(db, e)} /> : null;
}

/** `noPlan` — the screen's main step is «Запланировать работу» already (the estimate's screen): the card does not repeat it */
function ApprovedCard({ e, jobId, noPlan }: { e: Estimate; jobId?: string; noPlan?: boolean }) {
  const { t, day, time } = useI18n();
  const { db, role } = useStore();
  // #2016: «Запланировать» opens a screen of the planners only — the others see where the job stands, not the button
  const planner = canPlan([role]);
  const visits = jobId ? db.visits.filter((v) => v.jobId === jobId).sort((x, y) => x.start.localeCompare(y.start)) : [];
  const a = e.approval!;
  const doc = e.doc!;
  return (
    <>
      <Card status="ok">
        <StatusChip status="ok" label={t("portal.approved")} />
        <T v="body">{t("ue.approvedBy", { name: a.signerName, date: day(a.at) })}</T>
        {e.countersign ? <T v="body">{t("est.countersign.by", { name: e.countersign.signerName, date: day(e.countersign.at) })}</T> : null}
        <EstimateCopy e={e} />
        {jobId && visits.length === 0 ? (
          <>
            <StatusChip status="warn" label={t("st.toSchedule")} />
            <T v="caption" tone="mut">
              {t("ue.toSchedule")}
            </T>
            {/* v2 «одна жёлтая на экран»: beside the deposit card (its «Взять задаток» is the step first) the plan is the dark one */}
            {planner && !noPlan ? <Button label={t("sch.title")} icon="calendar" variant="secondary" onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} /> : null}
          </>
        ) : null}
        {visits.map((v) => (
          <T key={v.id} v="body" tabular>
            {t("ue.scheduledOn", { date: day(v.start), time: visitWhen(v, time, t("plan5.allDay"), false) })}
          </T>
        ))}
        {jobId && visits.length && planner ? (
          <Button label={t("sch.another")} icon="plus" variant="ghost" size="sm" onPress={() => router.push(`/job/schedule?jobId=${jobId}`)} />
        ) : null}
      </Card>
      <ClientDocSheet e={e} optionId={a.optionId} addonIds={a.addonIds} />
    </>
  );
}

/** #1304: the Terms the client reads before signing on site — the same rule as /p/ and the PDF (termsForClient) */
const clientTerms = (db: DB, e: Estimate) =>
  termsForClient(e.doc, db.company, estimateLanguage(db, e), !!e.approval || e.status === "approved" || e.status === "awaiting_countersign");

/**
 * #4822 п.Б (руководитель смены 61, design review Б1): the client's document as ONE sheet — a card from its caption «Документ клиенту ·
 * английский» (the app's language) to its end (the signature where there is one); inside — the client's language (rule 7). The same
 * sheet in every status, so the change of language always reads as meant.
 */
function ClientSheet({ lang, children }: { lang: DocLang; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <View testID="est-sheet">
      <Card>
        <View testID="est-sheet-head">
          <T v="caption" w="semibold" tone="mut">
            {t("est.sheet.title", { lang: t(`est.sheet.lang.${lang}` as DictKey) })}
          </T>
        </View>
        {children}
      </Card>
    </View>
  );
}

/** #5381: the editor, opened on one line of the card (the option that holds it) */
const openLine = (id: string, lineId: string) => router.push(`/estimate/new?id=${id}&line=${encodeURIComponent(lineId)}`);

/** a signed / declined / countersigned estimate's document — the client's sheet, read only */
function ClientDocSheet({ e, optionId, addonIds, priced, onLine }: { e: Estimate; optionId: string; addonIds: string[]; /** #5146: the technician signs it for the company — he reads the sums of what he signs */ priced?: boolean; /** #5381: never for a signed one */ onLine?: (lineId: string) => void }) {
  const { db, role } = useStore();
  const lang = estimateLanguage(db, e);
  const photoOf = usePagePhotos();
  return (
    <ClientSheet lang={lang}>
      <I18nOverride lang={lang}>
        <View testID="est-client-doc">
          <EstimateView photoOf={photoOf} doc={clientDoc(e.doc!)} optionId={optionId} addonIds={addonIds} onLine={onLine} readOnly terms={clientTerms(db, e)} noMoney={isForeign(e) || (!priced && officeEstimate(e, { role, me: db.me }))} />
        </View>
      </I18nOverride>
    </ClientSheet>
  );
}

function OnSiteSign({ e, noPriceMarks, openMarks, onActive, onLine }: { e: Estimate; /** #5314 */ openMarks?: ReadonlySet<string>; /** #4134: the lines without a price, marked «Без цены» */ noPriceMarks?: ReturnType<typeof noPriceIds>; onActive?: (on: boolean) => void; /** #5381 */ onLine?: (lineId: string) => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const doc = e.doc!;
  const [optionId, setOptionId] = useState(mainOption(doc).id);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  useEffect(() => setOptionId(mainOption(doc).id), [doc]);
  const customer = store.db.customers.find((c) => c.id === e.customerId);
  // C5 (spec 33 П23.9): the client signs on site what they would get by link — the same check first (review C5 №2)
  const [force, setForce] = useState(false);
  // #5381: a variant or an extra picked here is the client choosing before the consent — from then a line opens in place
  const [picked, setPicked] = useState(false);
  const check = beforeSend(store.db, e, { force });
  const notes = estimateNotes(store.db, e).filter((n) => !n.hold); // #5314: an open choice is the banner's; a price waiting for it stops the send by itself
  const issues = linesOrNotes(check, notes, force);
  // the phone is handed to the client: they read what /p/ and the PDF show (no hidden $0 lines, no costs), in THEIR language (rule 7)
  const clientLang = estimateLanguage(store.db, e);
  const shown = useMemo(() => clientDoc(doc), [doc]);
  const photoOf = usePagePhotos();
  // #4822 п.Б: the estimate's one document now (no «Смета» tab) — the client picks an option or an extra only where they can sign here;
  // else it reads as the document (no switches on a sent estimate the office cannot have signed on this phone)
  const signable = !issues && canCountersign(store.db, store.db.me) && canSignDraftOnSite(store.role, e.status);
  return (
    <>
      <ClientSheet lang={clientLang}>
        <I18nOverride lang={clientLang}>
          <View testID="sign-client-doc" style={{ gap: space[3] }}>
            <EstimateView photoOf={photoOf} doc={shown} optionId={optionId} onOption={signable ? (id) => { setPicked(true); setOptionId(id); } : undefined} addonIds={addonIds} onAddons={signable ? (ids) => { setPicked(true); setAddonIds(ids); } : undefined} readOnly={!signable} terms={clientTerms(store.db, e)} noPriceMarks={noPriceMarks} openMarks={openMarks} onLine={picked ? undefined : onLine} />
          </View>
        </I18nOverride>
        <Divider />
        {/* the end of the client's sheet: the signature — its title in the app's language (the master reads it), the block in the client's */}
        <View testID="onsite-sign">
          <SectionTitle title={t("est.signOnSite")} />
        </View>
        {openMarks?.size ? (
          // #5314: the choice first — said above with its button, never «Нет цены» here
          <View testID="sign-after-choice"><T v="body" tone="mut">{t("est.open.sign")}</T></View>
        ) : issues ? (
          <SendCheck
            id="sign-check"
            issues={issues.issues}
            notes={notes}
            canForce={issues.canForce}
            optionName={optionNameOf(doc)}
            onEdit={isEstimateEditable(e.status) && !officeEstimate(e, { role: store.role, me: store.db.me }) ? () => router.push(`/estimate/new?id=${e.id}`) : undefined}
            onForce={() => setForce(true)}
          />
        ) : !canCountersign(store.db, store.db.me) ? (
          <T v="body" tone="mut">
            {t("est.countersign.noRightOnSite")}
          </T>
        ) : !canSignDraftOnSite(store.role, e.status) ? (
          <View testID="sign-after-send">
            <T v="body" tone="mut">
              {t("est.signOnSite.afterSend")}
            </T>
          </View>
        ) : (
          <I18nOverride lang={clientLang}>
            {/* #5243: another client meanwhile — the name and the stroke of the first one go */}
            <ChosenVariant testID="sign-chosen" doc={shown} optionId={optionId} addonIds={addonIds} />
            <SignBlock
              company={companyForPortal(store.db, store.companyName ?? "").name}
              key={e.customerId}
              defaultName={customer?.name ?? ""}
              onActive={onActive}
              onSign={(name, svg, shown) => {
                haptics.success();
                // #5243: another client at the very moment — never «signed»
                if (!store.estimateStillOf(e.id, e.customerId)) return toast.show(t("est.rej.clientChanged.sign"), undefined, { tone: "bad" });
                const undo = store.approveEstimate(e.id, { optionId, addonIds: ownAddons(doc.options.find((o) => o.id === optionId) ?? mainOption(doc), addonIds), signerName: name, signature: svg, channel: "on_site" }, e.customerId, shown);
                toast.show(store.online ? t("est.signedToast", { name }) : t("offline.queued"), undo);
              }}
            />
          </I18nOverride>
        )}
      </ClientSheet>
    </>
  );
}

/**
 * Sending an estimate by SMS, email or its link (C5 first; «do not service» sends nothing; a taxed draft of a now tax-exempt client
 * is re-saved before it goes). The send sheet and the estimate screen's SMS · Почта · Ссылка icons share it. `force` — «Всё равно».
 */
function useSendGo(e: Estimate, force: boolean, liveToken?: string) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const customer = store.db.customers.find((c) => c.id === e.customerId);
  const company = store.companyName ?? APP_NAME;
  /** to the client in the client's language (rule 7), whatever the app language is */
  const msg = (url: string) => estimateMessage(estimateLanguage(store.db, e), { company, name: customer?.name ?? "", totalCents: e.totalCents, number: e.number, link: url, options: e.doc?.options.length ?? 1 });
  // C5 (spec 33 П23.9): «Всё равно отправить» for a test price / a line not in the measurement; never for «нет цены»
  const check = beforeSend(store.db, e, { force });
  const notes = estimateNotes(store.db, e).filter((n) => !n.hold); // #5314: an open choice is the banner's; a price waiting for it stops the send by itself
  const issues = linesOrNotes(check, notes, force);
  /** may it go at all — «do not service» sends nothing (the toast says why), notes hold it until «Всё равно»; its token and link */
  const ready = (): { token: string; url: string; seen: string; resave?: EstimateDoc } | null => {
    const pre = beforeSend(store.db, e, { force });
    if (!pre.ok) return pre.reason === "no_service" ? (toast.show(t("client.noServiceHint"), undefined, { tone: "bad" }), null) : null;
    if (notes.length && !force) return null;
    // a revoked link is replaced by a new token — the same one in the message and in the store's send (store.sendEstimate)
    // #4828: the link the server made when the sheet opened (publish_estimate_link) — never one the server has not seen
    const token = liveToken ?? (!e.linkRevokedAt && e.token ? e.token : newToken());
    // #5555: the page with the drawing goes out as it should be now, even when nothing opened the estimate since the drawing changed
    const resave = pre.resave ?? freshPages(store.db, e);
    return { token, url: clientLink(token), seen: e.customerId, ...(resave ? { resave } : {}) };
  };
  /** the store's send — into the queue at once (rule 6), its undo (rule 5); a taxed draft of a client who became «Без налога» is
   *  re-saved first (04 §12) */
  const commit = (r: { token: string; seen: string; resave?: EstimateDoc }): GuardedUndo | null => {
    // #5243: while the SMS / mail window stood open the estimate may have got another client: neither saved back to the first one nor sent
    if (!store.estimateStillOf(e.id, r.seen)) return null;
    if (r.resave) store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: r.resave, leadId: e.leadId });
    return store.sendEstimate(e.id, r.token, r.seen);
  };
  /** what goes to the client once the send is final: the SMS / mail with the link, or the link copied */
  const deliver = async (how: "sms" | "email" | "copy", url: string): Promise<boolean> => {
    try {
      if (how === "sms") await openSms(customer?.phone ?? "", msg(url).text);
      if (how === "email") await openEmail(customer?.email ?? "", msg(url).subject, msg(url).text);
      if (how === "copy") await copyText(url);
      return true;
    } catch {
      toast.show(t("err.linkSend"), undefined, { tone: "bad" });
      return false;
    }
  };
  /** true when it went (the caller clears its «Всё равно») */
  const go = async (how: "sms" | "email" | "copy"): Promise<boolean> => {
    // #1883 C-03: «отправлена» only once the SMS / mail window opened (or the link was copied — the client can sign only a sent
    // estimate, so a copied link must be live); a window that did not open sends nothing
    const q = await deliverThenMark(ready, (r) => deliver(how, r.url), (r) => ({ undo: commit(r), url: r.url }));
    if (!q) return false;
    if (!q.undo) {
      toast.show(t("estSend.sentToOther"), undefined, { tone: "bad" });
      return false;
    }
    // #2802: a sent estimate sent again by SMS / email is «Напомнить» — logged in the client's feed; «Без ответа» counts from it
    if (e.status === "sent" && how !== "copy") store.remindEstimate(e.id, how);
    // rule 6: without the network the send waits in the queue — the toast says so, not «Отправлено» (crm-reviewer, #3388)
    toast.show(how === "copy" ? t("est.linkCopiedSend") : store.online ? t("est.sentToast", { name: customer?.name ?? "" }) : t("offline.queued"), e.status === "draft" ? q.undo : undefined);
    return true;
  };
  return { customer, notes, issues, go, deliver };
}

/**
 * «Отправить клиенту» (#2218, #3388; DS §9в.3 `ActionList`): who; the check (C5) when something holds it — then no ways to send until
 * it is fixed or «Всё равно»; else the ways as rows of one list: «SMS · phone», «Email · address», «Копировать ссылку». A press sends at
 * once (MAP §13 п.1: no countdown, the press is the confirmation) and the sheet goes; the send's own toast carries «Вернуть» for a
 * draft (rule 5), so the rows carry no `done` of their own.
 */
type PublishFail = "offline" | "no_service" | "slow" | "stuck" | "server" | "client_changed" | "changed";

function SendSheet({ e, visible, onClose }: { e: Estimate; visible: boolean; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const [force, setForce] = useState(false);
  // #4828: the client's link is made LIVE on the server when the sheet opens; the ways to send wait for it (no dead link goes out)
  // #5505: refused edits, or edits not on the server yet — the live link opens another version than the one on the screen
  const hold = store.estimateSendHold(e.id);
  const card = hold === "card" ? cardOfEstimate(store.rejectedOps, e.id) : undefined;
  const choice = useRejectedEstimateChoice();
  const needsPublish = e.status === "draft" || !!e.linkRevokedAt || !e.token || !!hold;
  const [made, setLink] = useState<{ state: "making" | "ready" | PublishFail; token?: string; of?: string }>({ of: e.customerId, state: needsPublish && store.mode === "cloud" ? "making" : "ready", ...(needsPublish ? {} : { token: e.token }) });
  useEffect(() => {
    if (!visible || !needsPublish) return;
    let live = true;
    const of = e.customerId;
    setLink({ state: "making", of });
    void store.publishEstimateLink(e.id, of).then((r) => {
      if (!live) return;
      setLink(r.ok ? { state: "ready", token: r.token, of } : { state: r.reason, of });
      // #5243: another client on the server — read him, the sheet then makes his link
      if (!r.ok && r.reason === "client_changed") void store.refresh();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, e.id, e.customerId, store.online, !!card]);
  // #5243: a link is of the client it was made for — another one now: not ready, never his beside the other's name
  const link: typeof made = made.of !== e.customerId ? { state: "making" } : made.state === "ready" && hold ? { state: card ? "changed" : "making" } : made;
  const { customer, notes, issues, go: send } = useSendGo(e, force, link.state === "ready" ? link.token : undefined);
  const close = () => {
    setForce(false);
    onClose();
  };
  /** the row closes the sheet itself (ActionList); the send goes into the queue at once (rule 6) and its toast says what happened */
  const go = (how: "sms" | "email" | "copy") => {
    if (link.state !== "ready" || store.estimateSendHold(e.id)) return;
    // #5461: the sheet is closed by now, the SMS is not open yet — no draft is counted again until the estimate is marked sent
    void heldWhile(() => send(how));
  };
  // while the link is not ready (or could not be made) the ways are pale with the reason (ActionItem.dim)
  const why = link.state === "ready" ? undefined : t(`estSend.${link.state}` as DictKey);
  const lang = estimateLanguage(store.db, e);
  const loss = e.doc ? lossCheck(e.doc, seeCosts(store.db, store.role, store.mode)) : null;
  // #5146 (the picture v3): two variants the client cannot tell apart — a word, never a stop
  const twins = e.doc ? identicalPair(e.doc.options, Object.fromEntries(e.doc.options.map((o) => [o.id, optionTotals(e.doc!, o).total]))) : null;
  /** what the client gets (rule 7: the client's language), shown before the press — a draft has no link yet — the words say it comes with the send; three lines at most (the whole page is «Как увидит клиент») */
  const preview = estimateMessage(lang, { company: store.companyName ?? APP_NAME, name: customer?.name ?? "", totalCents: e.totalCents, number: e.number, link: (link.state === "ready" ? link.token : e.token) ? clientLink((link.state === "ready" ? link.token : e.token)!) : t("ue.sendWays.linkLater"), options: e.doc?.options.length ?? 1 }).text;
  const ways: ActionItem[] = [
    ...(customer?.phone ? [{ key: "sms", title: `${t("ue.sendSms")} · ${customer.phone}`, subtitle: t("ue.sendWays.smsHint"), icon: "sms" as const, dim: why, onPress: () => go("sms") }] : []),
    ...(customer?.email ? [{ key: "email", title: `${t("ue.sendEmail")} · ${customer.email}`, subtitle: t("ue.sendWays.emailHint"), icon: "mail" as const, dim: why, onPress: () => go("email") }] : []),
    { key: "copy", title: t("est.menu.copyLink"), icon: "link", dim: why, onPress: () => go("copy") }, // one word with the «⋯» menu (design-reviewer, #3388)
  ];
  /** «Как увидит клиент ›» — a separate screen (the sheet closes first); only when there is a link (spec 35 §4д п.10). What goes out
   *  NOW (#5381): the editor's `ClientView` over the estimate as it stands — `/p/<token>` of one changed and not sent again says «being
   *  updated» to everyone, its owner too. An old estimate without a document — its `/p/` page */
  const [looking, setLooking] = useState(false);
  /** another window opens once this sheet has gone: iOS shows none over a leaving one (#5505) */
  const afterClose = useRef<(() => void) | null>(null);
  // #5461: what goes out is what was seen when «Отправить» was pressed
  useRecountHold(visible || looking);
  const look: ActionItem[] = link.state === "ready" && link.token ? [{ key: "look", title: t("ue.sendWays.preview"), icon: "eye", next: true, screen: true, onPress: () => (e.doc ? setLooking(true) : router.push(`/p/${link.token}`)) }] : [];
  return (
    <>
      {e.doc ? <ClientView visible={looking} estimateId={e.id} existing={e} doc={e.doc} title={e.title} customer={customer} property={store.db.properties.find((p) => p.id === e.propertyId)} leadId={e.leadId} onClose={() => setLooking(false)} /> : null}
      {choice.dialog}
      <Sheet
        visible={visible}
        onClose={close}
        onExited={() => {
          const then = afterClose.current;
          afterClose.current = null;
          then?.();
        }}
        title={t("ue.send")}
        help={{ body: t("c5280.sheet.sendEstimate") }}
      >
        <View style={{ gap: space[3] }}>
          <T v="caption" tone="mut">
            {[customer?.name, t(`ue.sendWays.lang.${lang}` as DictKey)].filter(Boolean).join(" · ")}
          </T>
          {/* #1832 (founder 02.12: «запрещать не надо, но нужно предупреждать»): the estimate in the red — a `warn` line here, never a second
              window at the send (DS Б3); only for who sees costs */}
          {loss ? (
            <View testID="send-loss">
              <StatusNote tone="warn">{t("est.loss.note", { what: lossWords(loss, t, docMoney) })}</StatusNote>
            </View>
          ) : null}
          {/* a module's word that holds nothing (#3557 «Длины по фото, примерно»): one line and its way out */}
          {softNotes(store.db, e).map((n) => (
            <StatusNote key={`${n.module}-${n.id}`} testID={`send-note-${n.id}`} tone="warn" action={n.action ? { label: t(n.action.labelKey), testID: `send-note-${n.id}-go`, onPress: () => { close(); router.push(n.action!.href as never); } } : undefined}>
              {t(n.labelKey, n.params)}
            </StatusNote>
          ))}
          {twins ? (
            <StatusNote
              tone="warn"
              testID="send-same"
              action={
                isEstimateEditable(e.status)
                  ? {
                      label: t("ue.edit"),
                      testID: "send-same-edit",
                      onPress: () => {
                        close();
                        router.push(`/estimate/new?id=${e.id}&option=${twins[1].id}`);
                      },
                    }
                  : undefined
              }
            >
              {t("est5146.var.twins", { a: twins[0].name, b: twins[1].name })}
            </StatusNote>
          ) : null}
          {card ? (
            <StatusNote
              tone="warn"
              testID="send-changed"
              action={{
                label: choice.can(card) ? choice.label(card) : t("c5526.send.open"),
                testID: "send-changed-go",
                onPress: () => {
                  afterClose.current = () => {
                    if (choice.can(card)) void choice.choose(card);
                    else router.push("/triage" as never);
                  };
                  close();
                },
              }}
            >
              {t("c5526.send.card")}
            </StatusNote>
          ) : issues ? (
            <SendCheck
              id="send-check"
              onLeave={close}
              onChoose={chooseOf(estimateNotes(store.db, e), close)}
              issues={issues.issues}
              notes={notes}
              canForce={issues.canForce}
              optionName={optionNameOf(e.doc)}
              onEdit={
                isEstimateEditable(e.status)
                  ? () => {
                      close();
                      router.push(`/estimate/new?id=${e.id}`);
                    }
                  : undefined
              }
              onForce={() => setForce(true)}
            />
          ) : (
            <>
              <View testID="send-preview">
                <Card>
                  <T v="body" numberOfLines={3}>{preview}</T>
                </Card>
              </View>
              {look.length ? <ActionList label={t("ue.sendWays.preview")} items={look} testID="send-look" /> : null}
              {/* the group's own head (DS §12 GroupedList; «Одна ДС» №4), not a free text line */}
              <View style={{ gap: rhythm.headGap }}>
                <GroupHead title={t("ue.sendWays.title")} />
                <ActionList label={t("ue.sendWays.title")} items={ways} testID="send" />
              </View>
            </>
          )}
          {store.mode === "demo" ? (
            <StatusNote tone="warn">{t("ue.demoLink")}</StatusNote>
          ) : null}
        </View>
      </Sheet>
    </>
  );
}

const NO_ISSUES: SendIssues = { open: [], noPrice: [], testPrice: [], gone: [] };
/** what the check shows: the lines' issues (C5), else the modules' words until «Всё равно» (C5b, spec 33 П23.11) */
function linesOrNotes(check: ReturnType<typeof beforeSend>, notes: readonly ModuleNote[], force: boolean): { issues: SendIssues; canForce: boolean } | null {
  if (!check.ok) return check.reason === "lines" ? check : null;
  return notes.length && !force ? { issues: NO_ISSUES, canForce: true } : null;
}

/** C5b: a module's word on the estimate — warn, icon + word (rule 2), the module's way out (e.g. «Обновить из замера») */
function ModuleNoteCard({ n, readOnly }: { n: ModuleNote & { module: string }; /** not this person's to change (#5146): the word without its button */ readOnly?: boolean }) {
  const { t } = useI18n();
  const store = useStore();
  const toast = useToast();
  // #537: a module's way out in place (`run`, one press + «Вернуть») or its address (`action`)
  const btn = readOnly ? undefined : (n.run ?? n.action);
  const press = () => {
    const r = pressNote(n, store as unknown as ModuleEstimateStore);
    if (!r) return;
    if ("go" in r) router.push(r.go as never);
    else toast.show(t(r.say), r.undo);
  };
  return (
    <Card status="warn">
      <View testID={`module-${n.module}-${n.id}`} style={{ gap: space[2] }}>
        <View style={{ flexDirection: "row" }}>
          <StatusChip status="warn" label={t(n.labelKey, n.params)} />
        </View>
        <T v="caption" tone="mut">
          {t(n.hintKey, n.params)}
        </T>
        {btn ? (
          <View testID={`module-${n.module}-${btn.id}`} style={{ flexDirection: "row" }}>
            <Button label={t(btn.labelKey)} icon={btn.icon} variant="secondary" onPress={press} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const CHECK_WORD = { open: "est.open.line", noPrice: "ue.src.noPrice", testPrice: "ue.check.samplePrices", gone: "ue.src.gone" } as const;

/** C5: what stops a send — by kind, icon + word + count and the lines' names (rule 2); a way out in one tap. */
/** the option a line is in, when there is more than one (a blank name → its number) */
const optionNameOf = (doc: Estimate["doc"]) => (id: string) => {
  const opts = doc?.options ?? [];
  if (opts.length < 2) return "";
  const i = opts.findIndex((o) => o.id === id);
  return opts[i]?.name.trim() || `#${i + 1}`;
};

/** #5314: the way to what is not chosen, straight from the check: the module's own window */
const chooseOf = (notes: readonly ModuleNote[], close?: () => void) => {
  const h = notes.find((n) => n.hold)?.hold;
  return h ? () => { close?.(); router.push(h.href as never); } : undefined;
};
function SendCheck({ id, issues, canForce, onChoose, optionName, onEdit, onLeave, onForce, notes = [], forceLabel = "ue.check.force", titles = ["ue.check.review", "ue.check.blocked"] }: { id: "send-check" | "sign-check" | "pdf-check"; issues: SendIssues; canForce: boolean; /** #5314: «Выбрать материалы» */ onChoose?: () => void; optionName: (id: string) => string; onEdit?: () => void; /** #5555: a note's own way out is another screen: the sheet the check is in closes first */ onLeave?: () => void; onForce: () => void; notes?: readonly ModuleNote[]; forceLabel?: DictKey; titles?: [DictKey, DictKey] }) {
  const { t } = useI18n();
  // #5314: only a choice is missing — the choice is the way out, not a price typed into the estimate
  const pick = issues.open.length > 0 && onChoose;
  const onlyOpen = !!pick && issueCount(issues) === issues.open.length;
  return (
    <View testID={id} style={{ gap: space[2] }}>
      <View testID={`${id}-${canForce ? "review" : "blocked"}`}>
        <T v="heading">{t(canForce ? titles[0] : titles[1])}</T>
      </View>
      {SEND_ISSUE_KINDS.filter((k) => issues[k].length).map((k) => (
        <View key={k} testID={`${id}-${k}`} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row" }}>
            <StatusChip status={k === "noPrice" || k === "open" ? "bad" : "warn"} label={`${t(CHECK_WORD[k])} · ${issues[k].length}`} />
          </View>
          <T v="caption" tone="mut">
            {issues[k].map((l) => (optionName(l.optionId) ? `${l.name} (${optionName(l.optionId)})` : l.name)).join(", ")}
          </T>
        </View>
      ))}
      {notes.map((n) => (
        <View key={`${"module" in n ? String(n.module) : ""}-${n.id}`} testID={`${id}-module`} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row" }}>
            <StatusChip status="warn" label={t(n.labelKey, n.params)} />
          </View>
          <T v="caption" tone="mut">
            {t(n.hintKey, n.params)}
          </T>
          {n.inCheck && n.action && onEdit ? (
            <View testID={`${id}-${n.action.id}`} style={{ flexDirection: "row" }}>
              <Button label={t(n.action.labelKey)} icon={n.action.icon} variant="secondary" size="sm" onPress={() => { onLeave?.(); router.push(n.action!.href as never); }} />
            </View>
          ) : null}
        </View>
      ))}
      <T v="caption" tone="mut">
        {t(onlyOpen ? "est.open.send" : !canForce ? "ue.check.noPriceHint" : issueCount(issues) > 0 ? "ue.check.forceHint" : "ue.check.moduleHint")}
      </T>
      {/* two ways on from the check — in one row, never one under another (the founder; DS §7.3 `ButtonPair keepRow`: long words wrap inside) */}
      {(() => {
        const edit = pick || onEdit ? { label: t(pick ? "est.open.chooseAll" : "ue.check.edit"), icon: pick ? undefined : ("pencil" as const), variant: "secondary" as const, onPress: pick || onEdit! } : null;
        const force = canForce ? { label: t(forceLabel), icon: forceLabel === "ue.check.force" ? ("send" as const) : ("invoice" as const), variant: "secondary" as const, onPress: onForce! } : null;
        const main = edit ?? force;
        return main ? <ButtonPair main={main} second={edit ? force : null} equal keepRow ids={{ main: `${id}-${edit ? (pick ? "choose" : "edit") : "force"}`, second: `${id}-force` }} /> : null;
      })()}
      <Divider />
    </View>
  );
}

/** an older estimate signed on site (#5161): the E-SIGN consent, then the field — no name asked, the server keeps the client's own */
function LegacySign({ company, onSign }: { company: string | null | undefined; onSign: (path: string, shown: ConsentShown) => void }) {
  const shown = useConsentShown();
  const [consent, setConsent] = useState(false);
  return (
    <SignConsent company={company} value={consent} onChange={setConsent}>
      <StackBackGestureOff />
      <SignaturePad consent="est.signConsent" onConfirm={(path) => onSign(path, shown)} />
    </SignConsent>
  );
}

/** Older quick estimates (no universal doc): lines + on-site signature. */
function LegacyBody({ e, closed }: { e: Estimate; /** no prices to read and nothing to sign here (another's deal; the technician — until he opens the signature) */ closed?: boolean }) {
  const store = useStore();
  const { t, money } = useI18n();
  const toast = useToast();
  const customer = store.db.customers.find((c) => c.id === e.customerId);
  const q = (msg: string) => (store.online ? msg : t("offline.queued"));
  return (
    <>
      <SectionTitle title={t("est.lines")} />
      <Card>
        {e.lines?.length ? (
          e.lines.map((l, i) => (
            <View key={`${l.name}-${i}`}>
              {i > 0 ? <Divider /> : null}
              <RowView style={{ justifyContent: "space-between", minHeight: size.controlMdPhone }}>
                <T v="body" tone={l.optional ? "mut" : "ink"} style={{ flex: 1 }}>
                  {l.name} × {l.qty}
                  {l.optional ? ` (${t("est.optional")})` : ""}
                </T>
                <T v="body" tabular>
                  {cashOr(!!closed, l.totalCents, money)}
                </T>
              </RowView>
            </View>
          ))
        ) : (
          <T v="body" tone="mut">
            {t("est.noLines")}
          </T>
        )}
      </Card>
      {closed && e.status !== "draft" ? null : isForeign(e) ? null : (e.status === "draft" || e.status === "sent") && !canCountersign(store.db, store.db.me) ? (
        <Card>
          <T v="body" tone="mut">
            {t("est.countersign.noRightOnSite")}
          </T>
        </Card>
      ) : e.status === "draft" && !canSignDraftOnSite(store.role, e.status) ? (
        // #1126: a tech has a draft signed only after the office sends it (the server signs a sent, locked version only)
        <Card>
          <View testID="est-sign-after-send">
            <T v="body" tone="mut">
              {t("est.signOnSite.afterSend")}
            </T>
          </View>
        </Card>
      ) : e.status === "draft" || e.status === "sent" ? (
        <>
          <SectionTitle title={t("est.signOnSite")} />
          <Card>
            <View testID="est-sign-on-site">
              {/* the client holds the phone: the block is in THEIR language (rule 7), as OnSiteSign's */}
              <I18nOverride lang={estimateLanguage(store.db, e)}>
                <LegacySign
                  company={companyForPortal(store.db, store.companyName ?? "").name}
                  key={e.customerId}
                  onSign={(path, shown) => {
                    haptics.success();
                    if (!store.estimateStillOf(e.id, e.customerId)) return toast.show(t("est.rej.clientChanged.sign"), undefined, { tone: "bad" });
                    toast.show(q(t("est.signedToast", { name: customer?.name ?? "" })), store.signEstimate(e.id, path, e.customerId, shown));
                  }}
                />
              </I18nOverride>
            </View>
          </Card>
        </>
      ) : e.status === "awaiting_countersign" ? (
        <CountersignCard e={e} />
      ) : null}
    </>
  );
}

/**
 * S8b (docs/specs/07 §2.2 А, §7.1): the client signed — an employee signs the contract for the company in their own name.
 * Wave E2a: drawn with a finger; the saved signature, the sheet and «My signature» come in E2b.
 */
/** `onAsk` — the screen holds «Не подписывать — изменить» and «Отказать» (in its «⋯», `ReasonSheets`): the card does not draw them */
function CountersignCard({ e, onAsk, savedInStep }: { e: Estimate; onAsk?: (k: "reopen" | "decline") => void; /** #4822 п.Б: the screen's step signs with the saved signature — the card does not say it again (rule 34) */ savedInStep?: boolean }) {
  const store = useStore();
  const { t, day, money } = useI18n();
  const toast = useToast();
  const [sheet, setSheet] = useState<"reopen" | "decline" | null>(null);
  const me = store.db.members.find((m) => m.id === store.db.me);
  const a = e.approval;
  const company = store.companyName ?? APP_NAME;
  const option = a && e.doc ? e.doc.options.find((o) => o.id === a.optionId)?.name ?? "" : "";
  const manage = canManageLinkAs(store.db, store.db.me, store.role);
  const mine = mySignature(store.db, store.db.me);
  const pad = canCountersign(store.db, store.db.me);
  // #5372: with the pad on the card the copy stands in ONE row with its «Подписать договор»
  const copyInRow = pad && offersEstimateCopy(store.db, store.role, e);
  return (
    <>
      <SectionTitle title={t("est.countersign.title")} />
      <Card status="warn">
        <StatusChip status="warn" label={t("est.awaitingCountersign")} />
        <T v="body">{a?.at ? t("est.countersign.clientSigned", { name: a.signerName, date: day(a.at) }) : t("est.countersign.clientSignedNoDate")}</T>
        {a ? (
          <T v="caption" tone="mut" tabular>
            {t("est.countersign.summary", { option, total: money(a.totalCents), deposit: money(a.depositCents) })}
          </T>
        ) : null}
        {pad ? (
          <>
            <T v="body" w="semibold">
              {a?.channel === "on_site" ? t("est.countersign.onSite", { company }) : t("est.countersign.asYou", { name: me?.name ?? "", company })}
            </T>
            {hisWarning(store.db, store.db.me) ? (
              <StatusNote tone="warn">{t("est.countersign.hisWarning")}</StatusNote>
            ) : null}
            {mine && !savedInStep ? (
              <>
                <SignaturePreview svg={mine.svg} label={t("est.sig.title")} />
                <Button
                  label={t("est.countersign.useSaved")}
                  icon="check"
                  full
                  onPress={() => {
                    haptics.success();
                    toast.show(store.online ? t("est.countersign.done") : t("offline.queued"), store.countersignEstimate(e.id, { savedId: mine.id }));
                  }}
                />
              </>
            ) : null}
            <T v="caption" tone="mut">
              {mine ? t("est.countersign.orDraw") : t("est.countersign.becomesSaved")}
            </T>
            <StackBackGestureOff />
            <SignaturePad
              label={t("est.countersign.padLabel")}
              needText={t("est.countersign.padNeed")}
              consent={null}
              confirmLabel={t("est.countersign.sign")}
              confirmRow={copyInRow ? (confirm) => <EstimateCopy e={e} main={confirm} /> : undefined}
              onConfirm={(path) => {
                haptics.success();
                const undo = store.countersignEstimate(e.id, path);
                toast.show(store.online ? t("est.countersign.done") : t("offline.queued"), undo);
              }}
            />
          </>
        ) : (
          <T v="body" tone="mut">
            {t("est.countersign.noRight")}
          </T>
        )}
        {/* #5330: a secondary step — never before the company's signature; with the pad it is in the pad's row (#5372) */}
        {copyInRow ? null : <EstimateCopy e={e} />}
        {/* director and office: change it (back to draft) or decline — both with a reason; a tech does not see these */}
        {manage && !onAsk ? (
          <RowView style={{ flexWrap: "wrap" }}>
            <Button label={t("est.reopen.button")} icon="pencil" variant="secondary" size="sm" onPress={() => setSheet("reopen")} />
            <Button label={t("est.decline.button")} icon="close" variant="ghost" size="sm" onPress={() => setSheet("decline")} />
          </RowView>
        ) : null}
      </Card>
      {onAsk ? null : <ReasonSheets e={e} sheet={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

/** «Не подписывать — изменить» (back to a draft, then the editor) and «Отказать» — both with a reason (the director and the office) */
function ReasonSheets({ e, sheet, onClose }: { e: Estimate; sheet: "reopen" | "decline" | null; onClose: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  return (
    <>
      <EstimateReasonSheet
        visible={sheet === "reopen"}
        onClose={onClose}
        title={t("est.reopen.button")}
        hint={t("est.reopen.hint")}
        confirmLabel={t("est.reopen.button")}
        onConfirm={(reason) => {
          toast.show(t("est.reopen.done"), store.reopenEstimate(e.id, reason));
          router.push(`/estimate/new?id=${e.id}`);
        }}
      />
      <EstimateReasonSheet
        visible={sheet === "decline"}
        onClose={onClose}
        title={t("est.decline.button")}
        hint={t("est.decline.hint")}
        confirmLabel={t("est.decline.button")}
        required
        onConfirm={(reason) => toast.show(t("est.decline.done"), store.declineCountersign(e.id, reason))}
      />
    </>
  );
}

/** E2b: the company declined after the client signed; the reason is for the team only. */
function DeclinedCard({ e }: { e: Estimate }) {
  const { t } = useI18n();
  return (
    <Card status="bad">
      <StatusChip status="bad" label={e.declinedText ? t("est.declined.title") : t("st.declined")} />
      {e.declinedText ? (
        <T v="body" tone="mut">
          {t("est.declined.reason", { text: e.declinedText })}
        </T>
      ) : null}
    </Card>
  );
}

/** «Сохранить как шаблон» (spec 07 §7.1, §11): a name, then the estimate without client, property, lead or signatures */
function SaveTemplateSheet({ e, onClose, visible, onExited }: { e: Estimate; onClose: () => void; visible: boolean; onExited: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [name, setName] = useState(e.title);
  const [done, setDone] = useState(false);
  const save = () => {
    if (done || !name.trim()) return;
    const tpl = templateOfEstimate(store.db, e, name);
    if (!tpl) return;
    // what the server would refuse is never queued: say so instead of «сохранён»
    if (!cleanEstimateTemplate(tpl)) {
      toast.show(t("est.tpl.cannot"), undefined, { tone: "bad" });
      return;
    }
    setDone(true);
    const undo = store.saveEstimateTemplate(tpl);
    toast.show(store.online ? t("est.tpl.saved", { name: name.trim() }) : t("offline.queued"), undo);
    onClose();
  };
  return (
    <Sheet visible={visible} onExited={onExited} onClose={onClose} title={t("est.tpl.saveAs")}>
      <View testID="est-tpl-save-sheet" style={{ gap: space[3] }}>
        <T v="caption" tone="mut">{t("est.tpl.saveHint")}</T>
        <View testID="est-tpl-save-name">
          <TextField type="text" required label={t("est.tpl.name")} value={name} onChangeText={(v) => setName(v.slice(0, ESTIMATE_TEMPLATE_NAME_MAX))} />
        </View>
        <View testID="est-tpl-save">
          <Button label={t("est.tpl.saveAs")} icon="copy" full disabled={!name.trim() || done} onPress={save} />
        </View>
      </View>
    </Sheet>
  );
}
