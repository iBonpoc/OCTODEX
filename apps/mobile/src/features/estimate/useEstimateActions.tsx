import { APP_NAME } from "@/config/product";
import { seeCosts } from "@/features/access";
import { cashOr, isForeign } from "@/features/foreignDeal";
import { officeEstimate } from "@/features/techPrices";
import { useHeldSheet } from "@/ui/heldSheet";
import { useState } from "react";
import { router } from "expo-router";
import { useWatchEstimate } from "@/features/useWatchEstimate";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { asSigned, portalFromEstimate } from "@/cloud/portal";
import { issueCount, isUniversal, mayForce, profitView, sendIssues } from "@/features/estimateDoc";
import { canEditEstimateTemplates } from "@/features/estimateTemplate";
import { canSignOnline, estimateFileName, estimateHtml, saveEstimatePdf } from "@/features/estimatePdf";
import { companyToday } from "@/features/zone";
import { clientLink } from "@/features/sendEstimate";
import { canServe } from "@/features/clients";
import { estimateNotes } from "@/modules/registry";
import { Sheet, useToast } from "@/ui/overlays";
import { estimateView, sentOnceAt } from "@/features/estimateStatus";
import { canCountersign, canManageLinkAs, canSeeClientLinkOf } from "@/features/estimateSign";
import { photosFor, usePagePhotos } from "@/features/usePagePhotos";
import { optionNameOf, chooseOf, SendCheck } from "@/features/estimate/send/SendCheck";
import { canEditEstimate } from "@/features/estimate/estimateScreen";
import { SendSheet } from "@/features/estimate/send/SendSheet";
import { SaveTemplateSheet } from "@/features/estimate/card/SaveTemplateSheet";

export type EstAction = "edit" | "client" | "template" | "pdf" | "revoke";

/**
 * What the estimate's screen (`EstimateObject`) and the panel beside the list on 1280 (`EstimateCardBody`) share: who may do what,
 * the PDF with its C5 check, «⋯»'s actions and the sheets they open (send, PDF check, «Сохранить как шаблон»).
 */
export function useEstimateActions(e: Estimate, o: { openSend?: boolean; /** what «Изменить» does here; none — the editor opens (a screen that is the editor itself has its own) */ onEdit?: () => void } = {}) {
  const { openSend } = o;
  const onEdit = o.onEdit ?? (() => router.push(`/estimate/new?id=${e.id}`));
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
  const canEdit = canEditEstimate(e, { role: store.role, me: db.me });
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
    if (k === "edit") onEdit();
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
              onEdit();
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
