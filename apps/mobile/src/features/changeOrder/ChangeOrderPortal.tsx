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
import { acceptChangeOrderPortal, declineChangeOrderPortal, type ChangeOrderPortalData } from "@/cloud/changeOrderPortal";
import { SignaturePad } from "@/features/SignaturePad";
import { shownLineQty } from "@/features/jobLines";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { Button, StatusChip } from "@/ui/controls";
import { useToast } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { Card, Divider, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { creditDueKey, creditGoneKey, creditRows, creditThen, earlierDueKey, earlierWaits, payWayText, showsPay } from "./jobTotal";
import { creditText } from "@/features/contractKind";
import { refundLines } from "@/features/payments/creditNote";
import { portalJobTotal } from "./portalJobTotal";
import { ToggleRow } from "@/ui/toggleRow";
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
  const [consent, setConsent] = useState(false);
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
      toast.show(changeOrderPortalFail(t, e));
      setConsent(false);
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
  const sign = (svg: string) =>
    void answer(async () => {
      if (data.source === "local" && data.id) {
        const r = store.approveChangeOrder(data.id, "portal", svg);
        if (!r.ok) throw localFail(r.reason);
      } else await acceptChangeOrderPortal(token, svg, data.amountCents);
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

  const memoBelow = approved && !!data.creditNote;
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
                {`${shownLineQty(l.quantity)}${l.unit ? ` ${l.unit}` : ""} × ${money(l.unitPriceCents)}`}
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
        <View testID="cop-signed">
          <Card status="ok">
            <StatusChip status="ok" label={t("chg.p.signedTitle")} />
            {data.approvedAt ? <T v="body">{t("chg.p.signedOn", { date: day(data.approvedAt) })}</T> : null}
          </Card>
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
                {/* #5093: total − paid − credit = left, on the client's page too */}
                {creditRows(jobTotal, "client").map((x) => (
                  <View key={x.word} testID="cop-job-credited">
                    <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                      <T v="body" style={{ flex: 1 }}>{t(x.word)}</T>
                      <T v="body" tabular>{creditText(x.cents, money)}</T>
                    </RowView>
                  </View>
                ))}
                <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                  <T v="body" w="semibold" style={{ flex: 1 }}>{t(jobTotal.pending ? "chg.p.leftIf" : "chg.p.left")}</T>
                  <T v="body" w="semibold" tabular>{money(jobTotal.pay.leftCents)}</T>
                </RowView>
                {jobTotal.pay.goneCents > 0 ? (
                  <View testID="cop-job-credit-gone">
                    <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                      <T v="body" style={{ flex: 1 }}>{t(creditGoneKey(jobTotal.pay))}</T>
                      <T v="body" tabular>{money(jobTotal.pay.goneCents)}</T>
                    </RowView>
                  </View>
                ) : null}
                {/* its credit memo's card below says the same sum — not twice, unless the lines here would not add up without it */}
                {jobTotal.pay.creditDueCents > 0 && (!memoBelow || jobTotal.pay.goneCents > 0 || jobTotal.pay.earlierDueCents > 0) ? (
                  <View testID="cop-job-due">
                    <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                      <T v="body" w="semibold" style={{ flex: 1 }}>{t(creditDueKey(jobTotal, "client"))}</T>
                      <T v="body" w="semibold" tabular>{money(jobTotal.pay.creditDueCents)}</T>
                    </RowView>
                  </View>
                ) : null}
                {/* #5139: what is left of the earlier change orders' notes — apart: the card below is this one's only */}
                {jobTotal.pay.earlierDueCents > 0 ? (
                  <View testID="cop-job-due-earlier">
                    <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                      <T v="body" w="semibold" style={{ flex: 1 }}>{t(earlierDueKey(jobTotal.pay, "client"))}</T>
                      <T v="body" w="semibold" tabular>{money(jobTotal.pay.earlierDueCents)}</T>
                    </RowView>
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
          {/* what becomes of the credit; its own card below says it once it is there */}
          {creditThen(jobTotal) && (!memoBelow || earlierWaits(jobTotal)) ? (
            <View testID="cop-job-credit-then">
              <T v="caption" tone="mut">{t("c5093.then.client")}</T>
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
      {approved && data.creditNote ? (
        <View testID="cop-credit">
          <Card status={data.creditNote.remainingCents > 0 && !data.creditNote.autoCredit ? "info" : "ok"}>
            <T v="caption" tone="mut">{`${t("cn.title")} ${data.creditNote.number}`}</T>
            {/* read down the column: the credit, what became of it, what is still theirs (crm review of #5192) */}
            {[
              { id: "cop-credit-total", label: t("cn.p.total"), cents: data.creditNote.amountCents },
              ...refundLines(data.creditNote).map((x) => ({ id: x.word === "mny.refund.inTransit" ? "cop-credit-on-way" : "cop-credit-refunded", label: t(x.word), cents: x.cents })),
              ...(data.creditNote.appliedCents > 0 ? [{ id: "cop-credit-applied", label: t("cn.doc.applied", { number: data.creditNote.appliedTo.join(", ") }), cents: data.creditNote.appliedCents }] : []),
            ].map((x) => (
              <View key={x.id} testID={x.id}>
                <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                  <T v="body" style={{ flex: 1 }}>{x.label}</T>
                  <T v="body" tabular>{money(x.cents)}</T>
                </RowView>
              </View>
            ))}
            <Divider />
            <View testID={data.creditNote.remainingCents > 0 && data.creditNote.autoCredit ? "cop-credit-next" : "cop-credit-owed"}>
              <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
                <T v="heading" style={{ flex: 1 }}>{t(data.creditNote.remainingCents > 0 && data.creditNote.autoCredit ? "cn.doc.next" : "cn.p.left")}</T>
                <T v="title" tabular>{money(data.creditNote.remainingCents)}</T>
              </RowView>
            </View>
            {data.creditNote.remainingCents > 0 && !data.creditNote.autoCredit ? (
              <T v="caption" tone="mut">{t("c5093.then.client")}</T>
            ) : null}
          </Card>
        </View>
      ) : null}
      {data.status === "sent" || canSignAfter ? (
        <View key={round} testID="cop-sign" style={{ gap: space[3] }}>
          <T v="body">{canSignAfter ? t("chg.p.signAfter") : t("chg.p.ask")}</T>
          {/* E-SIGN consent: off by default, the full text as its label (as the estimate's page, spec 56 §3 row 1) */}
          <ToggleRow testID="cop-consent" label={t("portal.consent")} value={consent} onChange={setConsent} />
          <T v="caption" tone="mut">
            {t("chg.signConsent")}
          </T>
          {/* #2329: a finger drawing near the left edge must not swipe the page back */}
          <StackBackGestureOff />
          <SignaturePad consent={null} label={t("visit.signHere")} confirmLabel={t("chg.signBtn")} disabled={!consent || busy} onConfirm={sign} />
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
