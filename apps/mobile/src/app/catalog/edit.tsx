/** /catalog/edit — «Проверьте цены» (#5428) of named items of the price list — the estimate editor's «Поставить цены». */
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/data/store";
import { canEditCatalog } from "@/features/access";
import { CheckPricesScreen } from "@/features/CheckPricesScreen";
import { useI18n } from "@/i18n";
import { itemLabel } from "@/modules/registry";

export default function CheckPricesRoute() {
  const store = useStore();
  const { t } = useI18n();
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/catalog"));
  const list = canEditCatalog(store.role) && typeof ids === "string" ? ids.split(",").filter(Boolean) : [];
  return <CheckPricesScreen ids={list} nameOf={(it) => itemLabel(it, t)} back={back} />;
}
