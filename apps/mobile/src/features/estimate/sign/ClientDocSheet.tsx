/** The client's document on the estimate's screen — a sheet in the client's language. Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { isForeign } from "@/features/foreignDeal";
import { officeEstimate } from "@/features/techPrices";
import { type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import type { DB, Estimate } from "@/data/types";
import { I18nOverride, useI18n, type DictKey } from "@/i18n";
import { EstimateView } from "@/features/EstimateView";
import { clientDoc } from "@/features/estimateDoc";
import { estimateLanguage } from "@/data/people";
import { termsForClient } from "@/features/estimateTerms";
import { T } from "@/ui/primitives";
import { Card } from "@/ui/surfaces";
import { usePagePhotos } from "@/features/usePagePhotos";
import type { DocLang } from "@/i18n/translate";

/** #1304: the Terms the client reads before signing on site — the same rule as /p/ and the PDF (termsForClient) */
export const clientTerms = (db: DB, e: Estimate) =>
  termsForClient(e.doc, db.company, estimateLanguage(db, e), !!e.approval || e.status === "approved" || e.status === "awaiting_countersign");

/**
 * #4822 п.Б (руководитель смены 61, design review Б1): the client's document as ONE sheet — a card from its caption «Документ клиенту ·
 * английский» (the app's language) to its end (the signature where there is one); inside — the client's language (rule 7). The same
 * sheet in every status, so the change of language always reads as meant.
 */
export function ClientSheet({ lang, children }: { lang: DocLang; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <View testID="est-sheet">
      <Card>
        <View testID="est-sheet-head">
          <T v="caption" w="semibold" tone="mut">
            {t("est.sheet.title", { lang: t(`est.sheet.lang.${lang}` as DictKey) })}
          </T>
        </View>
        {children}
      </Card>
    </View>
  );
}

/** #5381: the editor, opened on one line of the card (the option that holds it) */
export const openLine = (id: string, lineId: string) => router.push(`/estimate/new?id=${id}&line=${encodeURIComponent(lineId)}`);

/** a signed / declined / countersigned estimate's document — the client's sheet, read only */
export function ClientDocSheet({ e, optionId, addonIds, priced, onLine }: { e: Estimate; optionId: string; addonIds: string[]; /** #5146: the technician signs it for the company — he reads the sums of what he signs */ priced?: boolean; /** #5381: never for a signed one */ onLine?: (lineId: string) => void }) {
  const { db, role } = useStore();
  const lang = estimateLanguage(db, e);
  const photoOf = usePagePhotos(e);
  return (
    <ClientSheet lang={lang}>
      <I18nOverride lang={lang}>
        <View testID="est-client-doc">
          <EstimateView photoOf={photoOf} doc={clientDoc(e.doc!, !!e.pricesHidden)} optionId={optionId} addonIds={addonIds} onLine={onLine} readOnly terms={clientTerms(db, e)} noMoney={isForeign(e) || !!e.pricesHidden || (!priced && officeEstimate(e, { role, me: db.me }))} />
        </View>
      </I18nOverride>
    </ClientSheet>
  );
}
