/** «Сохранить как шаблон». Moved out of features/EstimateCard.tsx as it was (#5571, spec 93 §3). */
import { useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import type { Estimate } from "@/data/types";
import { useI18n } from "@/i18n";
import { cleanEstimateTemplate, ESTIMATE_TEMPLATE_NAME_MAX, templateOfEstimate } from "@/features/estimateTemplate";
import { Button, TextField } from "@/ui/controls";
import { T } from "@/ui/primitives";
import { Sheet, useToast } from "@/ui/overlays";
import { SheetFooter } from "@/ui/sheetFooter";

/** «Сохранить как шаблон» (spec 07 §7.1, §11): a name, then the estimate without client, property, lead or signatures */
export function SaveTemplateSheet({ e, onClose, visible, onExited }: { e: Estimate; onClose: () => void; visible: boolean; onExited: () => void }) {
  const store = useStore();
  const { t } = useI18n();
  const toast = useToast();
  const [name, setName] = useState(e.title);
  const [done, setDone] = useState(false);
  const save = () => {
    if (done || !name.trim()) return;
    const tpl = templateOfEstimate(store.db, e, name);
    if (!tpl) return;
    // what the server would refuse is never queued: say so instead of «сохранён»
    if (!cleanEstimateTemplate(tpl)) {
      toast.show(t("est.tpl.cannot"), undefined, { tone: "bad" });
      return;
    }
    setDone(true);
    const undo = store.saveEstimateTemplate(tpl);
    toast.show(store.online ? t("est.tpl.saved", { name: name.trim() }) : t("offline.queued"), undo);
    onClose();
  };
  return (
    <Sheet visible={visible} onExited={onExited} onClose={() => { setName(e.title); onClose(); }} title={t("est.tpl.saveAs")} dirty={!done && name !== e.title} onSave={name.trim() ? save : undefined}>
      <View testID="est-tpl-save-sheet" style={{ gap: space[3] }}>
        <T v="caption" tone="mut">{t("est.tpl.saveHint")}</T>
        <View testID="est-tpl-save-name">
          <TextField type="text" required label={t("est.tpl.name")} value={name} onChangeText={(v) => setName(v.slice(0, ESTIMATE_TEMPLATE_NAME_MAX))} />
        </View>
        <SheetFooter>
          <View testID="est-tpl-save">
            <Button label={t("est.tpl.saveAs")} icon="copy" full disabled={!name.trim() || done} onPress={save} />
          </View>
        </SheetFooter>
      </View>
    </Sheet>
  );
}
