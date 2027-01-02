import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { font, radius, space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { startOnlinePay } from "@/cloud/portal";
import { useTheme } from "@/theme/ThemeProvider";
import { Button, StatusChip } from "@/ui/controls";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { Card, RowView } from "@/ui/surfaces";
import { loadStripeJs, type StripeLike } from "./stripeJs";
import { StatusNote } from "@/ui/statusNote";

export type OnlineOutcome = "succeeded" | "processing";
type Phase = "loading" | "ready" | "paying" | "error";

/** the edge function's / Stripe's refusal → the client's words (never Stripe's or the database's English text) */
const ERR: Record<string, DictKey> = {
  not_connected: "pay.online.err.unavailable",
  not_configured: "pay.online.err.unavailable",
  live_refused: "pay.online.err.unavailable",
  closed: "pay.online.err.closed",
  not_found: "pay.online.err.closed",
  nothing_to_pay: "pay.online.err.nothing",
  retry_later: "pay.online.err.retry",
};

/**
 * Step 20в (docs/specs/35-stripe.md): the real Stripe Payment Element on /p/, in place of SimulatedCheckout when the company's
 * Stripe takes charges. Web only (the client's browser). The card or bank details go from the client's browser straight to Stripe
 * (js.stripe.com) — never through our server or this code. ACH comes first from $1,000 (the order comes from stripe-pay).
 * Nothing is recorded here: the payment appears when Stripe's webhook reaches the server (20г).
 * A panel on the page, NOT a Sheet: a modal's focus trap (react-native-web) would pull the focus back from Stripe's own windows
 * (3DS, the bank link of ACH), which Stripe.js puts straight into <body> — the client could not type there (review 20в №1).
 */
export function StripeCheckout({
  token,
  invoiceId,
  title,
  amountCents,
  onClose,
  onDone,
}: {
  token: string;
  invoiceId: string | null;
  title: string;
  amountCents: number;
  onClose: () => void;
  onDone: (o: OnlineOutcome) => void;
}) {
  const { t, money, lang } = useI18n();
  const { c, name } = useTheme();
  // #4694 (founder 18.12, «одна форма»): Stripe's fields are fields — `radius.field` wherever they stand (the nesting rule §6.1а
  // no longer applies to controls)
  const fieldR = radius.field;
  const host = useRef<HTMLElement | null>(null);   // on the web a View is a <div>
  const session = useRef<{ stripe: StripeLike; elements: ReturnType<StripeLike["elements"]> } | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [err, setErr] = useState<string | null>(null);
  const [amount, setAmount] = useState(amountCents);
  const busy = useRef(false);

  useEffect(() => {
    if (!invoiceId || Platform.OS !== "web") return;
    let gone = false;
    setPhase("loading");
    setErr(null);
    setAmount(amountCents);   // this invoice's sum from the first frame — never the last invoice's or $0
    session.current = null;
    busy.current = false;
    (async () => {
      const r = await startOnlinePay(token, invoiceId);
      if (gone) return;
      if (r.state === "processing") return onDone("processing");
      if (r.state === "error") {
        // too many tries (spec 35 §4д): how long to wait, in whole minutes
        if (r.error === "rate_limited") setErr(t("pay.online.err.busy", { n: Math.max(1, Math.ceil((r.retryAfterS ?? 600) / 60)) }));
        else setErr(t(ERR[r.error] ?? "pay.online.err.retry"));
        return setPhase("error");
      }
      const stripe = await loadStripeJs(r.publishableKey, { stripeAccount: r.account, locale: lang }).catch(() => null);
      if (gone) return;
      if (!stripe) {
        setErr(t("pay.online.err.retry"));
        return setPhase("error");
      }
      const elements = stripe.elements({
        clientSecret: r.clientSecret,
        // the app's font in Stripe's own frame (#4694: Inter) — without it the form falls back to the system font
        fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" }],
        // the form looks like the page: the theme, its ink and radius (rule 1 — token values only)
        appearance: {
          theme: name === "dark" ? "night" : "stripe",
          variables: { colorPrimary: c.ink, colorText: c.ink, colorBackground: c.bg, colorDanger: c.status.bad.fill, borderRadius: `${fieldR}px`, fontFamily: font.family },
        },
      });
      const el = elements.create("payment", { layout: "tabs", paymentMethodOrder: r.methods });
      const node = host.current;
      if (!node) {
        setErr(t("pay.online.err.retry"));
        return setPhase("error");
      }
      (node as HTMLElement & { scrollIntoView?: (o: object) => void }).scrollIntoView?.({ block: "nearest" });
      el.mount(node);
      session.current = { stripe, elements };
      setAmount(r.amountCents || amountCents);
      setPhase("ready");
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId, token]);

  const pay = async () => {
    const s = session.current;
    if (!s || busy.current) return;   // two taps in one frame are one payment
    busy.current = true;
    setPhase("paying");
    setErr(null);
    const r = await s.stripe
      .confirmPayment({ elements: s.elements, redirect: "if_required", confirmParams: { return_url: `${window.location.origin}${window.location.pathname}?paid=${invoiceId}` } })
      .catch(() => ({ error: { message: undefined } }) as const);
    if ("error" in r && r.error) {
      // Stripe's message is for the client and already in their language (locale); without one — ours
      setErr(r.error.message ?? t("pay.online.err.retry"));
      busy.current = false;
      return setPhase("ready");
    }
    const st = "paymentIntent" in r ? r.paymentIntent?.status : undefined;
    onDone(st === "succeeded" ? "succeeded" : "processing");
  };

  return (
    <Card>
      <View style={{ gap: space[3] }} testID="stripe-checkout">
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="heading">{t("pay.online.title")}</T>
          <StatusChip status="warn" label={t("portal.demoPay")} />
        </RowView>
        <RowView style={{ justifyContent: "space-between" }}>
          <T v="body" tone="mut">
            {title}
          </T>
          <T v="title" tabular>
            {money(amount)}
          </T>
        </RowView>
        {Platform.OS !== "web" ? (
          <T v="body">{t("pay.online.webOnly")}</T>
        ) : (
          <>
            {phase === "loading" ? (
              <View testID="stripe-loading">
                <T v="caption" tone="mut">
                  {t("pay.online.loading")}
                </T>
              </View>
            ) : null}
            {/* the Payment Element is mounted here (an iframe of js.stripe.com) */}
            <View ref={host as never} testID="stripe-payment-element" style={{ minHeight: phase === "error" ? 0 : space[8] }} />
            {err ? (
              <View testID="stripe-error">
                <StatusNote tone="bad" v="body">
                  {err}
                </StatusNote>
              </View>
            ) : null}
            <T v="caption" tone="mut">
              {t("pay.online.secure")}
            </T>
          </>
        )}
        {/* «Закрыть» and «Оплатить» side by side (#5151); the app has no card form — there «Закрыть» alone */}
        {Platform.OS !== "web" ? (
          <View testID="stripe-close">
            <Button label={t("common.close")} variant="ghost" full disabled={phase === "paying"} onPress={onClose} />
          </View>
        ) : (
          <ButtonPair
            ids={{ main: "stripe-pay", second: "stripe-close" }}
            main={{ label: t("pay.payAmount", { amount: money(amount) }), icon: "check", disabled: phase !== "ready", onPress: pay }}
            second={{ label: t("common.close"), variant: "ghost", disabled: phase === "paying", onPress: onClose }}
          />
        )}
      </View>
    </Card>
  );
}
