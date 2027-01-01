/**
 * The client's page of a change order (/p/<token>; #3131 В3б-2b, spec 82 §4.3): what the extra work is, its lines and total, and
 * the client's answer — sign (E-SIGN consent, the shared pad) or decline (one line of why). The page is in the CLIENT's language
 * (rule 7: the caller wraps it in I18nOverride). Shared parts only (rule 29). The demo signs through the store; the cloud — by
 * the link on the server (it checks the sum the client saw). Never a cost: the data carries none.
 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { sumCents } from "@octo/estimating-engine";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { acceptChangeOrderPortal, declineChangeOrderPortal, type ChangeOrderPortalData, signedPaper } from "@/cloud/changeOrderPortal";
import { docDay, signedChangeOrderHtml } from "@/features/docPdf";
import { estimateFileName, saveEstimatePdf } from "@/features/estimatePdf";
import { shownLineQty } from "@/features/jobLines";
import { Button, StatusChip } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { creditThen, creditThenKey, payRows, payWayText, showsPay } from "./jobTotal";
import { backRows, noteBack } from "@/features/contractKind";
import { portalJobTotal, signedJobTotal } from "./portalJobTotal";
import type { ConsentShown } from "@/data/esign";
import { ChangeOrderSign } from "./ChangeOrderSign";
import { DeclineSheet } from "./DeclineSheet";
import { changeOrderPortalFail } from "./changeOrderPortalFail";

export function ChangeOrderPortal({ data, token, back, reload }: { data: ChangeOrderPortalData; token: string; back?: () => void; reload: () => void }) {
  const store = useStore();
  const { t, money, day } = useI18n();
  // #4918 PR В: the job total around this change order — the page is in the client's language (I18nOverride, rule 7)
  const jobTotal = (() => {
    // never let the server's numbers take the client's page down: no block instead (code review)
    try {
      return portalJobTotal(data, t);
    } catch {
      return null;
    }
  })();
  const toast = useToast();
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  // a second press while the first one answers does nothing (a ref: the state of the press's own render may be stale)
  const busyRef = useRef(false);
  // a refused signature starts over: the consent off, the pad clean (the sum may have changed — review К1 п.1)
  const [round, setRound] = useState(0);
  const title = data.number ?? (data.seq ? t("chg.row", { n: data.seq }) : t("chg.p.title"));
  // one minus sign for every sum on the page (U+2212), as the card
  const amt = (c: number) => `${c < 0 ? "−" : ""}${money(Math.abs(c))}`;
  const signed = (c: number) => `${c < 0 ? "−" : "+"}${money(Math.abs(c))}`;
  const subtotal = sumCents([data.amountCents, -data.taxCents]);
  // the office agreed it by the client's word: the client may still sign it (spec 82 §4.3, signature_added); known only when the
  // server says how it was approved (#3797) — until then a neutral «agreed», never «signed»
  const approved = data.status === "approved";
  const canSignAfter = approved && data.approvalMethod === "verbal" && data.signed === false;

  const answer = async (act: () => Promise<void> | void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await act();
      toast.show(t("chg.p.sent"));
      reload();
    } catch (e) {
      toast.show(changeOrderPortalFail(t, e), undefined, { tone: "bad" });
      setRound((n) => n + 1);
      // the refusal may mean the change order moved on (signed elsewhere, link ended, job closed): show it as it is now
      reload();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  // the demo's store refusals in the client's words, as the server's (no «Try again.» for an ended link)
  const localFail = (reason: string) => new Error(reason === "below_billed" ? reason : "change order: the link is not valid");
  const sign = (svg: string, shown: ConsentShown) =>
    void answer(async () => {
      if (data.source === "local" && data.id) {
        const r = store.approveChangeOrder(data.id, "portal", svg, shown);
        if (!r.ok) throw localFail(r.reason);
      } else await acceptChangeOrderPortal(token, svg, data.amountCents, shown);
    });
  const decline = (why: string | undefined) => {
    setDeclining(false);
    void answer(async () => {
      if (data.source === "local" && data.id) {
        const r = store.declineChangeOrder(data.id, why);
        if (!r.ok) throw localFail(r.reason);
      } else await declineChangeOrderPortal(token, why);
    });
  };

  // #5330: the signed copy the consent promises — only when the server gives the signature
  const copy = data.signedCopy;
  const pdf = async () => {
    if (!copy) return;
    // the paper is built inside the try: a bad answer of the server says so too, never a press without an answer
    try {
      const paper = signedPaper(data);
      // #5378: the view's buttons — in the language of the client's page
      await saveEstimatePdf(signedChangeOrderHtml(paper, copy, signedJobTotal(data, tFor(paper.lang)), { lang: paper.lang }), estimateFileName({ number: data.number, customer: { name: copy.signerName } }), data.lang);
    } catch {
      toast.show(t("err.pdfSave"), undefined, { tone: "bad" });
    }
  };

  // #5161: the card does not repeat the refunds the table above shows; with nothing to say it is not drawn
  const memo = approved ? data.creditNote : undefined;
  const memoRefunds = memo && !(jobTotal && showsPay(jobTotal) && jobTotal.pay.back) ? backRows(noteBack(memo), "client") : [];
  const memoBelow = !!memo && (memo.remainingCents > 0 || memo.appliedCents > 0 || memoRefunds.length > 0);
  return (
    <Screen title={data.company.name || t("chg.p.title")} back={back} subtitle={t("chg.p.title")}>
      {/* the office opening the demo's link on its own phone: the same note as the estimate's page («так видит клиент») */}
      {data.source === "local" && back ? (
        <T v="caption" tone="mut">
          {t("portal.preview")}
        </T>
      ) : null}
      <View testID="cop-head">
        <Card>
          <T v="heading">{title}</T>
          {data.estimateNumber ? (
            <T v="body" tone="mut">
              {t("chg.p.forEstimate", { n: data.estimateNumber })}
            </T>
          ) : null}
          {data.jobTitle ? <T v="body">{data.jobTitle}</T> : null}
          {data.reason ? <T v="body">{data.reason}</T> : null}
        </Card>
      </View>
      <View testID="cop-lines">
        <Card>
          {data.lines.map((l, i) => (
            <View key={l.id} style={{ gap: space[1] }}>
              {i > 0 ? <Divider /> : null}
              <T v="body" w="semibold">
                {l.name}
              </T>
              {l.description ? (
                <T v="caption" tone="mut">
                  {l.description}
                </T>
              ) : null}
              <T v="caption" tone="mut" tabular>
                {l.rest ? money(l.unitPriceCents) : `${shownLineQty(l.quantity)}${l.unit ? ` ${l.unit}` : ""} × ${money(l.unitPriceCents)}`}
              </T>
            </View>
          ))}
          <Divider />
          {data.taxCents ? (
            <>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body">{t("ue.subtotal")}</T>
                <T v="body" tabular>
                  {amt(subtotal)}
                </T>
              </RowView>
              <RowView style={{ justifyContent: "space-between" }}>
                <T v="body">{t("chg.tax")}</T>
                <T v="body" tabular>
                  {amt(data.taxCents)}
                </T>
              </RowView>
            </>
          ) : null}
          <View testID="cop-total">
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="heading">{t("chg.total")}</T>
              <T v="title" tabular>
                {signed(data.amountCents)}
              </T>
            </RowView>
          </View>
        </Card>
      </View>

      {approved && data.signed ? (
        <View testID="cop-signed" style={{ gap: space[3] }}>
          <Card status="ok">
            <StatusChip status="ok" label={t("chg.p.signedTitle")} />
            {/* #5330: the day of the signature itself, on the company's clock; an older server tells only when it was agreed */}
            {copy ? <T v="body">{t("chg.p.signedOn", { date: docDay(copy.signedAt, copy.company.timezone) })}</T> : data.approvedAt ? <T v="body">{t("chg.p.signedOn", { date: day(data.approvedAt) })}</T> : null}
          </Card>
          {copy ? (
            <View testID="cop-pdf">
              <Button label={t("est.portal.downloadSigned")} icon="invoice" variant="secondary" full onPress={() => void pdf()} />
            </View>
          ) : null}
        </View>
      ) : approved ? (
        <View testID="cop-agreed">
          <Card status="ok">
            <StatusChip status="ok" label={t("chg.p.agreedTitle", { company: data.company.name })} />
            {data.approvedAt ? <T v="body">{t("chg.p.agreedOn", { date: day(data.approvedAt) })}</T> : null}
          </Card>
        </View>
      ) : data.status === "declined" ? (
        <View testID="cop-declined">
          <Card status="neutral">
            <StatusChip status="neutral" label={t("chg.p.declinedTitle")} />
            {data.declinedAt ? <T v="body">{t("chg.p.declinedOn", { date: day(data.declinedAt) })}</T> : null}
          </Card>
        </View>
      ) : null}
      {/* #4918 PR В (CA B&P §7159): what the job total is made of — the same model as the PDF, the client's words */}
      {jobTotal ? (
        <View testID="cop-job-total" style={{ gap: space[2] }}>
          <SectionTitle title={t("inv.parts.title")} />
          <Card>
            {jobTotal.rows.map((r, i) => (
              <View key={r.key} testID={`cop-job-total-${r.kind === "co" ? `co-${r.number ?? r.key}` : r.kind}`} style={{ gap: space[2] }}>
                {r.kind === "total" ? <Divider /> : i > 0 ? <Divider /> : null}
                <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                  <T v={r.kind === "total" ? "heading" : "body"} style={{ flex: 1 }}>
                    {r.label}
                  </T>
                  {/* the job's total as the estimate page's (PortalContractParts): heading + title (design review) */}
                  <T v={r.kind === "total" ? "title" : "body"} tabular>
                    {r.kind === "co" || r.kind === "this" ? signed(r.cents) : money(r.cents)}
                  </T>
                </RowView>
              </View>
            ))}
            {/* the payments only once something is paid or credited (else «what is left» is the new total twice); the sum in the
                column on the right, as every row above (design / crm review) */}
            {showsPay(jobTotal) ? (
              <View testID="cop-job-pay" style={{ gap: space[2] }}>
                <Divider />
                <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                  <T v="body" style={{ flex: 1 }}>{t("chg.p.paid")}</T>
                  <T v="body" tabular>{money(jobTotal.pay.paidCents)}</T>
                </RowView>
                {/* #5093, #5161: what became of the credit, then what is left; its credit memo's card below says the same sum owed — not twice */}
                {payRows(jobTotal, "client", money, memoBelow).map((x) => (
                  <View key={x.word} testID={x.key === "credit" ? "cop-job-credited" : x.key === "due" ? "cop-job-due" : "cop-job-left"}>
                    <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                      <T v="body" w={x.key === "credit" ? undefined : "semibold"} style={{ flex: 1 }}>{t(x.word)}</T>
                      <T v="body" w={x.key === "credit" ? undefined : "semibold"} tabular>{x.text}</T>
                    </RowView>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
          {/* what becomes of the credit; its own card below says it once it is there */}
          {creditThen(jobTotal) && !memoBelow ? (
            <View testID="cop-job-credit-then">
              <T v="caption" tone="mut">{t(creditThenKey(jobTotal, "client"))}</T>
            </View>
          ) : null}
          {/* the document's number never breaks at its hyphen (a word joiner after it, as the PDF's .nw) */}
          {jobTotal.way ? (
            <View testID="cop-job-how">
              <T v="caption" tone="mut">{payWayText(jobTotal.way, t, (jobTotal.way.number ?? "").replace(/-/g, "-\u2060"))}</T>
            </View>
          ) : null}
        </View>
      ) : null}
      {/* #3866 (spec 82 §14.3 Ф4, Ф5): the yes made a new invoice — sent to the client at once; here it is, with its payment */}
      {approved && data.invoice ? (
        <View testID="cop-invoice">
          <Card>
            <T v="caption" tone="mut">{t("chg.p.invoice")}</T>
            <RowView style={{ justifyContent: "space-between" }}>
              <T v="body" w="semibold">{data.invoice.title}</T>
              <T v="title" tabular>{money(data.invoice.totalCents)}</T>
            </RowView>
            {data.invoice.paid ? (
              <StatusChip status="ok" label={t("chg.p.invoicePaid")} />
            ) : data.invoice.dueDate ? (
              <T v="body">{t("chg.p.invoiceDue", { date: day(data.invoice.dueDate) })}</T>
            ) : null}
            {data.invoice.payToken ? (
              <View testID="cop-invoice-pay">
                <Button label={t("chg.p.invoicePay")} onPress={() => router.push(`/p/${data.invoice!.payToken}`)} />
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}
      {/* #3867 (spec 82 §15.7): a minus past what the client paid — what is owed to them, then what became of it */}
      {memoBelow && data.creditNote ? (
        <View testID="cop-credit">
          <Card status={data.creditNote.remainingCents > 0 && !data.creditNote.autoCredit ? "info" : "ok"}>
            <T v="caption" tone="mut">{`${t("cn.doc.title")} ${data.creditNote.number}`}</T>
            {data.creditNote.remainingCents > 0 && !data.creditNote.autoCredit ? (
              <View testID="cop-credit-owed">
                <T v="body" w="semibold">{t(data.creditNote.payBack ? "c5161.p.payBack" : "chg.creditNoteClient", { amount: money(data.creditNote.remainingCents) })}</T>
              </View>
            ) : null}
            {/* #5161: handed over and sent apart, when the server tells it */}
            {memoRefunds.map((x) => (
              <View key={x.word} testID={`cop-credit-${x.word.split(".")[1] === "back" ? "refunded" : x.word.split(".")[1]}`}>
                <T v="body">{`${t(x.word)}: ${money(x.cents)}`}</T>
              </View>
            ))}
            {data.creditNote.appliedCents > 0 ? (
              <View testID="cop-credit-applied">
                <T v="body">{`${t("cn.doc.applied", { number: data.creditNote.appliedTo.join(", ") })}: ${money(data.creditNote.appliedCents)}`}</T>
              </View>
            ) : null}
            {data.creditNote.remainingCents > 0 && data.creditNote.autoCredit ? (
              <View testID="cop-credit-next">
                <T v="body">{`${t("cn.doc.next")}: ${money(data.creditNote.remainingCents)}`}</T>
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}
      {data.status === "sent" || canSignAfter ? (
        <View key={round} testID="cop-sign" style={{ gap: space[3] }}>
          <T v="body">{canSignAfter ? t("chg.p.signAfter") : t("chg.p.ask")}</T>
          {/* E-SIGN consent first; the field and the button only after it (the estimate's page, #5146) */}
          <ChangeOrderSign company={data.company.name} testID="cop-consent" busy={busy} onSign={sign} />
          {data.status === "sent" ? (
            <View testID="cop-decline">
              <Button label={t("chg.p.decline")} variant="ghost" onPress={() => setDeclining(true)} />
            </View>
          ) : null}
        </View>
      ) : null}
      {data.company.phone ? (
        <T v="caption" tone="mut">
          {t("chg.p.call", { company: data.company.name, phone: data.company.phone })}
        </T>
      ) : null}
      <DeclineSheet visible={declining} onClose={() => setDeclining(false)} onSave={decline} words={{ title: "chg.p.declineTitle", save: "chg.p.declineSave", why: "chg.p.declineWhy" }} />
    </Screen>
  );
}

/** an ended link (revoked, a draft again, the job gone) or a closed company: no document — only who to call (as the estimate's) */
export function ChangeOrderGone({ data, back }: { data: ChangeOrderPortalData; back?: () => void }) {
  const { t } = useI18n();
  const company = data.company.name;
  const closed = data.status === "closed";
  return (
    <Screen title={company || t("chg.p.title")} back={back}>
      <View testID="cop-gone">
        <Card status={closed ? "neutral" : "warn"}>
          <StatusChip status={closed ? "neutral" : "warn"} label={closed ? t("fr8.portal.closedChip") : t("est.portal.invalid")} />
          {closed ? <T v="body">{t("fr8.portal.closed", { company })}</T> : null}
          {data.company.phone && !closed ? <T v="body">{t("chg.p.call", { company, phone: data.company.phone })}</T> : null}
        </Card>
      </View>
    </Screen>
  );
}
