/**
 * #4406 (rule 33, DS §13.2 «исправить можно здесь же»): «Вписать ширину» of the measurement's banner — the coil blank widths of the
 * pairs the engine found without one, right on the measurement; saved into the module's settings (`rules.coilBlankIn`), one «Вернуть».
 * The same widths are in «Настройки модуля → Правила расчёта». Only shared components and tokens (rule 29).
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { pairKey, pairsText, readBlank, type BlankPair } from "../coilBlank";
import { setPath } from "../settings";

export function CoilBlankSheet({ visible, pairs, onClose }: { visible: boolean; pairs: readonly BlankPair[]; onClose: () => void }) {
  const store = useStore();
  const toast = useToast();
  const { t } = useI18n();
  const [text, setText] = useState<Record<string, string>>({});
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (visible) { setText({}); setBad(false); }
  }, [visible]);
  const label = (p: BlankPair) => pairsText([p], (x) => t(`mod.gutters.attr.p.${x}` as never));
  const filled = pairs.filter((p) => (text[pairKey(p)] ?? "").trim() !== "");
  const save = () => {
    const widths = filled.map((p) => [pairKey(p), readBlank(text[pairKey(p)]!)] as const);
    if (!widths.length || widths.some(([, w]) => w === null)) return setBad(true);
    const raw = store.db.company?.modules?.gutters?.settings;
    let next: Record<string, unknown> = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    for (const [k, w] of widths) next = setPath(next, ["rules", "coilBlankIn", k], w);
    const undo = store.saveModuleSettings("gutters", next);
    if (!undo) return setBad(true);
    toast.show(store.online ? t("mod.gutters.blank.saved") : t("offline.queued"), undo);
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("mod.gutters.blank.sheetTitle")}
      dirty={filled.length > 0}
      onSave={save}
      footer={<View testID="view-blank-save"><Button label={t("mod.gutters.blank.save")} size="bar" full disabled={!filled.length} onPress={save} /></View>}
    >
      <View style={{ gap: space[3] }} testID="view-blank-sheet">
        <T v="caption" tone="mut">{t("mod.gutters.blank.sheetHint")}</T>
        {pairs.map((p) => (
          <TextField
            key={pairKey(p)}
            testID={`view-blank-${p.profile}-${p.size}`}
            float
            label={label(p)}
            type="number"
            suffix={t("mod.gutters.blank.in")}
            value={text[pairKey(p)] ?? ""}
            onChangeText={(v) => { setBad(false); setText((s) => ({ ...s, [pairKey(p)]: v })); }}
            error={bad && (text[pairKey(p)] ?? "").trim() !== "" && readBlank(text[pairKey(p)]!) === null ? t("mod.gutters.blank.bad") : undefined}
          />
        ))}
      </View>
    </Sheet>
  );
}
