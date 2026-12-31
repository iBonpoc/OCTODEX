/**
 * «Доп. работы №N» — the card of one change order (#3131 В3б; spec 82 §7, spec 75 §5), on the Object template (rule 29): the header
 * with its status (icon + word), the sum and «Работа ›»; under the name how the client agreed; the lines read-only, the totals,
 * «Связано». The main step by the status: a draft — «Отправить клиенту» (В2 #3730); sent — «Подпись клиента»; approved — «PDF
 * клиенту». «⋯»: PDF, «Удалить черновик» (red; a toast «Вернуть», rule 5). The tech sees no sums (spec 82 §7).
 * «Одна ДС» №4: макет В3б 02.12, поправки 1–3 (4 — #3754).
 */
import { useHelp } from "@/features/help/useHelp";
import { recordLine } from "@/ui/recordLine";
import { APP_NAME } from "@/config/product";
import { router, useLocalSearchParams } from "expo-router";
import { dec, roundCents, sumCents } from "@octo/estimating-engine";
import { NO_UNDO, type GuardedUndo } from "@/data/undo";
import type { IconKey } from "@/ui/primitives";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { docLanguageFor } from "@/data/people";
import { changeOrderNotHis, coSignedVia } from "@/data/changeOrders";
import { companyForPortal } from "@/cloud/portal";
import { I18nOverride, useI18n } from "@/i18n";
import { canSeeJob } from "@/features/access";
import * as Clipboard from "expo-clipboard";
import { clientLink } from "@/features/sendEstimate";
import { NextInvoiceCredit } from "@/features/payments/NextInvoiceCredit";
import { canWriteChangeOrder, cardSteps, changeOrderView, newInvoiceCents, seesJobMoney, signCents, type CardStep } from "@/features/changeOrder/changeOrderSheetRule";
import { changeOrderHtml } from "@/features/docPdf";
import { changeOrderJobTotal, creditThen, creditThenKey, payRows, payWayText, showsPay } from "@/features/changeOrder/jobTotal";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { shownLineQty } from "@/features/jobLines";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet, useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { StatusNote } from "@/ui/statusNote";
import { Card, Divider, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { ObjectScreen } from "@/ui/templates";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { ChangeOrderSign } from "@/features/changeOrder/ChangeOrderSign";
import type { ConsentShown } from "@/data/esign";
import { tFor } from "@/i18n/translate";
import { haptics } from "@/ui/haptics";
import { answerText, byCents, minusMoney, qtyPrice, qtyText } from "@/features/changeOrder/signedChangeWords";
import { ChangeOrderSend } from "@/features/changeOrder/ChangeOrderSend";
import { linkGone, linkMade, useIdleLinks } from "@/features/changeOrder/linkIdle";
import { ButtonPair } from "@/ui/pairs";
import { Collapsible } from "@/ui/collapsible";
import { DeclineSheet } from "@/features/changeOrder/DeclineSheet";
import { SignedCopy, SignedCopyHost } from "@/features/SignedCopy";
import { offersChangeOrderCopy } from "@/features/signedCopyRule";

/** #5161: the lines under «Оплачено» — what became of the credit, what is left to pay, what is left to give back */
const PAY_ROW = { credit: { id: "co-job-credited", icon: "receipt" }, left: { id: "co-job-left", icon: "wallet" }, due: { id: "co-job-credit", icon: "clients" } } as const;

export default function ChangeOrderScreen() {
  return (
    <SignedCopyHost>
      <ChangeOrderView />
    </SignedCopyHost>
  );
}

function ChangeOrderView() {
  const { id, send: sendNow } = useLocalSearchParams<{ id: string; send?: string }>();
  const store = useStore();
  const { db } = store;
  const { t, money, day } = useI18n();
  const help = useHelp("changeOrder");
  const toast = useToast();
  const [signing, setSigning] = useState(false);
  const [declining, setDeclining] = useState(false);
  // #5522: the sheet that made the link leads here with the ways to send it open
  const [sending, setSending] = useState(sendNow === "1");
  // …once: a reload or «Назад» to this address does not open it again
  useEffect(() => { if (sendNow) router.setParams({ send: undefined }); }, [sendNow]);
  const idleHere = useIdleLinks().includes(id);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/jobs"));
  const co = (db.changeOrders ?? []).find((c) => c.id === id);
  const job = co ? db.jobs.find((j) => j.id === co.jobId) : undefined;
  if (!co || !job || !canSeeJob(db, { role: store.role, mode: store.mode, me: db.me }, job.id))
    return (
      <Screen title={t("chg.title")} back={back}>
        <Empty icon="hammer" title={t("chg.notFound")} testID="co-not-found" />
      </Screen>
    );
  // another person's deal of a salesman: its sums are not real (#4986)
  // (#5146: or its prices did not come — a person made office before the first reload)
  const showMoney = seesJobMoney(db, store.role, job.id) && !co.priceHidden;
  // made on this phone and not sent: never «ждём ответа» of a client who has nothing to answer
  const idle = co.status === "sent" && idleHere;
  const v = { ...changeOrderView(co), ...(idle ? { l: "chg.link.ready" as const } : {}) };
  const title = t("chg.row", { n: co.seq ?? 1 });
  const est = job.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const cust = db.customers.find((c) => c.id === job.customerId);
  const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
  const how =
    co.status === "approved"
      ? [
          // #5332: «Согласовано устно» is the status word over the name already — here only who said it
          coSignedVia(co) === "on_site" ? t("chg.how.signed") : coSignedVia(co) === "portal" ? t("chg.how.portal") : co.approvalMethod === "manual" ? cust?.name : t("chg.how.verbal", { name: cust?.name ?? "" }),
          co.approvedAt ? day(co.approvedAt) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : co.status === "sent"
        ? (idle ? null : t("chg.how.waiting"))
        : co.status === "declined"
          ? [t("chg.how.declined"), co.declinedAt ? day(co.declinedAt) : null, co.declinedReason?.trim() || null].filter(Boolean).join(" · ")
          : t("chg.how.draft");
  // the client's copy in THEIR language (rule 7)
  const pdf = () =>
    saveEstimatePdf(
      changeOrderHtml(db, co, companyForPortal(db, store.companyName ?? APP_NAME), { lang: docLanguageFor(db, { customerId: job.customerId, sentAt: co.approvedAt ?? co.declinedAt }) }),
      `${title} ${co.number ?? ""}`.trim(),
    ).catch(() => toast.show(t("err.pdfSave"), undefined, { tone: "bad" }));
  const remove = () => {
    said(t("chg.removed"), store.deleteChangeOrder(co.id));
    back();
  };
  // the steps by the status and the role — the rule is cardSteps (test/changeOrderSheet.test.ts)
  const steps = cardSteps({ status: co.status, approvalMethod: co.approvalMethod, signed: !!coSignedVia(co), role: store.role, canWrite: canWriteChangeOrder(db, store.role, job.id), showMoney, sumUnknown: co.amountHidden, notHis: changeOrderNotHis(co) });
  const STEP: Record<CardStep, { label: string; icon: IconKey; destructive?: true; ownAsk?: true; undoable?: true }> = {
    sign: { label: t("chg.way.onSite"), icon: "signature" },
    agree: { label: t("chg.way.manual"), icon: "userCheck" },
    pdf: { label: co.status === "approved" ? t("chg.pdfToClient") : t("ue.pdf"), icon: "invoice" },
    send: { label: t("chg.sendMenu"), icon: "send" },
    link: { label: t("chg.copyLink"), icon: "copy" },
    decline: { label: t("chg.declineMenu"), icon: "close", destructive: true, ownAsk: true },
    revoke: { label: t("chg.revoke"), icon: "link", destructive: true, undoable: true },
    delete: { label: t("chg.delete"), icon: "trash", destructive: true, undoable: true },
  };
  const main = steps.main ? { key: steps.main, label: STEP[steps.main].label } : null;
  // a replay (a second tap: nothing sent, NO_UNDO) says nothing — no toast without «Вернуть» over the real one (code review К1 п.2)
  const said = (msg: string, undo: GuardedUndo) => (undo === NO_UNDO ? undefined : toast.show(store.online ? msg : t("offline.queued"), undo));
  // В3б-2b (#3768): «Отправить клиенту» — the draft is sent (its link is the server's); «Вернуть» takes it back (rule 5)
  const send = () => {
    const r = store.sendChangeOrder(co.id);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`), undefined, { tone: "bad" });
    // the link shows the sums: who sees none leaves it to the office
    if (!showMoney) return said(t("chg.sentDone"), r.undo);
    void linkMade(co.id, r.undo === NO_UNDO ? undefined : r.undo);
    setSending(true);
  };
  // «Скопировать ссылку» of a sent one: the live link from the server (it only reads); none offline — say so, never a dead one
  const copyLink = async () => {
    const tok = await store.changeOrderLink(co.id);
    // none: offline — say so; online — the server has no live link for it (answered, closed meanwhile): not «no connection»
    if (!tok) return toast.show(store.online ? t("chg.linkNone") : t("chg.linkWait"), undefined, { tone: "bad" });
    const copied = await Clipboard.setStringAsync(clientLink(tok)).then(
      () => true,
      () => false,
    );
    if (copied) void linkGone(co.id);
    toast.show(copied ? t("ue.linkCopied") : t("chg.copyFail"), undefined, copied ? undefined : { tone: "bad" });
  };
  // В2 (#3730): «Отозвать ссылку» (office) — the link stops, a draft again
  const revoke = () => {
    const r = store.revokeChangeOrderLink(co.id);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`), undefined, { tone: "bad" });
    said(t("chg.revoked"), r.undo);
  };
  // spec 82 §4.3: the office writes down the client's «no» said by phone (one line of why); «Вернуть» takes it back (rule 5)
  const decline = (reason: string | undefined) => {
    const r = store.declineChangeOrder(co.id, reason);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`), undefined, { tone: "bad" });
    setDeclining(false);
    said(t("chg.declined"), r.undo);
  };
  // «Подпись клиента» of a sent one: the client signs on this phone, over «Total +$X» in THEIR language (#3744, rule 7)
  const sign = (svg: string, shown: ConsentShown) => {
    const r = store.approveChangeOrder(co.id, "on_site", svg, shown);
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`), undefined, { tone: "bad" });
    haptics.success();
    setSigning(false);
    said(t("chg.signed"), r.undo);
  };
  // the client's «yes» by their word (by phone, or here): as the sheet's «Клиент согласился»; «Вернуть» takes it back (rule 5)
  const agree = () => {
    const r = store.approveChangeOrder(co.id, "manual");
    if (!r.ok) return toast.show(t(`chg.err.${r.reason}`), undefined, { tone: "bad" });
    haptics.success();
    said(t("chg.agreed"), r.undo);
  };
  const onMain = (k: string) => (k === "pdf" ? void pdf() : k === "agree" ? agree() : setSigning(true));
  const items = steps.more.map((k) => ({ ...STEP[k], key: k, label: k === "pdf" ? t("ue.pdf") : STEP[k].label, testID: `co-act-${k}` }));
  // the lines the client sees and that count: an optional one only when chosen (as the PDF and the total)
  const shown = co.lines.filter((l) => l.clientVisible !== false && (!l.isOptional || l.selected));
  // a made one: what changes no sum stands folded (who sees no sums — all of it)
  const { paid, zero } = showMoney && co.lines.some((l) => l.made) ? byCents(shown) : { paid: shown, zero: [] as typeof shown };
  const office = store.role === "director" || store.role === "dispatcher";
  const clientLang = docLanguageFor(db, { customerId: job.customerId, sentAt: co.approvedAt ?? co.declinedAt });
  const lang = tFor(clientLang);
  const signSum = signCents(co);
  const sub = sumCents([co.amountCents, -co.taxCents]);
  // #3866 (spec 82 §14.3 Ф4, Ф5): the client's yes makes a new invoice that goes to them at once — said over the step
  const newInvoice = (co.status === "draft" || co.status === "sent") && canWriteChangeOrder(db, store.role, job.id) ? newInvoiceCents(db, job.id, co.amountCents) : null;
  // the office's view of the job total — sums only to who sees money (the tech: none)
  const jobTotal = showMoney ? changeOrderJobTotal(db, co, t, "office") : null;
  const yesNote = newInvoice === null ? undefined : showMoney ? t("chg.newInvoice", { amount: money(newInvoice) }) : t("chg.newInvoiceNoSum");
  // #5372: signed — «PDF клиенту» and the client's copy stand in ONE row in the content, the step's place; else the step as ever
  const copyTo = job.customerId && offersChangeOrderCopy(db, store.role, co) ? job.customerId : undefined;
  const answer = answerText(t, co);
  const paired = !!copyTo && main?.key === "pdf";
  return (
    <ObjectScreen help={help}
      testID="co-screen"
      back={back}
      header={{
        testID: "co-head",
        // DS §12.13 Д-шапка-8, вариант B (#3892, #3975): big — what the extra work is (its reason), «Доп. работы №1 · CO-0001»
        // over it; no reason yet — «Доп. работы №1» big, the number in the line over it
        title: co.reason?.trim() || title,
        record: co.reason?.trim() ? recordLine(title, co.number) : co.number || undefined,
        status: { name: v.s, label: t(v.l), draft: v.d },
        amount: showMoney ? signed(co.amountCents) : undefined,
        meta: [],
        link: { label: job.title, onPress: () => router.push(`/job/${job.id}`) },
        labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) },
      }}
      statusLine
      // «Одна ДС» №4 (DS §1751 п.1, #2995): the sum first in the status line, as the invoice; the tech — no sum
      // #3975: the number is in the line over the name — not said twice in the status line
      subtitle={[showMoney ? signed(co.amountCents) : null, how].filter(Boolean).join(" · ")}
      main={main && !paired && !steps.second ? { label: main.label, onPress: () => onMain(main.key), testID: "co-main", ...(yesNote && (main.key === "agree" || main.key === "sign") ? { reason: yesNote, note: true } : {}) } : undefined}
      sections={[]}
      section=""
      onSection={() => {}}
      sectionsLabel={t("chg.lines")}
      more={items}
      onMore={(k) => {
        if (k === "pdf") void pdf();
        else if (k === "delete") remove();
        else if (k === "revoke") revoke();
        else if (k === "send") send();
        else if (k === "link") void copyLink();
        else if (k === "decline") setDeclining(true);
        else if (k === "agree") agree();
        else if (k === "sign") setSigning(true);
      }}
    >
      {paired && main ? <SignedCopy doc={{ kind: "changeOrder", id: co.id }} customerId={copyTo} lang={clientLang} main={{ label: main.label, icon: STEP.pdf.icon, onPress: () => onMain(main.key), testID: "co-main" }} /> : null}
      {/* #5522: the client's «yes» and «no» side by side — both are an answer to write down */}
      {main && steps.second ? (
        <View testID="co-answers" style={{ gap: space[2] }}>
          <ButtonPair keepRow main={{ label: main.label, onPress: () => onMain(main.key), testID: "co-main" }} second={{ label: STEP[steps.second].label, onPress: () => setDeclining(true), testID: "co-no" }} />
          {yesNote ? <View testID="co-main-reason"><T v="caption" tone="mut">{yesNote}</T></View> : null}
        </View>
      ) : null}
      {idle && steps.more.includes("link") ? <StatusNote tone="warn" testID="co-link-idle" action={{ label: t("chg.sendMenu"), onPress: () => setSending(true), testID: "co-link-send" }}>{t("chg.link.idle")}</StatusNote> : null}
      {/* what the extra work is for (design review п.3): the reason as written, under the step */}
      {/* (a made one: «Remove D3» is the name over it already) */}
      {co.reason?.trim() && !co.lines.some((l) => l.made) ? (
        <View testID="co-reason">
          <T v="body">{co.reason.trim()}</T>
        </View>
      ) : null}
      {/* #5330: the client's copy of what they signed, by the word of the signature (under the name) */}
      {copyTo && !paired ? <SignedCopy doc={{ kind: "changeOrder", id: co.id }} customerId={copyTo} lang={clientLang} /> : null}
      {/* #5522: made in the drawing — what it and the sum are while the client has not said yes */}
      {answer ? <StatusNote tone="info" testID="co-answer">{answer}</StatusNote> : null}
      {co.status === "sent" && !office && canWriteChangeOrder(db, store.role, job.id) ? <View testID="co-no-office"><T v="caption" tone="mut">{t("chg.declineOffice")}</T></View> : null}
      <SectionTitle title={t("chg.lines")} />
      <ListGroup testID="co-lines" inset={16}>
        {paid.map((l) => (
          <GroupRow
            key={l.id}
            compact
            title={l.name}
            // the tech: «Кол-во: 1» until the line keeps its unit (#3754 — then «1 ea»); a bare «1» read as a line number
            subtitle={showMoney ? qtyPrice(t, l, money) : `${t("ue.qty")}: ${qtyText(t, l)}`}
            value={showMoney ? minusMoney(money, roundCents(dec(l.quantity).mul(l.unitPriceCents))) : undefined}
          />
        ))}
      </ListGroup>
      {zero.length ? (
        <Collapsible testID="co-zero" title={t("chg.sig.zero")} count={zero.length}>
          <ListGroup testID="co-lines-zero" inset={16}>
            {zero.map((l) => <GroupRow key={l.id} compact title={l.name} subtitle={qtyText(t, l)} />)}
          </ListGroup>
        </Collapsible>
      ) : null}
      {showMoney ? (
        <Card>
          {/* «Подытог» only with a tax: else it is the total twice (Одна ДС №4, as the estimate) */}
          {co.taxCents ? (
            <>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body" tone="mut">{t("job5.lines.subtotal")}</T>
                <T v="body" tabular>{money(sub)}</T>
              </RowView>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body" tone="mut">{t("chg.tax")}</T>
                <T v="body" tabular>{money(co.taxCents)}</T>
              </RowView>
              <Divider />
            </>
          ) : null}
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading">{t("chg.total")}</T>
            <T v="title" tabular>{signed(co.amountCents)}</T>
          </RowView>
        </Card>
      ) : null}
      {/* #5161: the client's yes makes a new invoice — the office sees what comes off it by itself */}
      {newInvoice !== null && showMoney ? <NextInvoiceCredit jobId={job.id} amountCents={newInvoice} testID="next-credit-co" /> : null}
      {/* #4918 (CA B&P §7159): what the job total is made of around this change order — the same model as its PDF, the office's
          words; the estimate is «Связано» below (one action, one place), an earlier change order opens itself */}
      {jobTotal ? (
        <>
          <ListGroup title={t("inv.parts.title")} testID="co-job-total">
            {jobTotal.rows.map((r) => (
              <GroupRow
                key={r.key}
                compact
                testID={`co-job-total-${r.kind === "co" ? `co-${r.id}` : r.kind}`}
                lead={{ icon: r.kind === "base" ? "estimate" : r.kind === "total" ? "money" : "hammer" }}
                title={r.name}
                {...(r.number ? { subtitle: r.number } : {})}
                wrap
                value={r.kind === "co" || r.kind === "this" ? signed(r.cents) : money(r.cents)}
                {...(r.kind === "co" && r.id ? { chevron: true, onPress: () => router.push(`/change-order/${r.id}`) } : {})}
              />
            ))}
            {/* the payments only once something is paid or credited: else «what is left» is the new total twice (design / crm review);
                waiting — what is left counts this change order too, «if they approve»; #5093: total − paid − credit = left */}
            {showsPay(jobTotal) ? (
              <>
                <GroupRow compact testID="co-job-paid" lead={{ icon: "payment" }} title={t("chg.tot.paid")} value={money(jobTotal.pay.paidCents)} />
                {payRows(jobTotal, "office", money).map((x) => (
                  <GroupRow key={x.word} compact wrap testID={PAY_ROW[x.key].id} lead={{ icon: PAY_ROW[x.key].icon }} title={t(x.word)} value={x.text} />
                ))}
              </>
            ) : null}
          </ListGroup>
          {creditThen(jobTotal) ? (
            <View testID="co-job-credit-then">
              <T v="caption" tone="mut">{t(creditThenKey(jobTotal, "office"))}</T>
            </View>
          ) : null}
          {/* the document's number never breaks at its hyphen («INV-» / «0102»): a word joiner after it, as the PDF's .nw */}
          {jobTotal.way ? (
            <View testID="co-job-total-how">
              <T v="caption" tone="mut">{payWayText(jobTotal.way, t, (jobTotal.way.number ?? "").replace(/-/g, "-\u2060"), "office")}</T>
            </View>
          ) : null}
        </>
      ) : null}
      {/* the job is the header's «Работа ›» link: «Связано» holds what it does not say — the main estimate */}
      {/* not the tech's: the estimate's screen is the office's (crm review п.10) */}
      {est && showMoney ? <SectionTitle title={t("chg.related")} /> : null}
      <ListGroup testID="co-related" inset={16}>
        {est && showMoney ? <GroupRow compact lead={{ icon: "estimate" }} title={est.number ?? est.title ?? t("cc.kind.estimate")} subtitle={t("chg.baseEstimate")} onPress={() => router.push(`/estimate/${est.id}`)} /> : null}
      </ListGroup>
      {/* the client holds the phone: the whole sheet in THEIR language (rule 7, #3646) — what, which lines, the total (#3744) */}
      <Sheet visible={signing && signSum !== null} onClose={() => setSigning(false)} title={lang("chg.signTitle")}>
        <View testID="co-sign" style={{ gap: space[3] }}>
          <T v="heading">{[lang("chg.row", { n: co.seq ?? 1 }), co.number].filter(Boolean).join(" · ")}</T>
          {co.reason?.trim() ? <T v="body">{co.reason.trim()}</T> : null}
          {shown.map((l) => (
            <RowView key={l.id} style={{ justifyContent: "space-between" }}>
              <T v="body" style={{ flex: 1 }}>{`${l.name} × ${shownLineQty(l.quantity)}`}</T>
            </RowView>
          ))}
          <Divider />
          <RowView style={{ justifyContent: "space-between" }}>
            <T v="heading">{lang("chg.total")}</T>
            <T v="title" tabular>
              {signSum === null ? "" : signed(signSum)}
            </T>
          </RowView>
          <I18nOverride lang={clientLang}>
            <ChangeOrderSign company={companyForPortal(store.db, store.companyName ?? "").name} key={`${job.customerId}:${signSum}`} testID="co-consent" onSign={sign} />
          </I18nOverride>
        </View>
      </Sheet>
      {job.customerId && showMoney ? <ChangeOrderSend co={co} customerId={job.customerId} lang={clientLang} visible={sending && co.status === "sent"} onClose={() => setSending(false)} /> : null}
      <DeclineSheet visible={declining} onClose={() => setDeclining(false)} onSave={decline} />
    </ObjectScreen>
  );
}
