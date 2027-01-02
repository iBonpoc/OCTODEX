/** The client signs on this phone: the document, the check, the signature. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { officeEstimate } from "@/features/techPrices";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useEstimateGo } from "@/features/estimate/here";
import { haptics } from "@/ui/haptics";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { I18nOverride, useI18n } from "@/i18n";
import { companyForPortal } from "@/cloud/portal";
import { ChosenVariant, EstimateView } from "@/features/EstimateView";
import { ownAddons } from "@/features/estimate/compareOptions";
import { SignBlock } from "@/features/SignBlock";
import { clientDoc, mainOption } from "@/features/estimateDoc";
import { beforeSend } from "@/features/sendEstimate";
import { estimateNotes } from "@/modules/registry";
import { estimateLanguage } from "@/data/people";
import { T } from "@/ui/primitives";
import { useToast } from "@/ui/overlays";
import { Divider, SectionTitle } from "@/ui/surfaces";
import { isEstimateEditable } from "@/features/estimateStatus";
import { canCountersign, canSignDraftOnSite } from "@/features/estimateSign";
import { usePagePhotos } from "@/features/usePagePhotos";
import { noPriceIds } from "@/features/estimate/noPrice";
import { linesOrNotes, optionNameOf, SendCheck } from "@/features/estimate/send/SendCheck";
import { clientTerms, ClientSheet } from "@/features/estimate/sign/ClientDocSheet";

export function OnSiteSign({ e, noPriceMarks, openMarks, onActive, onLine }: { e: Estimate; /** #5314 */ openMarks?: ReadonlySet<string>; /** #4134: the lines without a price, marked «Без цены» */ noPriceMarks?: ReturnType<typeof noPriceIds>; onActive?: (on: boolean) => void; /** #5381 */ onLine?: (lineId: string) => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const go = useEstimateGo();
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
  const photoOf = usePagePhotos(e);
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
            onEdit={isEstimateEditable(e.status) && !officeEstimate(e, { role: store.role, me: store.db.me }) ? () => go(`/estimate/new?id=${e.id}`) : undefined}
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
