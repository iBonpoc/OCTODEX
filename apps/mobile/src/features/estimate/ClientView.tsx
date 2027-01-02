/**
 * «Как увидит клиент» (#5146 А2, founder 23.12: «Написано „Показ клиенту включен“, но по факту ничего не поменялось»): the client's
 * page full screen, read only, before anything is sent — for a draft too (no link, nothing saved). The page is `/p/`'s own body
 * (`PortalBody`, data from `portalFromEstimate` — `clientDoc` inside: no costs, no hidden lines); the header is in the app's
 * language, the page in the client's (rule 7). «×», Esc and «Назад» close it.
 */
import { View } from "react-native";
import { APP_NAME } from "@/config/product";
import { space } from "@octo/design-tokens";
import { portalFromEstimate, type PortalData } from "@/cloud/portal";
import { useStore } from "@/data/store";
import type { Customer, Estimate, EstimateDoc, Property } from "@/data/types";
import { estimateLanguage } from "@/data/people";
import { PortalBody, portalSubtitle } from "@/app/p/[token]";
import { activeLines } from "@octo/estimating-engine";
import { exemptDoc, mainOption, optionTotals, titleToSave } from "@/features/estimateDoc";
import { isBlank } from "@/features/estimateRows";
import { isSignedEstimate } from "./notesTerms";
import { openIds } from "./noPrice";
import { docProblems } from "./lineProblems";
import { I18nOverride, tFor, useI18n, type DictKey } from "@/i18n";
import { withModulePages } from "@/modules/registry";
import { T } from "@/ui/primitives";
import { ViewScreen } from "@/ui/templates/ViewScreen";

type Props = {
  estimateId: string;
  existing: Estimate | undefined;
  doc: EstimateDoc;
  title: string;
  customer: Customer | undefined;
  property: Property | undefined;
  leadId: string | undefined;
  onClose: () => void;
};

/** what the client would get if the estimate were sent as it stands on the screen; a signed one — as it was signed */
export function ClientView({ visible, estimateId, existing, doc, title, customer, property, leadId, onClose }: Props & { visible: boolean }) {
  const store = useStore();
  const { t } = useI18n();
  const at = { customerId: customer?.id ?? "", leadId, sentAt: existing?.sentAt };
  const lang = estimateLanguage(store.db, at);
  const shown = (): Estimate => {
    if (existing && isSignedEstimate(existing)) return existing;
    // the same cleaning as «Готово»: no empty lines, a tax exempt client without tax
    const clean = exemptDoc({ ...doc, options: doc.options.map((o) => ({ ...o, lines: activeLines(o.lines).filter((l) => !isBlank(l)) })) }, !!customer?.taxExempt);
    // #5555: the page with the drawing as the save makes it; one that went out and was not touched keeps its own
    const kept = existing && existing.status !== "draft" && existing.doc === doc;
    const whole = kept ? clean : withModulePages(store.db, { id: estimateId, customerId: customer?.id ?? "", propertyId: property?.id ?? "", doc: clean });
    return {
      ...existing,
      ...at,
      id: estimateId,
      propertyId: property?.id ?? "",
      // not «draft»: the client never sees a draft — this is the page after the send
      status: "sent",
      approval: undefined,
      countersign: undefined,
      doc: whole,
      totalCents: optionTotals(clean, mainOption(clean)).total,
      // the title the save would write: it never names a hidden line (#5571)
      title: kept && title.trim() ? title.trim() : titleToSave(title, clean, tFor(lang)("ue.title"), existing?.doc),
    };
  };
  const e = shown();
  // the lines the editor marks «Нет цены» (the same rule): the client's view says «No price», never «$0.00»
  const noPriceMarks = e.doc && !isSignedEstimate(e) ? new Set(docProblems(e.doc, { costsVisible: false, catalog: store.db.catalog }).noPrice.map((x) => x.lineId)) : undefined;
  // #5314: not chosen — «Not chosen» and no sum, as on the estimate's own screen; `clientDoc` drops the marks, so they come from here
  const openMarks = e.doc && !isSignedEstimate(e) ? openIds(e.doc) : undefined;
  // the lead's client to be is not in the store yet: the name and the address of the screen
  const data: PortalData = {
    ...portalFromEstimate(store.db, e, store.companyName ?? APP_NAME),
    customer: { name: customer?.name ?? "" },
    property: { address: property?.address ?? "", city: property?.city },
  };
  return (
    <ViewScreen visible={visible} testID="est-client-view" title={t("est.client.on")} sub={t("est.client.viewSub", { lang: t(`est.sheet.lang.${data.lang}` as DictKey) })} onClose={onClose}>
      <I18nOverride lang={data.lang}>
        <ClientPage at={e} data={data} noPriceMarks={noPriceMarks} openMarks={openMarks} />
      </I18nOverride>
    </ViewScreen>
  );
}

/** inside the client's language: the company and the number (the header of `/p/`), then the page's body */
function ClientPage({ at, data, noPriceMarks, openMarks }: { at: Pick<Estimate, "customerId" | "propertyId">; data: PortalData; noPriceMarks?: ReadonlySet<string>; openMarks?: ReadonlySet<string> }) {
  const { t, day } = useI18n();
  return (
    <>
      <View style={{ gap: space[1] }}>
        <T v="display">{data.company.name || APP_NAME}</T>
        <T v="body" tone="mut">
          {portalSubtitle(data, t, day)}
        </T>
      </View>
      <PortalBody at={at} data={data} doc={data.doc!} token="" setRemote={() => {}} view noPriceMarks={noPriceMarks} openMarks={openMarks} />
    </>
  );
}
