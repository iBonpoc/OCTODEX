/**
 * «Не выбрано» (#5314): what the client had not chosen, asked for the whole drawing at once. Only the open questions; answered now — every
 * gutter and downspout where it was open takes it (one set by hand stays), one step of «Назад» and «Вернуть» for 5 s (rule 5). Closed — still open.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useRequiredForm } from "@/ui/requiredForm";
import type { OpenChoices } from "../canvas/undecided";
import type { Choices } from "../settings";
import { AttrBody } from "./AttrPanel";
import { anyAnswer, missing, NO_ANSWERS, type MaterialAnswers } from "./materialAnswers";
import { MaterialQuestions } from "./MaterialQuestions";

export function OpenChoicesSheet({ visible, open, ch, dsNow, onPick, onClose }: { visible: boolean; open: OpenChoices; ch: Choices; dsNow: { shape: string; dsStyle?: string }; onPick: (a: MaterialAnswers) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [a, setA] = useState<MaterialAnswers>(NO_ANSWERS);
  const form = useRequiredForm();
  useEffect(() => { if (visible) { setA(NO_ANSWERS); form.clearAll(); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  // always on, as «Начать»: with nothing answered it shows what to choose (DS §11 п.3); one answer is enough — the rest stays for later
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const save = () =>
    form.submit(anyAnswer(a) ? [] : missing(a, open).map((id) => ({ id, text: t("mod.gutters.open.pick") })), () => onPick(a), (id) => setJump((x) => ({ id, n: (x?.n ?? 0) + 1 })));
  return (
    <Sheet
      title={t("mod.gutters.open.sheetTitle")}
      visible={visible}
      height="large"
      onClose={onClose}
      dirty={anyAnswer(a)}
      onSave={save}
      footer={<View testID="open-save"><Button label={t("mod.gutters.open.save")} size="bar" full onPress={save} /></View>}
    >
      <AttrBody inSheet>
        <View testID="open-sheet" style={{ gap: space[4] }}>
          <T v="caption" tone="mut">{t("mod.gutters.open.sheetHint")}</T>
          <MaterialQuestions later={false} asked={open} a={a} onAnswer={(x) => { form.clearAll(); setA(x); }} ch={ch} dsNow={dsNow} form={form} jump={jump} />
        </View>
      </AttrBody>
    </Sheet>
  );
}
