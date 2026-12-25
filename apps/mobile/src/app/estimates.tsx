import { useState } from "react";
import { router } from "expo-router";
import { useI18n } from "@/i18n";
import { useKeptPlace } from "@/nav/useKeptPlace";
import { useHelp } from "@/features/help/useHelp";
import { useStore } from "@/data/store";
import { canSeeEstimate } from "@/features/access";
import { EstimateCardBody, estimateSubtitle } from "@/features/EstimateCard";
import { SignedCopyHost } from "@/features/SignedCopy";
import { useEstimateList } from "@/features/boards";
import { useListPanel } from "@/nav/listPanel";
import { ListPanel } from "@/ui/listPanel";
import { MoneyTotal, useMoneyChips, useMoneyCreate } from "@/features/moneyTabs";
import { Empty } from "@/ui/surfaces";
import { ListScreen } from "@/ui/templates";

/**
 * «Деньги → Сметы» — the List template (DS §12.11 #2350, LAYOUT-RULES §2–§3, BUILD-SPEC §2.9, design/gorix-ds/GORIX-DS.md §12.11 №8).
 * The screen's one job: see which estimates wait for me or for the client, and open the one needed.
 * «Деньги» · search icon · «＋» (new estimate / from a template) → «Сметы · Счета · Оплаты» one strip → one line of its sums (MoneyTotal, #2993) →
 * grouped rows 56 (initials, name, «работа · что с ней», the sum once). No main button: making a new one is «＋».
 */
export default function Estimates() {
  const { t } = useI18n();
  const help = useHelp("moneyEstimates");
  const { q, setQ, place } = useKeptPlace("/estimates");
  const [allDone, setAllDone] = useState(false);
  const chips = useMoneyChips("estimates");
  const { create, onCreate } = useMoneyCreate();
  const { groups, row } = useEstimateList(q, allDone, () => setAllDone(true));
  // 1280: the open estimate beside the list, `/estimates?open=<id>` (spec 06 «Панель 1280»); 390/820 — its own screen. The tech: only his own
  const { db, role, mode } = useStore();
  const mayOpen = (id: string) => canSeeEstimate(db, { role, mode, me: db.me }, id);
  const panel = useListPanel(groups.flatMap((g) => g.rows.map((e) => e.id)), (id) => `/estimate/${id}`, (id) => db.estimates.some((x) => x.id === id) && mayOpen(id));
  const openE = panel.openId && mayOpen(panel.openId) ? db.estimates.find((x) => x.id === panel.openId) : undefined;
  // #1412: as the estimate's screen — «⋯» in the panel's header row, the main button at the top of the card
  const aside = openE ? (
    <SignedCopyHost key={openE.id}>
      <EstimateCardBody
        e={openE}
        frame={({ more, main, body }) => (
          <ListPanel title={[openE.number, openE.title].filter(Boolean).join(" · ") || t("est.detail")} subtitle={estimateSubtitle(db, openE)} outside={panel.outside} more={more} onOpen={panel.full} onClose={panel.close}>
            {main}
            {body}
          </ListPanel>
        )}
      />
    </SignedCopyHost>
  ) : undefined;
  return (
    <ListScreen
      testID="est-list"
      // #5432: the way to «Корзина» from the list
      more={[{ key: "trash", label: t("del.trash"), icon: "trash" as const, testID: "est-more-trash" }]}
      onMore={() => router.push("/settings/trash")}
      help={help}
      title={t("nav.money")}
      // #3018 (founder #3017): each estimate its own card
      separate
      place={place}
      search={{ placeholder: t("card.filter.searchEstimates"), value: q, onChange: setQ }}
      chips={chips}
      chipsAs="segment"
      filters={<MoneyTotal tab="estimates" />}
      create={create}
      onCreate={onCreate}
      groups={groups}
      aside={aside}
      // #2992 (lists B): the sum alone on the right — no «Сумма» word over it in every row (DS §5.5: the words of the columns stand once)
      row={(e) => ({ ...row(e), onPress: () => panel.open(e.id), selected: e.id === panel.openId })}
      empty={<Empty icon="invoice" title={t("board.noEstimates")} />}
    />
  );
}
