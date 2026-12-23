import { APP_NAME } from "@/config/product";
import { paymentWayName } from "@/features/payments/payWays";
import { openThen } from "@/features/sendOrder";
import { recordLine } from "@/ui/recordLine";
import { findJob } from "@/data/jobs";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router } from "expo-router";
import { canOpen } from "@/nav/roles";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Invoice } from "@/data/types";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { companyForPortal } from "@/cloud/portal";
import { invoiceChip } from "@/features/ContractStatement";
import { invoiceHeadFact } from "@/features/invoice/invoiceNext";
import { invoiceHtml, invoiceMessage, invoicePageToken, paymentHow } from "@/features/docPdf";
import { invoiceLanguage, invoiceRemindLanguage, peopleOf } from "@/data/people";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { clientLink, copyText, openEmail, openSms } from "@/features/sendEstimate";
import { invoiceBalance } from "@/features/invoiceStatus";
import { remindersOf } from "@/features/invoiceRemind";
import { DOC_LANG_LABEL } from "@/i18n/translate";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { propertyTitle } from "@/features/properties";
import { useVoidInvoice } from "@/features/invoice/VoidInvoice";
import { initialsOf, invoiceStep } from "@/features/invoice/moneySummary";
import { useInvoiceRemind } from "@/features/invoice/useRemind";
import { PaySheet } from "@/features/payments/PaySheet";
import { Button } from "@/ui/controls";
import { GroupRow, GroupedList, ListGroup } from "@/ui/groupedList";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Sheet } from "@/ui/overlays";
import { Card, useFooterShown } from "@/ui/surfaces";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { smsHref, telHref } from "@/features/contactLinks";
import { ObjectScreen, type MainAction } from "@/ui/templates";
import { MoreButton } from "@/ui/templates/parts";
import { ContactRow } from "@/ui/contactRow";
import { centsIfAny } from "@/features/card/barStep";
import { HeadSummary } from "@/ui/headSummary";
import type { StatusName } from "@octo/design-tokens";
import { estimateAddress } from "@/features/estimate/estimateAddress";
import { paymentRight } from "@/features/moneyLists";
import { StatusNote } from "@/ui/statusNote";
import { invoiceTitle } from "@/features/invoiceTitle";
import { useToast } from "@/ui/overlays";
import { contractParts, hasChangeOrderParts, invoiceChanges, needsResend, showsContractParts } from "@/features/changeOrder/contractParts";
import { seesJobMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { creditText, creditWord, finalLess } from "@/features/contractKind";
import { tFor } from "@/i18n/translate";
import { docMoney } from "@/features/docPdf";

/**
 * «Счёт» — the Object template (DS §12.11 #2350, LAYOUT-RULES §3, BUILD-SPEC §2.10, object-cards «Счёт»).
 * The screen's one job: how much is owed — and get the money.
 * The one head (DS §12.13.0, #4015 PR 4): «Счёт · INV-0101» over the client 30 → the status and one fact («⊗ Просрочен 9 дн ·
 * напоминаний не было») → the client's row (`ContactRow`: ☎ · SMS, the tap opens the client) → the summary (`HeadSummary`: «К оплате»
 * $X once, what it is for, then the pair «Напомнить / Отправить» · «Принять оплату»; paid — «Оплачено полностью», no step) →
 * the change, the parts, the payments (none — one quiet line), «Связано» and the dates. (#3009: the «Автонапоминания» switch was a
 * stub — kept nothing, sent nothing — and is gone until auto-reminders exist; «Напомнить» is the step.) «⋯» — sending, the
 * link, PDF, «Аннулировать…» red last.
 * `pay` — open the payment sheet at once (a swipe «Принять оплату» in the list: `/invoice/<id>?pay=1`).
 */
/** the panel beside the list on 1280 (spec 06): the invoice's own content — «⋯» goes to the panel's header, the main step and the body inside it */
export type InvoiceFrame = (parts: { more: ReactNode; main: ReactNode; body: ReactNode }) => ReactElement;

export function InvoiceObject({ inv, back, pay: payNow, remind: remindNow, frame }: { inv: Invoice; back: () => void; pay?: boolean; remind?: boolean; frame?: InvoiceFrame }) {
  const store = useStore();
  const { db } = store;
  // #4692: the card's bottom bar stands on a phone (a route with no tab bar); 820/1280 and the list panel keep the step in the summary
  const footerOn = useFooterShown() && !frame;
  const { t, money, day, moneyWhole } = useI18n();
  const help = useHelp("invoice");
  const toast = useToast();
  const remind = useInvoiceRemind();
  const voiding = useVoidInvoice(inv);
  const [pay, setPay] = useState(false);
  const [remindOpen, setRemindOpen] = useState(!!remindNow);
  const cust = db.customers.find((c) => c.id === inv.customerId);
  // a cancelled job keeps its invoices (wave П-1): look in both lists
  const job = findJob(db, inv.jobId);
  const balance = invoiceBalance(inv).owesCents;
  const paid = balance <= 0;
  const pays = db.payments.filter((p) => p.invoiceId === inv.id);
  // 20в: ACH on its way (Stripe has not settled it): shown, never counted as paid
  const pendingCents = (db.pendingPayments ?? []).filter((p) => p.invoiceId === inv.id).reduce((a, p) => a + p.amountCents, 0);
  // sales: only the whole deposit of an estimate, none while a payment of it is on its way (#868, 17; review of #1061 Б1)
  const right = paymentRight(store.role, inv, { fromEstimate: !!job?.estimateId, pendingCents });
  const payCents = right === "wholeDeposit" ? balance : Math.max(0, balance - pendingCents);
  const canPay = balance > 0 && right !== "none";
  const chip = invoiceChip(inv);
  // «Задаток» of the sheet's quick amounts: the job's estimate deposit while it is not paid
  const est = job?.estimateId ? db.estimates.find((x) => x.id === job.estimateId) : undefined;
  const depositCents = est?.depositCents && !est.depositPaidAt ? est.depositCents : undefined;
  const company = companyForPortal(db, store.companyName ?? APP_NAME);
  // #2017: the client sees and pays the invoice on the page of the job's signed estimate (none without an estimate: #2082)
  const pageToken = invoicePageToken(db, inv);
  const link = pageToken ? clientLink(pageToken) : undefined;
  // #5062: the invoice (its PDF and the message that brings it) keeps the language it went in; a reminder is a new message
  const lang = invoiceLanguage(db, inv);
  const remindLang = invoiceRemindLanguage(db, inv);
  const msg = () => invoiceMessage(db, inv, company, lang, link);
  // #1883 C-18: a window that did not open says so (it was silent)
  const sendSms = cust?.phone ? () => void openSms(cust.phone, msg().text).catch(() => toast.show(t("err.linkSend"))) : undefined;
  const sendEmail = cust?.email ? () => void openEmail(cust.email!, msg().subject, msg().text).catch(() => toast.show(t("err.linkSend"))) : undefined;
  const pdf = () => saveEstimatePdf(invoiceHtml(db, inv, company, { lang, payUrl: link }), `Invoice ${inv.number ?? ""}`.trim()).catch(() => toast.show(t("err.pdfSave")));
  // #2017: no way to pay filled in — the office is told before it sends; only the director can fill them in
  const noHow = balance > 0 && !paymentHow(db, t) && canOpen(store.role, "/company/documents");
  const howHint = (inSheet: boolean) =>
    noHow ? (
      <View testID={inSheet ? "remind-no-how" : "invoice-no-how"} style={{ gap: space[2] }}>
        <StatusNote tone="warn">{t("invMsg.noHow")}</StatusNote>
        {store.role === "director" ? (
          <View testID={inSheet ? "remind-fill-how" : "invoice-fill-how"}>
            <Button label={t("invMsg.fill")} icon="wallet" variant="secondary" size="phone" onPress={() => { if (inSheet) setRemindOpen(false); router.push("/company/documents"); }} />
          </View>
        ) : null}
      </View>
    ) : null;
  const lastReminder = remindersOf(db, inv.id)[0];
  // reminders and sending are the office's (S20); the tech takes the payment on site and does not chase debts
  const canRemind = balance > 0 && store.role !== "tech" && remind.reachable(inv.customerId);
  const send = sendSms ?? sendEmail;
  const step = invoiceStep(inv, { send: store.role !== "tech" && !!send, remind: canRemind, pay: canPay });
  const takePay = () => {
    // ACH on its way: the rest, not the whole balance (review 20в №7); sales — the whole deposit (PaySheet starts at `payCents`)
    setPay(true);
  };
  useEffect(() => {
    if (payNow && canPay) takePay();
    // the list's swipe opens it once, on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // #3852 (spec 82 §14.3 Ф3, §14.4): the job's sum in its parts, and what changed the invoice after it was sent. «Отправить
  // заново» — while the client has not heard of a change (after the sending and the last message about it, `remindersOf`);
  // the message is the client's language (rule 7) and is logged in their feed as a message about this invoice
  const parts = job && showsContractParts(db, inv) ? contractParts(db, job.id) : [];
  const showParts = hasChangeOrderParts(parts);
  // #5161: a final is the rest of the job — the invoices before it and the credit, so the rows add up to this invoice (as its PDF, #5140).
  // Whoever does not read the credit notes (the tech) keeps the parts alone: his rows would not add up
  const less = job && showParts && seesJobMoney(db, store.role, job.id) ? finalLess(db, inv, job) : null;
  const hasLess = !!less?.adds && (less.prior.length > 0 || less.creditCents > 0);
  const changes = invoiceChanges(db, inv);
  const signedMoney = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const resendNow = store.role !== "tech" && !!send && needsResend(changes, balance, [inv.sentAt, lastReminder?.at].filter(Boolean).sort().pop());
  const resend = () => {
    const lt = tFor(remindLang);
    const ch = cust?.phone ? "sms" : "email";
    const sign = (c: number) => (c < 0 ? `−${docMoney(-c)}` : `+${docMoney(c)}`);
    const changed = changes.map((c) => lt("inv.parts.changed", { amount: sign(c.cents), n: c.seq ?? "" })).join("; ");
    const text = lt("inv.parts.resendText", { number: inv.number ?? "", company: company.name, changes: changed, amount: docMoney(balance) });
    const full = link ? `${text} ${lt("invMsg.payLink", { link })}` : text;
    // #1883 C-18: logged only once the window opened; no «Вернуть»: the message has left by the phone's own app (rule 5)
    void openThen(ch === "sms" ? openSms(cust!.phone, full) : openEmail(cust!.email!, invoiceMessage(db, inv, company, remindLang, link).subject, full),
      () => {
        store.remindInvoice(inv.id, ch);
        toast.show(store.online ? t("inv.parts.resent") : t("offline.queued"));
      },
      () => toast.show(t("err.linkSend")),
    );
  };

  const sent = inv.sentAt ? t("inv.sentOn", { date: day(inv.sentAt) }) : undefined;
  const reminded = lastReminder ? t("proto.money.reason.reminded", { date: day(lastReminder.at) }) : t("proto.money.reason.noReminder");
  // the reason under the main step says why this step, once (the status is the header's)
  const reason =
    step === "send" ? t("proto.money.reason.send") : step === "remind" ? [sent, reminded].filter(Boolean).join(" · ") : step === "pay" ? t("proto.money.reason.due", { date: day(inv.dueDate) }) : undefined;
  const who = cust?.name ?? "";
  const of = (what: string) => (who ? t("proto.money.actOf", { what, who }) : what);
  const payStep: MainAction = { label: t("proto.money.main.pay", { amount: centsIfAny(payCents, money, moneyWhole) }), onPress: takePay, reason, testID: "invoice-take-payment" };
  const sendStep: MainAction | undefined = step === "send" ? { label: t("proto.money.main.send"), onPress: send!, reason, testID: "invoice-send" } : undefined;
  const remindStep: MainAction | undefined = canRemind ? { label: t("proto.money.main.remind"), onPress: () => setRemindOpen(true), reason, testID: "invoice-remind-main" } : undefined;
  // #3012 (founder 27.11 «сделай как надо», вариант А): «Принять оплату» is THE step of an unpaid invoice whoever may take it;
  // sending and the reminder go into «⋯» (they write to the client by their sheet / the phone's app — never by one tap here)
  const main: MainAction | undefined = canPay ? { ...payStep, reason: step === "pay" ? reason : t("proto.money.reason.due", { date: day(inv.dueDate) }) } : (sendStep ?? remindStep);
  const second: MainAction | undefined = canPay ? (sendStep ?? remindStep) : sendStep && remindStep ? remindStep : undefined;

  // DS §12.13.0 part 3: the client as one row — the phone (the name is already the big title) and the address; ☎ · SMS; the tap
  // opens the client (it was «Открыть клиента ›» and three loose circles). The e-mail is not in the head: sending is in «⋯»
  // #4977 (as #4684 for the estimate): the invoice's own object — the job's property, else its estimate's; none — the client's
  const object = db.properties.find((p) => p.id === (job?.propertyId || est?.propertyId));
  const addr = cust ? estimateAddress(object, cust.billing, db.properties.filter((p) => p.customerId === cust.id), (n) => t("lst.moreN", { n })) : undefined;
  // #4259 (founder via #4093 п.1, page Ls55…): the row says «Клиент» — the name is the big title; the phone and the address are in «⌄»
  // (the circles still take them)
  const contact = cust ? (
    <ContactRow
      testID="invoice-contact"
      title={who ? t("card.fact.client") : cust.phone || ""}
      initials={initialsOf(who)}
      kind="document"
      contact={{ phone: cust.phone, email: cust.email, addr }}
      onOpen={canOpen(store.role, `/client/${cust.id}`) ? () => router.push(`/client/${cust.id}`) : undefined}
    />
  ) : null;
  const place = job ? db.properties.find((p) => p.id === job.propertyId) : db.properties.find((p) => p.customerId === cust?.id);
  // #4259 (DS §12.13.0 «Что в «⌄»»): the one panel — the client's people, the address with its route, «Связано» (the job, the
  // estimate, the client's lead — out of the body's end), «Сведения»: sent, due, the last reminder (they were the quiet line at the end)
  const details = cust ? (
    <ObjectFold
      testID="invoice-fold"
      people={peopleOf(cust)}
      name={who}
      places={place ? [{ id: place.id, title: propertyTitle(place), sub: place.city || undefined, addr: [place.address, place.city].filter(Boolean).join(", ") }] : []}
      related={{ of: { type: "invoice", id: inv.id }, hide: footerOn ? ["invoice"] : ["invoice", "property", "customer"] }}
      facts={
        <ListGroup testID="invoice-next">
          {sent ? <GroupRow compact testID="invoice-fold-sent" lead={{ icon: "send" }} title={sent} /> : null}
          <GroupRow compact testID="invoice-fold-due" lead={{ icon: "calendar" }} title={t("money.due", { date: day(inv.dueDate) })} />
          {lastReminder ? <GroupRow compact testID="invoice-fold-reminded" lead={{ icon: "bell" }} title={t("mny.remind.last", { date: day(lastReminder.at) })} /> : null}
        </ListGroup>
      }
    />
  ) : undefined;
  // with the bottom bar the step pair is gone from the summary — the second step («Отправить» / «Напомнить») is here (one step — one place)
  const barMode = footerOn && !!cust && !!main;
  const moreList = [
    ...(barMode && second ? [{ key: "stepSecond", label: second.label, icon: (second.testID === "invoice-send" ? "send" : "bell") as "send" | "bell", place: "send" as const, testID: second.testID }] : []),
    ...(canRemind && second?.testID !== "invoice-remind-main" && main?.testID !== "invoice-remind-main" ? [{ key: "remind", label: t("mny.remind"), icon: "bell" as const, place: "send" as const, testID: "invoice-remind" }] : []),
    ...(balance > 0 && sendSms && step !== "send" ? [{ key: "sms", label: t("inv.act.sendSms"), icon: "sms" as const, place: "send" as const, testID: "invoice-act-sms" }] : []),
    ...(balance > 0 && sendEmail ? [{ key: "email", label: t("inv.act.sendEmail"), icon: "mail" as const, place: "send" as const, testID: "invoice-act-email" }] : []),
    ...(link ? [{ key: "link", label: t("ue.copyLink"), icon: "link" as const, place: "send" as const, testID: "invoice-act-copy" }] : []),
    // #4093 п.б (founder 11.12): the PDF is the summary's round «PDF», not in «⋯»
    ...(voiding.item ? [voiding.item] : []),
  ];
  const onMore = (k: string) => {
    if (k === "stepSecond") return second?.onPress();
    if (k === "void") return voiding.pick();
    if (k === "remind") return setRemindOpen(true);
    if (k === "sms") return sendSms?.();
    if (k === "email") return sendEmail?.();
    if (k === "link" && link) return void copyText(link).then(() => toast.show(t("team.copied"))).catch(() => {});
  };

  const number = inv.number ?? "";
  const statusLabel = t(chip.l, chip.p);
  // DS §12.13.0 part 2: the status says the state, the one fact says what next — never the state twice («Просрочен 9 дн · напоминаний не было»)
  const lastPayment = [...pays].sort((a, b) => a.at.localeCompare(b.at)).pop();
  const lastPay = lastPayment?.at;
  const fact = invoiceHeadFact(inv, { reminded: lastReminder ? day(lastReminder.at) : undefined, due: day(inv.dueDate), paidOn: lastPay ? day(lastPay) : undefined });
  // DS §12.13.0 part 4: the sum once — what is owed now, or (paid in full) what came in; under it what it is for and, only when they
  // differ from it, the total, what came in, the tax (П7: no sum twice); the steps as a pair, never with the sum on the button
  // the hint (rule 34: one place — the bar on a phone, the summary's step from 820): the due date as the news in the status tone, else the step's reason
  const hint: { strong?: string; text?: string; tone: StatusName } | undefined =
    main?.testID === "invoice-take-payment" ? { strong: t("card.hint.due", { date: day(inv.dueDate) }), tone: chip.s } : main?.reason ? { text: main.reason, tone: chip.s } : undefined;
  const summary = (
    <HeadSummary
      testID="invoice-balance"
      label={t(paid ? "proto.money.paidFull" : "inv.balance")}
      figure={money(paid ? inv.paidCents : balance)}
      note={(paid
        ? // paid: how it came in — the day is the head's (design review #4015 PR 4: «Остаток по работе» under a paid sum read as «still owed»)
          [lastPayment ? paymentWayName(lastPayment, t) : undefined]
        : [
        invoiceTitle(inv, t),
        !paid && inv.paidCents > 0 ? `${t("card.fig.total")} ${money(inv.totalCents)}` : undefined,
        !paid && inv.paidCents > 0 ? `${t("inv.paid")} ${money(inv.paidCents)}` : undefined,
        inv.taxCents ? `${t("proto.money.tax")} ${money(inv.taxCents)}` : undefined,
      ])
        .filter(Boolean)
        .join(" · ")}
      main={main && !barMode ? { label: main.label, onPress: main.onPress, testID: main.testID } : null}
      reason={!barMode ? [hint?.strong, hint?.text].filter(Boolean).join(" · ") || undefined : undefined}
      reasonTone={!barMode && hint && (hint.tone === "warn" || hint.tone === "bad") ? hint.tone : undefined}
      second={second && !barMode ? { label: second.label, onPress: second.onPress, testID: second.testID } : null}
      // #4093 п.б: the PDF — the document icon at the pair's end (no word: a 44 square; its name is `a11y`) (alone when no step is left: a paid invoice)
      square={{ icon: "doc", a11y: t("pdf4093.open"), onPress: () => void pdf(), testID: "invoice-pdf" }}
    />
  );
  // #4692: the bottom bar on a phone — why this step (hint), Call · Text · Route of the client, the one step
  const cardBar = barMode && cust ? (
    <CardBar
      testID="invoice-bar"
      // DS §8.9б: the news in the status tone 600, the rest quiet; the due date by the template's key, never «Просрочен N дн» again (the status line says it)
      hint={hint}
      side={cardSide({
        t,
        id: "invoice-contact",
        name: cust.name,
        phone: cust.phone,
        address: addr,
        onCall: () => void Linking.openURL(telHref(cust.phone) ?? "").catch(() => undefined),
        onText: () => void Linking.openURL(smsHref(cust.phone) ?? "").catch(() => undefined),
        onRoute: () => void Linking.openURL(mapsUrl(addr ?? "", Platform.OS as OS)).catch(() => undefined),
        onFixPhone: () => (canOpen(store.role, `/client/${cust.id}`) ? router.push(`/client/${cust.id}`) : toast.show(t("w2b.client.noPhone"))),
        onFixAddress: () => (canOpen(store.role, `/client/${cust.id}`) ? router.push(`/client/${cust.id}`) : toast.show(t("w2b.client.noPhone"))),
      })}
      // the bar's button is 154 wide: «Принять оплату · $680.00» is cut there — the short word of the template with the sum (SPEC «Collect $248»)
      main={main ? { label: main.testID === "invoice-take-payment" ? t("card.main.collect", { amount: money(payCents) }) : main.label, onPress: main.onPress, testID: main.testID } : undefined}
    />
  ) : undefined;
  const body = (
    <GroupedList>
      {pendingCents > 0 || noHow ? (
        <Card>
          {pendingCents > 0 ? (
            <View testID="invoice-ach-pending">
              <StatusNote tone="info">{t("pay.online.pending", { amount: money(pendingCents) })}</StatusNote>
            </View>
          ) : null}
          {howHint(false)}
        </Card>
      ) : null}
      {changes.length ? (
        // #3852 (design review): the change, why it matters and «Отправить заново» — one message in one card (DS §17); once the
        // client has been told, the change stays as a plain fact line, no status tone
        <Card>
          <View testID="invoice-changed" style={{ gap: space[2] }}>
            {resendNow ? (
              <StatusNote tone="info">{changes.map((c) => t("inv.parts.changed", { amount: signedMoney(c.cents), n: c.seq ?? "" })).join("\n")}</StatusNote>
            ) : (
              <T v="caption" tone="mut">
                {changes.map((c) => t("inv.parts.changed", { amount: signedMoney(c.cents), n: c.seq ?? "" })).join("\n")}
              </T>
            )}
            {resendNow ? (
              // the payment stays THE step (#3012); «Отправить заново» is where the change is said, seen without «⋯» (spec 82 §14.3 Ф3)
              <>
                <T v="caption" tone="mut">
                  {t("inv.parts.resendReason")}
                </T>
                <View testID="invoice-resend">
                  <Button label={t("inv.parts.resend")} icon="send" variant="secondary" size="sm" onPress={resend} />
                </View>
              </>
            ) : null}
          </View>
        </Card>
      ) : null}
      {showParts ? (
        // the job's sum in its parts (an «итог», not a list of records: one frame, rule 12)
        <ListGroup title={t(hasLess ? "inv.parts.titleFinal" : "inv.parts.title")} testID="invoice-parts">
          {parts.map((p) =>
            p.kind === "base" ? (
              <GroupRow key="base" compact testID="invoice-part-base" lead={{ icon: "estimate" }} title={p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")} value={money(p.cents)} />
            ) : (
              <GroupRow key={p.id} compact testID={`invoice-part-co-${p.id}`} lead={{ icon: "hammer" }} title={t("inv.parts.co", { n: p.seq ?? "" })} subtitle={p.number} value={signedMoney(p.cents)} chevron onPress={() => router.push(`/change-order/${p.id}`)} />
            ),
          )}
          {(hasLess ? less!.prior : []).map((i) => (
            <GroupRow key={i.id} compact testID={`invoice-less-${i.id}`} lead={{ icon: "invoice" }} title={`${t("inv.less")} ${i.number ?? ""}`.trim()} subtitle={invoiceTitle(i, t)} value={signedMoney(-i.totalCents)} chevron onPress={() => router.push(`/invoice/${i.id}`)} />
          ))}
          {hasLess && less!.creditCents > 0 ? <GroupRow compact testID="invoice-credit" lead={{ icon: "receipt" }} title={t(creditWord(-less!.creditCents, "office"))} value={creditText(-less!.creditCents, money)} /> : null}
          {/* the total of the rows: «К оплате» above is what is left, not this, once a part is paid (design review) */}
          {hasLess ? <GroupRow compact testID="invoice-parts-total" lead={{ icon: "dollar" }} title={t("doc.invoiceTotal")} value={money(inv.totalCents)} /> : null}
        </ListGroup>
      ) : null}
      {pays.length ? (
        <ListGroup title={`${t("proto.money.payments")} · ${pays.length}`} testID="invoice-payments">
          {pays.map((p) => (
            // a receipt of this invoice: how it was paid, number · date · reference, the sum on the right
            <GroupRow
              key={p.id}
              compact
              testID={`invoice-receipt-${p.id}`}
              lead={{ icon: "dollar" }}
              title={paymentWayName(p, t)}
              subtitle={[p.receiptNumber ?? t("rcpt.pendingNumber"), day(p.at), p.reference ? (p.reference === "stripe-simulated" ? t("pay.testMode") : p.reference) : undefined].filter(Boolean).join(" · ")}
              value={money(p.amountCents)}
              onPress={() => router.push(`/receipt/${p.id}`)}
            />
          ))}
        </ListGroup>
      ) : (
        <View testID="invoice-no-receipts" style={{ paddingHorizontal: space[1] }}>
          <T v="caption" tone="mut">
            {t("rcpt.none")}
          </T>
        </View>
      )}
      {/* #4259: who and what it is tied to, and its dates — in «⌄» (Связано, Сведения) */}
    </GroupedList>
  );

  const sheets = (
    <>
      {voiding.sheet}

      <Sheet visible={remindOpen && canRemind} onClose={() => setRemindOpen(false)} title={t("mny.remind.title")}>
        <View style={{ gap: space[3] }}>
          <T v="caption" tone="mut">{t("mny.remind.lang", { lang: DOC_LANG_LABEL[remindLang] })}</T>
          <Card>
            <View testID="remind-text">
              <T v="body">{remind.text(inv).text}</T>
            </View>
          </Card>
          {howHint(true)}
          {/* SMS and email side by side when both are there (#2350); the one there is — the whole width */}
          {cust?.phone || cust?.email ? (
            <ButtonPair
              main={
                cust?.phone
                  ? { label: t("mny.remind.sms"), icon: "sms", onPress: () => { setRemindOpen(false); remind.one(inv, "sms"); } }
                  : { label: t("mny.remind.email"), icon: "mail", variant: "primary", onPress: () => { setRemindOpen(false); remind.one(inv, "email"); } }
              }
              second={cust?.phone && cust?.email ? { label: t("mny.remind.email"), icon: "mail", variant: "secondary", onPress: () => { setRemindOpen(false); remind.one(inv, "email"); } } : null}
            />
          ) : null}
        </View>
      </Sheet>

      {/* taking a payment and its receipt at once (#2217, #2212): features/payments/PaySheet */}
      <PaySheet
        inv={inv}
        visible={pay}
        onClose={() => setPay(false)}
        startCents={payCents}
        balanceCents={balance}
        fixed={right === "wholeDeposit"}
        depositCents={depositCents}
        who={who}
        cust={cust}
        company={company}
        payLink={link && cust?.phone ? () => void openSms(cust.phone, msg().text).catch(() => {}) : undefined}
      />
    </>
  );
  if (frame)
    return (
      <>
        {frame({
          // the panel's «⋯» is the screen's (crm review #4015 PR 4: it had «Аннулировать…» alone)
          more: <MoreButton items={moreList} onMore={onMore} testID="invoice-more" />,
          main: summary,
          body: (
            <View style={{ gap: space[3] }}>
              {contact}
              {body}
            </View>
          ),
        })}
        {sheets}
      </>
    );
  return (
    <>
      <ObjectScreen
        testID="invoice-screen"
        help={help}
        back={back}
        header={{
          testID: "invoice-head",
          // DS §12.13 «Шапка», вариант B (founder 09.12.2026, #3892, #3975): big — who it is for (the client), «Счёт · INV-0004» in
          // the small line over it; no client — «Счёт» big
          title: who || t("inv.title"),
          record: who ? recordLine(t("rec.kind.invoice"), number) : number || undefined,
          status: { name: chip.s, label: statusLabel },
          details,
          labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) },
        }}
        // DS §12.13.0 part 2 (#2995: one whole line under the name, never cut): the status and one fact of what next
        subtitle={!fact ? undefined : "text" in fact ? fact.text : t(fact.key, fact.params)}
        statusLine
        contact={barMode ? undefined : contact}
        cardBar={cardBar}
        summary={summary}
        sections={[]}
        section=""
        onSection={() => {}}
        sectionsLabel={t("proto.money.details")}
        more={moreList}
        onMore={onMore}
      >
        {body}
      </ObjectScreen>
      {sheets}
    </>
  );
}
