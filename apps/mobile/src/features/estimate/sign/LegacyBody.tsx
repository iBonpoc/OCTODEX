/** An older estimate without a document: its lines and the signature on site. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { cashOr, isForeign } from "@/features/foreignDeal";
import { useState } from "react";
import { View } from "react-native";
import { haptics } from "@/ui/haptics";
import { size } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { I18nOverride, useI18n } from "@/i18n";
import { companyForPortal } from "@/cloud/portal";
import { SignConsent, useConsentShown } from "@/features/SignBlock";
import { SignaturePad } from "@/features/SignaturePad";
import { StackBackGestureOff } from "@/nav/StackBackGestureOff";
import { estimateLanguage } from "@/data/people";
import type { ConsentShown } from "@/data/esign";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Card, Divider, RowView, SectionTitle } from "@/ui/surfaces";
import { canCountersign, canSignDraftOnSite } from "@/features/estimateSign";
import { CountersignCard } from "@/features/estimate/sign/CountersignCard";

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
export function LegacyBody({ e, closed }: { e: Estimate; /** no prices to read and nothing to sign here (another's deal; the technician — until he opens the signature) */ closed?: boolean }) {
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
