import { APP_NAME } from "@/config/product";
import { joinAddress } from "@/features/addressLine";
import { paymentWayName } from "@/features/payments/payWays";
import { openThen } from "@/features/sendOrder";
import { findJob } from "@/data/jobs";
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Linking, Platform, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { hidesPrices } from "@/features/techPrices";
import { canOpen } from "@/nav/roles";
import { rhythm, size, space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { CreditNote, Invoice } from "@/data/types";
import { sumCents } from "@octo/estimating-engine";
import { useI18n } from "@/i18n";
import { useHelp } from "@/features/help/useHelp";
import { companyForPortal } from "@/cloud/portal";
import { invoiceChip } from "@/features/ContractStatement";
import { invoiceHtml, invoiceMessage, invoicePageToken, paymentHow } from "@/features/docPdf";
import { invoiceLanguage, invoiceRemindLanguage, peopleOf } from "@/data/people";
import { saveEstimatePdf } from "@/features/estimatePdf";
import { clientLink, copyText, openEmail, openSms } from "@/features/sendEstimate";
import { invoiceBalance, invoiceState, moneyIn } from "@/features/invoiceStatus";
import { remindersOf } from "@/features/invoiceRemind";
import { DOC_LANG_LABEL } from "@/i18n/translate";
import { ObjectFold } from "@/features/objectFold/ObjectFold";
import { propertyTitle } from "@/features/properties";
import { useVoidInvoice } from "@/features/invoice/VoidInvoice";
import { initialsOf, invoiceStep } from "@/features/invoice/moneySummary";
import { useInvoiceRemind } from "@/features/invoice/useRemind";
import { dueNotSure } from "@/features/payments/creditNote";
import { PaySheet } from "@/features/payments/PaySheet";
import { Banner } from "@/ui/banner";
import { Button } from "@/ui/controls";
import { GroupRow, GroupedList, ListGroup } from "@/ui/groupedList";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Sheet } from "@/ui/overlays";
import { Card, RowView, useFooterShown } from "@/ui/surfaces";
import { CardBar } from "@/ui/actionBar";
import { cardSide } from "@/features/card/cardSide";
import { mapsUrl, type OS } from "@/ui/listCardLayout";
import { smsHref, telHref } from "@/features/contactLinks";
import { ObjectScreen, type MainAction } from "@/ui/templates";
import { MoreButton } from "@/ui/templates/parts";
import { openContact } from "@/ui/listCard";
import { ContactRow } from "@/ui/contactRow";
import { centsIfAny } from "@/features/card/barStep";
import { HeadSummary } from "@/ui/headSummary";
import type { StatusName } from "@octo/design-tokens";
import { estimateAddress } from "@/features/estimate/estimateAddress";
import { paymentRight } from "@/features/moneyLists";
import { techNextVisit, techPayVisit } from "@/features/visitDue";
import { StatusNote } from "@/ui/statusNote";
import { invoiceTitle } from "@/features/invoiceTitle";
import { useToast } from "@/ui/overlays";
import { contractParts, hasChangeOrderParts, invoiceChanges, needsResend, showsContractParts } from "@/features/changeOrder/contractParts";
import { seesJobMoney } from "@/features/changeOrder/changeOrderSheetRule";
import { creditsAhead, creditText, finalLess } from "@/features/contractKind";
import { tFor } from "@/i18n/translate";
import { docMoney } from "@/features/docPdf";
import { SheetFooter } from "@/ui/sheetFooter";

/**
 * «Счёт» — the Object template (DS §12.11 #2350, LAYOUT-RULES §3, BUILD-SPEC §2.10, object-cards «Счёт»).
 * The screen's one job: how much is owed — and get the money.
 * #5105 (the approved pictures inv1 / inv2): «INV-0101 · status» over the job's name, the client with «PDF» under it → the sum
 * (`HeadSummary`: «К оплате · what for», at the right the invoice and what came in) → how to pay is missing (#5305) → the reminder row (overdue,
 * or once reminded) → the change → the parts → the payments. The due day is said once: the bottom bar (a phone)
 * or the summary's step (820 / 1280). «⌄» — a sheet: contacts, «Связано», sent / due / reminded. «⋯» — sending, the link,
 * «Аннулировать…» red last. The 1280 list panel has no head: its PDF stays in the summary.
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
  // the «⌄» sheet: a call or a text from it goes after it is gone; a row of «Связано» leaves the screen — no sheet stays over it
  const [info, setInfo] = useState(false);
  const afterInfo = useRef<(() => void) | null>(null);
  useFocusEffect(useCallback(() => () => setInfo(false), []));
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
  // #5303: a technician — only with his visit of the job, on site or done; before that the step leads to his visit
  const isTech = store.role === "tech";
  const right = paymentRight(store.role, inv, { fromEstimate: !!job?.estimateId, pendingCents, onVisit: isTech && !!techPayVisit(db, inv) });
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
  // #5161: the server has not answered yet, a refund may come off it — the client is told no sum, the card says it is not final
  const notSure = dueNotSure(db, inv, store.mode);
  const msg = () => invoiceMessage(db, inv, company, lang, link, notSure);
  // #1883 C-18: a window that did not open says so (it was silent)
  const sendSms = cust?.phone ? () => void openSms(cust.phone, msg().text).catch(() => toast.show(t("err.linkSend"), undefined, { tone: "bad" })) : undefined;
  const sendEmail = cust?.email ? () => void openEmail(cust.email!, msg().subject, msg().text).catch(() => toast.show(t("err.linkSend"), undefined, { tone: "bad" })) : undefined;
  const pdf = () => saveEstimatePdf(invoiceHtml(db, inv, company, { lang, payUrl: link, notSure: !!notSure }), `Invoice ${inv.number ?? ""}`.trim()).catch(() => toast.show(t("err.pdfSave"), undefined, { tone: "bad" }));
  // #2017: no way to pay filled in — the office is told before it sends; only the director can fill them in
  const noHow = balance > 0 && !paymentHow(db, t) && canOpen(store.role, "/company/documents");
  const howHint = (inSheet: boolean) =>
    noHow ? (
      <Banner
        testID={inSheet ? "remind-no-how" : "invoice-no-how"}
        tone="warn"
        title={t("c5305.noHowTitle")}
        // rule 33: no button for the others — the words say what to do
        hint={t(store.role === "director" ? "c5305.noHowHint" : "c5305.noHowAskHint")}
        action={store.role === "director" ? { label: t("invMsg.fill"), onPress: () => { if (inSheet) setRemindOpen(false); router.push("/company/documents"); } } : undefined}
      />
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
  // #5146: the technician — what to take and what is paid, not the sums of the parts
  const noPrice = hidesPrices(store.role) || !!inv.amountHidden;
  const showParts = !noPrice && hasChangeOrderParts(parts);
  // #5161: a final is the rest of the job — the invoices before it and the credit, so the rows add up to this invoice (as its PDF, #5140).
  // Whoever does not read the job's money (sales on another's deal) keeps the parts alone: his rows would not add up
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
    const again = invoiceMessage(db, inv, company, remindLang, link, notSure);
    const full = notSure ? again.text : link ? `${text} ${lt("invMsg.payLink", { link })}` : text;
    // #5646: opening is not sending — only the opening is written, «Отправили?» asks
    const id = store.openDoc("invoice", inv.id, ch);
    void openThen(ch === "sms" ? openSms(cust!.phone, full) : openEmail(cust!.email!, again.subject, full),
      () => toast.show(store.online ? t("w6.msg.opened") : t("offline.queued")),
      () => {
        store.dropDocOpen(id);
        toast.show(t("err.linkSend"), undefined, { tone: "bad" });
      },
    );
  };

  const sent = inv.sentAt ? t("inv.sentOn", { date: day(inv.sentAt) }) : undefined;
  const who = cust?.name ?? "";
  const of = (what: string) => (who ? t("proto.money.actOf", { what, who }) : what);
  const payStep: MainAction = { label: t("proto.money.main.pay", { amount: centsIfAny(payCents, money, moneyWhole) }), onPress: takePay, testID: "invoice-take-payment" };
  const sendStep: MainAction | undefined = step === "send" ? { label: t("proto.money.main.send"), onPress: send!, testID: "invoice-send" } : undefined;
  const remindStep: MainAction | undefined = canRemind ? { label: t("proto.money.main.remind"), onPress: () => setRemindOpen(true), testID: "invoice-remind-main" } : undefined;
  // #3012 (founder 27.11 «сделай как надо», вариант А): «Принять оплату» is THE step of an unpaid invoice whoever may take it;
  // sending and the reminder go into «⋯» (they write to the client by their sheet / the phone's app — never by one tap here)
  const ahead = isTech && !canPay && balance > 0 && inv.kind !== "recurring" ? techNextVisit(db, inv) : undefined;
  const visitStep: MainAction | undefined = ahead ? { label: t("proto.job.openVisit"), onPress: () => router.push(`/visit/${ahead.id}`), testID: "invoice-open-visit" } : undefined;
  const main: MainAction | undefined = canPay ? payStep : (sendStep ?? remindStep ?? visitStep);
  // #5105: an overdue invoice has «Напомнить» in its own row in the body — not in the pair and not in «⋯» (one step — one place)
  const overdue = chip.s === "bad";
  const rowRemind = overdue && canRemind && main?.testID !== "invoice-remind-main";
  const second: MainAction | undefined = canPay ? (sendStep ?? (rowRemind ? undefined : remindStep)) : sendStep && remindStep && !rowRemind ? remindStep : undefined;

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
      subtitle={object && !addr ? t("lead.noAddress") : undefined}
      initials={initialsOf(who)}
      kind="document"
      contact={{ phone: cust.phone, email: cust.email, addr }}
      onOpen={canOpen(store.role, `/client/${cust.id}`) ? () => router.push(`/client/${cust.id}`) : undefined}
    />
  ) : null;
  const place = object ?? (job ? undefined : db.properties.find((p) => p.customerId === cust?.id));
  // #4259 (DS §12.13.0 «Что в «⌄»»): the one panel — the client's people, the address with its route, «Связано» (the job, the
  // estimate, the client's lead — out of the body's end), «Сведения»: sent, due, the last reminder (they were the quiet line at the end)
  const details = cust ? (
    <ObjectFold
      testID="invoice-fold"
      onContact={(a) => {
        afterInfo.current = () => openContact(a);
        setInfo(false);
      }}
      people={peopleOf(cust)}
      name={who}
      places={place ? [{ id: place.id, title: propertyTitle(place) || t("lead.noAddress"), sub: place.city || undefined, addr: joinAddress(place.address, place.city) ?? "" }] : []}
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
    ...(canRemind && !rowRemind && second?.testID !== "invoice-remind-main" && main?.testID !== "invoice-remind-main" ? [{ key: "remind", label: t("mny.remind"), icon: "bell" as const, place: "send" as const, testID: "invoice-remind" }] : []),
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
  const lastPayment = [...pays].sort((a, b) => a.at.localeCompare(b.at)).pop();
  // the due day, once (rule 34: the bar on a phone, the summary's step from 820): late — «Срок был …» in `bad` (the word «Просрочен» stands once, in the head, #5305); never sent — said too
  const due = day(inv.dueDate);
  const hint: { strong?: string; text?: string; tone: StatusName } | undefined =
    !main || paid
      ? undefined
      : overdue
        ? { strong: t("c5105.dueWas", { date: due }), tone: "bad" }
        : !inv.sentAt
          ? { strong: t("c5105.invNotSent"), text: t("card.hint.due", { date: due }), tone: chip.s }
          : { strong: t("card.hint.due", { date: due }), tone: chip.s };
  // the words of the default kinds go on after «К оплате ·» in small letters; a title someone wrote stays as written
  const what = invoiceTitle(inv, t);
  const whatInLine = what === inv.title?.trim() ? what : what.charAt(0).toLocaleLowerCase() + what.slice(1);
  const pdfSquare = { icon: "doc" as const, a11y: t("pdf4093.open"), onPress: () => void pdf(), testID: "invoice-pdf" };
  // #5161: the refund taken off it — its own rows, never «Оплачено»; each opens its note. One whose note this person does not read — the sum alone
  const noMoney = paid && !inv.amountHidden && inv.totalCents > 0 && moneyIn(inv) === 0 && (inv.creditedCents ?? 0) > 0;
  const deducted = noPrice || !inv.creditedCents ? [] : creditsAhead(db).creditApplications.filter((a) => a.invoiceId === inv.id);
  const deductedRows: { id: string; cents: number; note?: CreditNote }[] =
    sumCents(deducted.map((a) => a.amountCents)) === (inv.creditedCents ?? 0)
      ? deducted.map((a) => ({ id: a.id, cents: a.amountCents, note: (db.creditNotes ?? []).find((n) => n.id === a.creditNoteId) }))
      : noPrice || !inv.creditedCents ? [] : [{ id: "sum", cents: inv.creditedCents }];
  const deductedCard = deductedRows.length ? (
    <ListGroup testID="invoice-deducted">
      {deductedRows.map((r) => {
        const open = r.note && canOpen(store.role, `/credit-note/${r.note.id}`) ? () => router.push(`/credit-note/${r.note!.id}`) : undefined;
        return <GroupRow key={r.id} compact testID={`invoice-deducted-${r.note?.id ?? "sum"}`} title={t("c5161.next.taken")} subtitle={r.note?.number || undefined} value={`−${money(r.cents)}`} chevron={!!open} onPress={open} />;
      })}
    </ListGroup>
  ) : null;
  const summary = (
    <HeadSummary
      testID="invoice-balance"
      // #5146: its sums did not come: what is left to take is known, the total and what came in — not; nothing to take is not always «paid»
      // #5161: closed by a refund alone — nobody paid it: «К оплате $0.00», the refund's row below says why
      label={paid ? ((inv.amountHidden && invoiceState(inv) !== "paid") || noMoney ? t("inv.balance") : t("proto.money.paidFull")) : `${t("inv.balance")} · ${whatInLine}`}
      figure={paid && inv.amountHidden ? t("foreign.hidden") : money(paid ? moneyIn(inv) : balance)}
      aside={paid || inv.amountHidden ? undefined : [...(noPrice ? [] : [t("c5105.billSum", { sum: money(inv.totalCents) })]), t("c5105.paid", { sum: moneyIn(inv) ? money(moneyIn(inv)) : "$0" })]}
      note={
        [
          // paid: how it came in and the day it was paid in full — a credit closes an invoice later than its last money (#5190)
          paid && lastPayment ? paymentWayName(lastPayment, t) : undefined,
          paid && !noMoney && inv.paidAt ? t("c5105.paidOn", { when: day(inv.paidAt) }) : undefined,
          // no step (sales with no way to write) — no bar and no line under a step: the due day stands here
          !paid && !main ? t("card.hint.due", { date: due }) : undefined,
          !paid && notSure && !noPrice ? t("c5161.next.unsure") : undefined,
          !paid && !noPrice && inv.taxCents ? `${t("proto.money.tax")} ${money(inv.taxCents)}` : undefined,
        ]
          .filter(Boolean)
          .join(" · ") || undefined
      }
      main={main && !barMode ? { label: main.label, onPress: main.onPress, testID: main.testID } : null}
      reason={!barMode ? [hint?.strong, hint?.text].filter(Boolean).join(" · ") || undefined : undefined}
      reasonTone={!barMode && hint && (hint.tone === "warn" || hint.tone === "bad") ? hint.tone : undefined}
      second={second && !barMode ? { label: second.label, onPress: second.onPress, testID: second.testID } : null}
      // the list panel has no head for «PDF» under the name (#4093 п.б: the square at the pair's end)
      square={frame && !noPrice ? pdfSquare : null}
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
        onFixPhone: () => (canOpen(store.role, `/client/${cust.id}`) ? router.push(`/client/${cust.id}`) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
        onFixAddress: () => (object && canOpen(store.role, `/property/${object.id}`) ? router.push(`/property/${object.id}`) : canOpen(store.role, `/client/${cust.id}`) ? router.push(`/client/${cust.id}`) : toast.show(t("w2b.client.noPhone"), undefined, { tone: "bad" })),
      })}
      // the bar's button is 154 wide: «Принять оплату · $680.00» is cut there — the short word of the template with the sum (SPEC «Collect $248»)
      main={main ? { label: main.testID === "invoice-take-payment" ? t("card.main.collect", { amount: money(payCents) }) : main.label, onPress: main.onPress, testID: main.testID } : undefined}
    />
  ) : undefined;
  // under the sum (inv2): what is missing to be paid (#5305: first), the reminder — an overdue invoice with its button, once
  // reminded the day it was. On a phone they are one block with the sum (`rhythm.cardGap` apart, as the picture); else they open the body
  const remindCard =
    balance > 0 && (overdue || lastReminder) ? (
      <Card style={{ paddingVertical: space[2], paddingRight: space[2] }}>
        <RowView gap={space[2]} style={{ justifyContent: "space-between", minHeight: size.hitMin }}>
          <View testID="invoice-reminder" style={{ flex: 1, minWidth: 0 }}>
            <T v="body" w="semibold">
              {lastReminder ? t("mny.remind.last", { date: day(lastReminder.at) }) : t("c5105.noReminders")}
            </T>
          </View>
          {rowRemind ? <Button testID="invoice-remind-row" label={t("mny.remind")} icon="bell" variant="secondary" size="phone" onPress={() => setRemindOpen(true)} /> : null}
        </RowView>
      </Card>
    ) : null;
  const pendingCard =
    pendingCents > 0 ? (
      <Card>
        <View testID="invoice-ach-pending">
          <StatusNote tone="info">{t("pay.online.pending", { amount: money(pendingCents) })}</StatusNote>
        </View>
      </Card>
    ) : null;
  // #5303 (rule 33): owed, and the technician can not take it now — why, beside the step to his visit; no visit takes it — who does
  const techNote =
    isTech && balance > 0 && !canPay ? (
      <View testID={ahead ? "invoice-pay-on-visit" : "invoice-office-pays"}>
        <StatusNote tone="info">{ahead ? t("inv.techPayOnVisit", { date: day(ahead.start) }) : t("inv.techOfficePays")}</StatusNote>
      </View>
    ) : null;
  const underSum =
    deductedCard || remindCard || pendingCard || noHow || techNote ? (
      <View style={{ gap: rhythm.cardGap }}>
        {deductedCard}
        {techNote}
        {/* #5305: what the message will lack — over «Напомнить», before it is pressed */}
        {howHint(false)}
        {remindCard}
        {pendingCard}
      </View>
    ) : null;
  const body = (
    <GroupedList>
      {barMode ? null : underSum}
      {changes.length && !noPrice ? (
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
        <ListGroup separate title={t(hasLess ? "inv.parts.titleFinal" : "inv.parts.title")} testID="invoice-parts">
          {parts.map((p) =>
            p.kind === "base" ? (
              <GroupRow key="base" testID="invoice-part-base" lead={{ icon: "estimate" }} title={p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")} value={money(p.cents)} />
            ) : (
              <GroupRow key={p.id} wrap testID={`invoice-part-co-${p.id}`} lead={{ icon: "hammer" }} title={t("inv.parts.co", { n: p.seq ?? "" })} subtitle={p.number} value={signedMoney(p.cents)} chevron onPress={() => router.push(`/change-order/${p.id}`)} />
            ),
          )}
          {(hasLess ? less!.prior : []).map((i) => (
            <GroupRow key={i.id} wrap testID={`invoice-less-${i.id}`} lead={{ icon: "invoice" }} title={`${t("inv.less")} ${i.number ?? ""}`.trim()} subtitle={invoiceTitle(i, t)} value={signedMoney(-i.totalCents)} chevron onPress={() => router.push(`/invoice/${i.id}`)} />
          ))}
          {hasLess && less!.creditCents > 0 ? <GroupRow wrap testID="invoice-credit" lead={{ icon: "receipt" }} title={t(less!.word)} value={creditText(-less!.creditCents, money)} /> : null}
          {/* the total of the rows: «К оплате» above is what is left, not this, once a part is paid (design review) */}
          {hasLess ? <GroupRow testID="invoice-parts-total" lead={{ icon: "dollar" }} title={t("doc.invoiceTotal")} value={money(inv.totalCents)} /> : null}
        </ListGroup>
      ) : null}
      {pays.length ? (
        <ListGroup separate title={t("proto.money.payments")} count={pays.length} testID="invoice-payments">
          {pays.map((p) => (
            // a receipt of this invoice: how it was paid, number · date · reference, the sum on the right
            <GroupRow
              key={p.id}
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
        <ListGroup title={t("proto.money.payments")} testID="invoice-no-receipts">
          <GroupRow title={t("rcpt.none")} />
        </ListGroup>
      )}
      {/* #4259: who and what it is tied to, and its dates — in «⌄» (Связано, Сведения) */}
    </GroupedList>
  );

  const sheets = (
    <>
      {voiding.sheet}

      <Sheet visible={remindOpen && canRemind} onClose={() => setRemindOpen(false)} title={t("mny.remind.title")} help={{ body: t("c5280.sheet.remind") }}>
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
            <SheetFooter>
              <ButtonPair
                main={
                  cust?.phone
                    ? { label: t("mny.remind.sms"), icon: "sms", onPress: () => { setRemindOpen(false); remind.one(inv, "sms"); } }
                    : { label: t("mny.remind.email"), icon: "mail", variant: "primary", onPress: () => { setRemindOpen(false); remind.one(inv, "email"); } }
                }
                second={cust?.phone && cust?.email ? { label: t("mny.remind.email"), icon: "mail", variant: "secondary", onPress: () => { setRemindOpen(false); remind.one(inv, "email"); } } : null}
              />
            </SheetFooter>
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
          // #5105 (inv1): big — the job; the client stands under it with «PDF»; the number over the name, no kind word
          title: job?.title || who || t("inv.title"),
          record: number || t("inv.title"),
          status: { name: chip.s, label: statusLabel },
          details,
          open: info,
          onToggle: setInfo,
          detailsSheet: {
            title: t("c5105.contacts"),
            onExited: () => {
              const then = afterInfo.current;
              afterInfo.current = null;
              then?.();
            },
          },
          labels: { expand: t("ds.proto.expand"), collapse: t("ds.proto.collapse"), more: (n) => t("ds.proto.moreN", { n }) },
        }}
        subtitle={job?.title ? who : what}
        statusLine
        subtitleAside={noPrice ? undefined : <Button testID="invoice-pdf" label={t("c5105.pdf")} icon="doc" size="phone" variant="secondary" onPress={() => void pdf()} />}
        contact={barMode ? undefined : contact}
        cardBar={cardBar}
        summary={barMode ? (
          <View style={{ gap: rhythm.cardGap }}>
            {summary}
            {underSum}
          </View>
        ) : summary}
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
