import { APP_NAME } from "@/config/product";
import { telHref } from "@/features/contactLinks";
import { logoBox } from "@/features/logoBox";
import { joinAddress } from "@/features/addressLine";
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Image, Linking, Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { clientLink } from "@/features/sendEstimate";
import { invoiceOwes, sumCents } from "@octo/estimating-engine";
import { component, nestedRadius, radius, space } from "@octo/design-tokens";
import { NEST_OUTERS } from "@/ui/nestedRadiusPairs";
import { useStore } from "@/data/store";
import { I18nOverride, tFor, useI18n, type DictKey } from "@/i18n";
import type { DocLang } from "@/i18n/translate";
import type { Estimate, EstimateDoc } from "@/data/types";
import type { ConsentShown } from "@/data/esign";
import { acceptPortal, afterRefusal, asSigned, fetchPortal, isOffline, licenseLine, localPortal, paySimulated, type PortalData } from "@/cloud/portal";
import { photosFor, usePagePhotos } from "@/features/usePagePhotos";
import { pagePhotos } from "@/cloud/portalPhoto";
import { fetchChangeOrderPortal, localChangeOrderPortal, type ChangeOrderPortalData } from "@/cloud/changeOrderPortal";
import { ChangeOrderGone, ChangeOrderPortal } from "@/features/changeOrder/ChangeOrderPortal";
import { SimulatedCheckout } from "@/features/SimulatedCheckout";
import { StripeCheckout, type OnlineOutcome } from "@/features/StripeCheckout";
import { ChosenVariant, EstimateView } from "@/features/EstimateView";
import { ownAddons } from "@/features/estimate/compareOptions";
import { SignBlock } from "@/features/SignBlock";
import { mainOption, optionTotals, withAddons } from "@/features/estimateDoc";
import { canSignOnline, estimateFileName, estimateHtml, saveEstimatePdf, portalHasPdf } from "@/features/estimatePdf";
import { companyToday } from "@/features/zone";
import { Button, ReadOnly, StatusChip } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Arrive, Skeleton, useSkeleton } from "@/ui/skeleton";
import { Card, CardList, Empty, RowView, Screen, SectionTitle } from "@/ui/surfaces";
import { StatusNote } from "@/ui/statusNote";
import { clientInvoiceHtml, clientReduced, docDay } from "@/features/docPdf";
import { leftRows, refundRows, refundWord } from "@/features/invoiceStory";
import { PortalContractParts } from "@/features/changeOrder/PortalContractParts";

/**
 * Client page: opened from the SMS / email link in a phone browser, no app and no sign-in.
 * The client chooses an option and add-ons, signs (E-SIGN consent), sees the deposit; the contractor
 * gets a notification and the job appears in the plan. PDF can be saved at any time.
 */
export default function ClientEstimatePage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const store = useStore();
  const { t } = useI18n();
  // the phone's own data: the demo works as the client's page; a cloud company's «open as client» only shows (preview)
  const local = localPortal(store.db, token ?? "", store.companyName ?? APP_NAME, store.mode === "demo");
  // #3131 В3б-2b: one link path for both — the token is an estimate's or a change order's (the server answers for its own)
  const localCo = local ? null : localChangeOrderPortal(store.db, token ?? "", store.companyName ?? APP_NAME, store.mode === "demo");
  const [remote, setRemote] = useState<PortalData | null | undefined>(undefined);
  const [remoteCo, setRemoteCo] = useState<ChangeOrderPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // #5381: his signature was for a version that is not there any more — said until he signs the one of now
  const [refused, setRefused] = useState(false);
  // the answers of the link now open: a late answer for another link is dropped (security-check M1)
  const asked = useRef<string | undefined>(undefined);
  const load = () => {
    if (!token) return;
    const of = token;
    if (asked.current !== of) {
      setRemote(undefined);
      setRemoteCo(null);
      setError(null);
      setRefused(false);
    }
    asked.current = of;
    void Promise.allSettled([fetchPortal(of), fetchChangeOrderPortal(of)]).then(([e, co]) => {
      if (asked.current !== of) return;
      if (co.status === "fulfilled" && co.value) return setRemoteCo(co.value);
      if (e.status === "fulfilled" && e.value) return setRemote(e.value);
      // «not valid» only when BOTH answered «no such link»; one of them failed — no connection, never a dead link (S2)
      const failed = [e, co].find((x) => x.status === "rejected") as PromiseRejectedResult | undefined;
      if (failed) return setError(String((failed.reason as Error)?.message ?? failed.reason));
      setRemote(null);
    });
  };
  useEffect(() => {
    if (local || localCo || !token) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, !!local, !!localCo]);
  const data = local ?? remote;
  const back = router.canGoBack() ? () => router.back() : undefined;
  // #5132 (DS §13): the page from the server — a skeleton after `spinnerDelayMs`, then at least `skeletonMinMs` (asked here: the
  // waiting page must outlive the answer for that)
  const wait = useSkeleton(!local && !localCo && !!token && remote === undefined && !remoteCo && !error);
  const lang = remoteCo?.lang ?? remote?.lang ?? browserLang();
  // the data dissolves in after the skeleton; the client hears «Loading…» once, in their language (rule 7)
  const wrap = (children: ReactNode) => (
    <Arrive fill phase={wait} say={tFor(lang)("brand.boot.loading")}>
      {children}
    </Arrive>
  );
  if (wait !== "content") {
    return wrap(
      <I18nOverride lang={lang}>
        <WaitingPage shown={wait === "skeleton"} back={back} />
      </I18nOverride>,
    );
  }

  // a change order's link: its own page, in the client's language (rule 7); an ended one — only who to call
  const co = localCo ?? remoteCo;
  if (co) {
    return wrap(
      <I18nOverride lang={co.lang}>
        {co.status === "revoked" || co.status === "closed" ? (
          <ChangeOrderGone data={co} back={back} />
        ) : (
          <ChangeOrderPortal data={co} token={token!} back={back} reload={localCo ? () => {} : load} />
        )}
      </I18nOverride>,
    );
  }

  // E2b: past "valid until" the server answers only who to call — in the client's language
  // …and after the company declined: only who declined and who to call (the server sends nothing else)
  // 7а-3: the company was closed by its owner — first, only its name (docs/specs/22 §3.5)
  if (data && (data.status === "closed" || data.status === "expired" || data.status === "declined")) {
    return wrap(
      <I18nOverride lang={data.lang}>
        <ExpiredPage data={data} back={back} />
      </I18nOverride>,
    );
  }
  // #5381: being changed (or not sent yet) — what happens, who sends it and a way to ask
  if (data?.status === "draft") {
    return wrap(
      <I18nOverride lang={data.lang}>
        <UpdatingPage data={data} back={back} refused={refused} />
      </I18nOverride>,
    );
  }
  if (!data || !data.doc || data.status === "revoked") {
    // rule 7: a revoked link speaks the client's language; with no answer at all (no network) the browser's — never the app's,
    // and never a raw «TypeError: Failed to fetch» (review «Лиды и клиенты» №13)
    return wrap(
      <I18nOverride lang={data?.lang ?? browserLang()}>
        <NoPage failed={!!error} unknown={data === null && !error} onRetry={load} back={back} company={data?.company?.name} />
      </I18nOverride>,
    );
  }

  // Rule 7: the page, its sheets and toasts speak the client's language, not the app's (or the browser's).
  return wrap(
    <I18nOverride lang={data.lang}>
      <PortalPage data={data} doc={data.doc} token={token!} back={back} setRemote={setRemote} refused={refused} onRefused={setRefused} officeNote={t("portalPreview.sign")} />
    </I18nOverride>,
  );
}

/** the client's browser language among the document languages (en / es / ru), en otherwise */
function browserLang(): DocLang {
  const l = (typeof navigator !== "undefined" ? navigator.language : "en").slice(0, 2).toLowerCase();
  return l === "es" || l === "ru" ? l : "en";
}

/** a failure on the client page in our words: «no connection» or «try again» — never the browser's or the server's text */
function portalFail(t: (k: DictKey) => string, e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  // #2020: a person of the company signing by the client's link — the server refuses; say who signs, not «try again»
  if (/not by the client's link/i.test(m)) return t("portalPreview.sign");
  return isOffline(e) ? t("portal.offline") : t("portal.failed");
}

/** #5132: the page is on its way from the server — its skeleton; the words are for a screen reader, in the client's language (rule 7) */
function WaitingPage({ shown, back }: { shown: boolean; back?: () => void }) {
  const { t } = useI18n();
  return (
    <Screen testID="portal-waiting" title={t("portal.document")} back={back}>
      {shown ? <Skeleton shape="page" label={t("brand.boot.loading")} testID="portal-skeleton" /> : null}
    </Screen>
  );
}

/** #3846: the link is unknown (or revoked) — what it led to is not known (an estimate, extra work, an invoice): the title is the
 *  company's name when the server gave it, «Документ» otherwise — never «Смета» */
function NoPage({ failed, unknown, onRetry, back, company }: { failed: boolean; unknown?: boolean; onRetry?: () => void; back?: () => void; company?: string }) {
  const { t } = useI18n();
  return (
    <Screen title={company || t("portal.document")} back={back}>
      {/* #4828: a link the server does not know (yet) is NOT «no longer valid» — a client opens a link sent a moment ago: «not found
          or not ready», with «Refresh». A revoked link (the server answers `revoked`) says «no longer valid». No network: say so */}
      <Empty
        icon={unknown ? "clock" : "alert"}
        title={failed ? t("portal.offline") : unknown ? t("estSend.portalNotReady") : t("est.portal.invalid")}
        action={unknown && onRetry ? <Button label={t("estSend.portalRetry")} variant="secondary" onPress={onRetry} testID="portal-retry" /> : undefined}
      />
    </Screen>
  );
}

/** the client's page of an estimate: its header (the company, the number) over the body */
function PortalPage(p: ComponentProps<typeof PortalBody>) {
  const { t, day } = useI18n();
  return (
    <Screen title={p.data.company.name || APP_NAME} back={p.back} subtitle={portalSubtitle(p.data, t, day)}>
      <PortalBody {...p} />
    </Screen>
  );
}

/** «Estimate EST-0006 · 12/22/2026» under the company's name; sent again after a change (#5381) — the day on its own line: «Updated 12/22/2026» */
export function portalSubtitle(data: PortalData, t: (k: DictKey, p?: Record<string, string>) => string, day: (iso: string) => string): string {
  if (data.updatedAt) return `${t("portal.estimate")}${data.number ? ` ${data.number}` : ""}\n${t("c5381.updated", { date: day(data.updatedAt) })}`;
  return [`${t("portal.estimate")}${data.number ? ` ${data.number}` : ""}`, data.sentAt ? day(data.sentAt) : ""].filter(Boolean).join(" · ");
}

/** The body of the client's page — here and, before anything is sent, in the editor's «Как увидит клиент» (#5146): one render, the
 *  screen around it is the caller's. `officeNote`: the preview's note for the office — in the APP's language (it is not for the
 *  client; rule 7) */
export function PortalBody({ at, data, doc, token, back, setRemote, refused, onRefused, officeNote, view, noPriceMarks, openMarks }: {
  /** #5555: whose estimate it is on this phone (its photo is of his house only); none — the saved one of `data` */
  at?: Pick<Estimate, "customerId" | "propertyId">;
  data: PortalData;
  doc: EstimateDoc;
  token: string;
  back?: () => void;
  setRemote: (d: PortalData | null) => void;
  /** #5381: the signature given was for an older version (`afterRefusal`) — said by the signature */
  refused?: boolean;
  onRefused?: (on: boolean) => void;
  officeNote?: string;
  /** #5146: the office looks before anything is sent — the client's page without the office's note, the «turn on the consent» hint
   *  and the PDF button (no dead buttons), nothing on it answers */
  view?: boolean;
  /** #4134: in that view — the lines without a price, said so (the client's own page cannot have them) */
  noPriceMarks?: ReadonlySet<string>;
  /** #5314: in that view — the lines not chosen yet: «Not chosen», the sum not counted */
  openMarks?: ReadonlySet<string>;
}) {
  const store = useStore();
  const { t, money, day } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  // 20в: the invoice paid through the real Payment Element, and what Stripe said (the payment itself comes by the webhook)
  const [online, setOnline] = useState<string | null>(null);
  // back from a bank's or 3DS page: Stripe adds redirect_status; «paid» names the invoice (review 20в №2)
  const back3ds = useLocalSearchParams<{ paid?: string; redirect_status?: string }>();
  const [outcome, setOutcome] = useState<Record<string, OnlineOutcome>>({});
  useEffect(() => {
    const id = back3ds.paid;
    if (!id || !data.invoices.some((i) => i.id === id)) return;
    if (back3ds.redirect_status === "succeeded" || back3ds.redirect_status === "processing") {
      setOutcome((m) => ({ ...m, [id]: back3ds.redirect_status === "succeeded" ? "succeeded" : "processing" }));
    }
    router.setParams({ paid: undefined, redirect_status: undefined, payment_intent: undefined, payment_intent_client_secret: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back3ds.paid, data.invoices.length]);
  const [optionId, setOptionId] = useState<string | null>(null);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  // #5555: the photo under the drawing — by this link; the office's preview on its own phone — by the phone's own files
  const remote = data.source === "cloud" && !view;
  const own = usePagePhotos(at ?? store.db.estimates.find((e) => e.id === data.estimateId));
  const photoOf = useMemo(() => (remote ? pagePhotos(token) : own), [remote, token, own]);

  const approved = (data.status === "approved" || data.status === "awaiting_countersign") && data.approval; // E2a: the client has signed
  const chosen = approved ? data.approval!.optionId : optionId ?? mainOption(doc).id;
  const base = doc.options.find((o) => o.id === chosen) ?? mainOption(doc);
  // #5146 Б1: `addonIds` remembers the picks of every variant; what counts and is signed is this variant's own
  const addons = approved ? data.approval!.addonIds : ownAddons(base, addonIds);
  const tot = optionTotals(doc, withAddons(base, addons));
  const deposit = approved ? data.approval!.depositCents ?? tot.deposit : tot.deposit;

  const sign = async (name: string, svg: string, shown: ConsentShown) => {
    // the office's preview never signs: the client signs by the link (the server refuses a member's portal signature too)
    if (data.preview) return;
    setBusy(true);
    try {
      if (data.source === "local" && data.estimateId) {
        store.approveEstimate(data.estimateId, { optionId: base.id, addonIds: addons, signerName: name, signature: svg, channel: "portal" }, store.db.estimates.find((x) => x.id === data.estimateId)?.customerId ?? "", shown);
      } else {
        setRemote(await acceptPortal(token, { optionId: base.id, addonIds: addons, signer: name, svg, shown }));
        onRefused?.(false);
      }
    } catch (e) {
      const now = data.source === "local" ? undefined : await afterRefusal(token, base.id, e);
      if (!now) return toast.show(portalFail(t, e), undefined, { tone: "bad" });
      onRefused?.(now.changed);
      setRemote(now.data);
    } finally {
      setBusy(false);
    }
  };
  const payingInv = data.invoices.find((i) => i.id === paying);
  const paySim = async () => {
    if (!payingInv || data.preview) return;
    try {
      if (data.source === "local") {
        store.recordPayment(payingInv.id, invoiceOwes(payingInv), "card", "stripe-simulated", true);
      } else {
        setRemote(await paySimulated(token, payingInv.id));
      }
    } catch (e) {
      toast.show(portalFail(t, e), undefined, { tone: "bad" });
    }
  };
  const onlineInv = data.invoices.find((i) => i.id === online);
  const onlineDone = (o: OnlineOutcome) => {
    if (!onlineInv) return;
    setOutcome((m) => ({ ...m, [onlineInv.id]: o }));
    setOnline(null);
    // the webhook may already have recorded it: the page reads the server again (ACH shows as «processing»)
    fetchPortal(token).then((d) => d && setRemote(d)).catch(() => {});
  };
  // the real Payment Element: the company's Stripe takes charges, in the client's browser; the simulation only otherwise
  const canOnline = data.onlinePay && data.source !== "local" && Platform.OS === "web";
  // #5205: a price reduced after its invoice was closed — the card says the new one, as its paper; what is still the client's — once, over the list
  const cuts = new Map(data.invoices.map((i) => [i.id, clientReduced(data, i)]));
  const stillYours = leftRows(data.invoices.find((i) => i.money?.creditLeft)?.money?.creditLeft, t);
  const invoicePdf = (inv: PortalData["invoices"][number]) => {
    const html = clientInvoiceHtml(data, inv.id, { lang: data.lang, payUrl: token && data.source !== "local" ? clientLink(token) : undefined });
    if (html) saveEstimatePdf(html, estimateFileName({ number: inv.number, customer: data.customer })).catch((e) => toast.show(portalFail(t, e), undefined, { tone: "bad" }));
  };
  const pdf = () => {
    const paper = asSigned(data);   // #5384: signed — as it was signed; the page itself is of today
    const signUrl = token && canSignOnline(data, companyToday()) ? clientLink(token) : undefined;
    void photosFor(paper.doc?.pages, photoOf).then((photos) => saveEstimatePdf(estimateHtml(paper, { lang: paper.lang, choice: { optionId: base.id, addonIds: addons }, signUrl, photos }), estimateFileName(paper), paper.lang)).catch((e) => toast.show(portalFail(t, e), undefined, { tone: "bad" }));
  };

  return (
    <>
      {data.source === "local" && back ? (
        <T v="caption" tone="mut">
          {t("portal.preview")}
        </T>
      ) : null}
      <CompanyHeader company={data.company} />
      <Card>
        <T v="caption" tone="mut">
          {t("portal.for")}
        </T>
        <T v="heading">{data.customer.name}</T>
        <T v="body" tone="mut">
          {joinAddress(data.property.address, data.property.city)}
        </T>
        {data.title ? <T v="body">{data.title}</T> : null}
      </Card>

      {/* being changed (#5381) — `UpdatingPage`, never here */}
      {data.status === "draft" ? null : (
        <>
          <EstimateView photoOf={photoOf} doc={doc} optionId={base.id} onOption={setOptionId} addonIds={approved ? addons : addonIds} onAddons={setAddonIds} readOnly={!!approved} terms={data.terms} noPriceMarks={noPriceMarks} openMarks={openMarks} totalLabel={approved && data.contract ? t("inv.parts.estimateTotal") : undefined} />

          {approved ? (
            <Card status="ok">
              <StatusChip status="ok" label={t("portal.approved")} />
              <ChosenVariant signed totalLabel={data.contract ? t("inv.parts.estimateTotal") : undefined} testID="portal-chosen-signed" doc={doc} optionId={data.approval!.optionId} addonIds={addons} totalCents={data.approval!.totalCents} depositCents={deposit} />
              <T v="body">{t("ue.approvedBy", { name: data.approval!.signerName, date: day(data.approval!.signedAt) })}</T>
              <T v="body" tone="mut">
                {t("portal.thanks", { company: data.company.name || APP_NAME })}
              </T>
              {/* E2b: until the company signs, the client knows where the copy will be */}
              {data.status === "approved" ? (
                <StatusChip status="ok" label={t("est.portal.both")} />
              ) : (
                <T v="body">{t("est.portal.awaiting", { company: data.company.name || APP_NAME })}</T>
              )}
            </Card>
          ) : null}
          {approved && data.contract ? <PortalContractParts contract={data.contract} estimateNumber={data.number} invoices={data.invoices} reduced={[...cuts.values()].some(Boolean)} /> : null}
          {approved && data.invoices.length ? (
            <>
              <SectionTitle title={t("portal.invoices")} />
              {stillYours.map((l) => (
                <View key={l.label} testID="portal-still-yours">
                  <StatusNote tone="info" v="body">
                    {`${l.label}: ${money(l.cents)}`}
                  </StatusNote>
                </View>
              ))}
              <CardList>
                {data.invoices.map((inv) => {
                  // #5151: one filled «Оплатить» — the first invoice still owed, or the one whose card form is open
                  const lead = online ?? data.invoices.find((i) => invoiceOwes(i) > i.pendingCents && !outcome[i.id])?.id;
                  const payVariant = inv.id === lead ? ("primary" as const) : ("secondary" as const);
                  const bal = invoiceOwes(inv);
                  // ACH on its way is not money yet, but the client must not be asked for it again
                  const toPay = Math.max(0, bal - inv.pendingCents);
                  const sent = outcome[inv.id];
                  const waiting = bal > 0 && (!!sent || toPay === 0);
                  const tone = bal === 0 ? "ok" : waiting ? "info" : "warn";
                  return (
                    <View key={inv.id} style={{ gap: space[3] }}>
                      <Card status={tone}>
                        <RowView style={{ justifyContent: "space-between" }}>
                          <T v="body" w="semibold" style={{ flex: 1 }}>
                            {[inv.number, inv.title].filter(Boolean).join(" · ")}
                          </T>
                          <StatusChip status={tone} label={bal === 0 ? t("money.paid") : waiting ? t("pay.online.processing") : t("money.awaiting")} />
                        </RowView>
                        <T v="title" tabular>
                          {money(bal === 0 ? cuts.get(inv.id)?.nowCents ?? inv.totalCents : waiting ? bal : toPay)}
                        </T>
                        {/* #5205: money went back — what came and when, then what went back, how and when: the client looks for both in the bank */}
                        {(inv.money?.payments ?? []).some((x) => x.refundedCents > 0)
                          ? inv.money!.payments.map((x, i) => (
                              <View key={i} style={{ gap: space[1] }}>
                                <View testID={`portal-paid-${inv.id}`}>
                                  <T v="body">{[t("portal.paidRow", { amount: money(sumCents([x.amountCents, x.refundedCents])) }), docDay(x.at, data.company.timezone), x.demo ? t("portal.demoPay") : ""].filter(Boolean).join(" · ")}</T>
                                </View>
                                {refundRows(x).map((r, n) => (
                                  <View key={n} testID={`portal-refund-${inv.id}`}>
                                    <T v="body">{[refundWord(r, t), money(r.cents), r.at ? docDay(r.at, data.company.timezone) : ""].filter(Boolean).join(" · ")}</T>
                                  </View>
                                ))}
                              </View>
                            ))
                          : null}
                        {inv.pendingCents > 0 ? (
                          <View testID={`portal-pending-${inv.id}`}>
                            <StatusNote tone="info" v="body">
                              {t("pay.online.pending", { amount: money(inv.pendingCents) })}
                            </StatusNote>
                          </View>
                        ) : null}
                        {sent ? (
                          <T v="caption" tone="mut">
                            {sent === "succeeded" ? t("pay.online.succeeded") : t("pay.online.wait")}
                          </T>
                        ) : waiting ? (
                          <T v="caption" tone="mut">
                            {t("pay.online.processingHint")}
                          </T>
                        ) : null}
                        {toPay > 0 && !sent && data.onlinePay && !canOnline && online !== inv.id && Platform.OS !== "web" ? (
                          <T v="caption" tone="mut">
                            {t("pay.online.webOnly")}
                          </T>
                        ) : null}
                        {(() => {
                          // one way to pay (online, the office's preview — it shows where the button will be, but does not pay — or the demo's
                          // card) and the invoice's PDF: side by side (#5151)
                          const pay =
                            toPay > 0 && !sent && canOnline && online !== inv.id
                              ? { id: `portal-pay-online-${inv.id}`, props: { label: t("pay.online.button"), icon: "wallet" as const, variant: payVariant, onPress: () => setOnline(inv.id) } }
                              : toPay > 0 && !sent && data.onlinePay && Platform.OS !== "web"
                                ? null
                                : toPay > 0 && !sent && data.preview
                                  ? { id: `portal-pay-preview-${inv.id}`, props: { label: t("pay.payByCard"), icon: "wallet" as const, variant: payVariant, disabled: true, onPress: () => {} } }
                                  : toPay > 0 && !sent && !data.onlinePay && data.simulatedPay
                                    ? { id: undefined, props: { label: t("pay.payByCard"), icon: "wallet" as const, variant: payVariant, onPress: () => setPaying(inv.id) } }
                                    : null;
                          const pdf = !view && inv.money ? { id: `portal-invoice-pdf-${inv.id}`, props: { label: t("portal.invoicePdf"), icon: "invoice" as const, variant: "secondary" as const, onPress: () => invoicePdf(inv) } } : null;
                          const main = pay ?? pdf;
                          return main ? <ButtonPair equal={payVariant === "secondary"} ids={{ main: main.id, second: pay ? pdf?.id : undefined }} main={main.props} second={pay ? pdf?.props : null} /> : null;
                        })()}
                      </Card>
                      {online === inv.id ? (
                        <StripeCheckout
                          token={token}
                          invoiceId={inv.id}
                          title={[inv.number, inv.title].filter(Boolean).join(" · ")}
                          amountCents={toPay}
                          onClose={() => setOnline(null)}
                          onDone={onlineDone}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </CardList>
            </>
          ) : approved && deposit > 0 && !data.depositPaid ? (
            <T v="caption" tone="mut">
              {t("portal.payLater", { company: data.company.name || APP_NAME })}
            </T>
          ) : null}
          {approved ? (
            <></>
          ) : (
            <>
              <View testID="portal-sign">
                <SectionTitle title={t("portal.sign")} />
              </View>
              <Card>
                {data.preview && !view ? (
                  <View testID="portal-preview-note">
                    <T v="caption" tone="mut">
                      {officeNote}
                    </T>
                  </View>
                ) : null}
                <ChosenVariant testID="portal-chosen" doc={doc} optionId={base.id} addonIds={addons} noPriceMarks={noPriceMarks} />
                {refused ? (
                  // what to do about it is right under: the new version is on the page, its signature — here
                  <StatusNote tone="info" v="body" testID="portal-refused">
                    {t("c5381.refused")}
                  </StatusNote>
                ) : null}
                {/* the office's preview: the block as the client will see it, nothing in it answers */}
                <ReadOnly value={!!data.preview}>
                  {/* another version — a new block: the consent and the name were given to the one before */}
                  <SignBlock key={mainOption(doc).id} company={data.company.name} onSign={sign} busy={busy} noHint={view} />
                </ReadOnly>
              </Card>
            </>
          )}
        </>
      )}
      {view || !portalHasPdf(data.status) ? null : (
        <View testID="portal-pdf">
          <Button label={data.status === "approved" ? t("est.portal.downloadSigned") : t("portal.pdf")} icon="invoice" variant="secondary" full onPress={pdf} />
        </View>
      )}
      <SimulatedCheckout
        visible={!!payingInv}
        amountCents={payingInv ? invoiceOwes(payingInv) : 0}
        title={payingInv ? [payingInv.number, payingInv.title].filter(Boolean).join(" · ") : ""}
        onClose={() => setPaying(null)}
        onPaid={paySim}
      />
      {data.company.phone ? (
        <T v="caption" tone="mut">
          {data.company.name} · {data.company.phone}
        </T>
      ) : null}
    </>
  );
}

/** #5381: the contractor is changing the estimate, or has not sent it yet: what happens, who sends it, and a call — nothing of the version nobody sent */
function UpdatingPage({ data, back, refused }: { data: PortalData; back?: () => void; refused: boolean }) {
  const { t } = useI18n();
  const company = data.company.name || APP_NAME;
  const tel = telHref(data.company.phone);
  return (
    <Screen title={company} back={back} subtitle={data.number ? `${t("portal.estimate")} ${data.number}` : undefined}>
      {data.source === "local" && back ? (
        <T v="caption" tone="mut">
          {t("portal.preview")}
        </T>
      ) : null}
      <Empty
        testID="portal-updating"
        icon={data.sentAt ? "pencil" : "clock"}
        title={t(data.sentAt ? "c5381.updating" : "c5381.notReady")}
        hint={[refused ? t("c5381.refusedDraft") : "", t(data.sentAt ? "c5381.updatingHint" : "c5381.notReadyHint", { company })].filter(Boolean).join(" ")}
        action={tel ? <Button label={t("client.call")} icon="phone" variant="secondary" onPress={() => void Linking.openURL(tel).catch(() => undefined)} testID="portal-call" /> : undefined}
      />
      <CompanyHeader company={data.company} />
    </Screen>
  );
}

/** E2b: expired before the client signed, or declined by the company — only who to call, nothing of the estimate.
 *  7а-3: closed by its owner — only the name (no phone: docs/specs/22 §3.3 q.1). */
function ExpiredPage({ data, back }: { data: PortalData; back?: () => void }) {
  const { t } = useI18n();
  const company = data.company.name || APP_NAME;
  const declined = data.status === "declined";
  const closed = data.status === "closed";
  const status = closed ? "neutral" : declined ? "bad" : "warn";
  const label = closed ? t("fr8.portal.closedChip") : declined ? t("est.portal.declined", { company }) : t("est.portal.expired", { company });
  return (
    <Screen title={company} back={back}>
      <Card status={status}>
        <StatusChip status={status} label={label} />
        {closed ? <T v="body">{t("fr8.portal.closed", { company })}</T> : null}
        {data.company.phone && !closed ? <T v="body">{data.company.phone}</T> : null}
      </Card>
    </Screen>
  );
}

function CompanyHeader({ company }: { company: PortalData["company"] }) {
  const [logo, setLogo] = useState<{ w: number; h: number }>();
  useEffect(() => {
    if (company.logo) Image.getSize(company.logo, (w, h) => setLogo({ w, h }), () => undefined);
  }, [company.logo]);
  const lines = [
    company.address,
    ...company.contacts.map((x) => [[x.name, x.title].filter(Boolean).join(", "), x.phone].filter(Boolean).join(" · ")),
    company.contacts.length ? undefined : company.phone,
    company.email,
    company.website,
    ...company.licenses.map(licenseLine),
  ].filter(Boolean) as string[];
  if (!company.logo && !lines.length) return null;
  return (
    <Card>
      <RowView style={{ alignItems: "flex-start" }}>
        {company.logo ? (
          <Image testID="portal-logo" source={{ uri: company.logo }} resizeMode="contain" style={{ ...logoBox(logo?.w, logo?.h), borderRadius: nestedRadius(NEST_OUTERS.card.r, NEST_OUTERS.card.pad) }} accessibilityLabel={company.name} />
        ) : null}
        <View style={{ flex: 1, gap: space[1] }}>
          {lines.map((l, i) => (
            <T key={i} v="caption" tone="mut">
              {l}
            </T>
          ))}
        </View>
      </RowView>
    </Card>
  );
}
