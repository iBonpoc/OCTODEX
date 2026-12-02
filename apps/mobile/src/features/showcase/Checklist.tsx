import { space } from "@octo/design-tokens";
import { useState } from "react";
import { View } from "react-native";
import { useI18n } from "@/i18n";
import { CheckList, type CheckItem } from "@/ui/checkList";
import { ChecklistProgress } from "@/ui/checklistProgress";
import { T } from "@/ui/primitives";
import { Card, SectionTitle } from "@/ui/surfaces";
import { SECTIONS } from "./registry";

/** the checklist with progress (DS §9 А4, sample S41 Task Progress Card, #3480): the header's three states and a live list to tick */
export function ChecklistSection() {
  const { t, tn } = useI18n();
  const s = SECTIONS.find((x) => x.id === "checklist")!;
  const [items, setItems] = useState<CheckItem[]>(() =>
    (["ds.chk.i1", "ds.chk.i2", "ds.chk.i3", "ds.chk.i4", "ds.chk.i5", "ds.chk.i6", "ds.chk.i7"] as const).map((k, i) => ({ key: `i${i + 1}`, label: t(k), done: i < 3 })),
  );
  return (
    <View testID="showcase-checklist" style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      <Card>
        <T v="caption" tone="mut">{t("ds.chk.hint")}</T>
        <CheckList testID="showcase-chk" caption={t("ds.chk.caption")} items={items} onToggle={(k, d) => setItems((xs) => xs.map((x) => (x.key === k ? { ...x, done: d } : x)))} />
      </Card>
      <Card>
        <T v="caption" tone="mut">{t("ds.chk.states")}</T>
        <ChecklistProgress testID="showcase-chk-idle" caption={t("ds.chk.caption")} done={0} total={4} idle={tn("r1.itemsN", 4)} />
        <ChecklistProgress testID="showcase-chk-some" caption={t("ds.chk.caption")} done={3} total={7} />
        <ChecklistProgress testID="showcase-chk-all" caption={t("ds.chk.caption")} done={7} total={7} />
      </Card>
    </View>
  );
}
