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
import { anyAnswer, NO_ANSWERS, onlyColoured, type MaterialAnswers } from "./materialAnswers";
import { MaterialQuestions } from "./MaterialQuestions";

export function OpenChoicesSheet({ visible, open, ch, dsNow, matNow, onPick, onClose }: { visible: boolean; open: OpenChoices; ch: Choices; dsNow: { shape: string; dsStyle?: string }; matNow: { run: string; ds: string }; onPick: (a: MaterialAnswers) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [a, setA] = useState<MaterialAnswers>(NO_ANSWERS);
  useEffect(() => { if (visible) setA(NO_ANSWERS); }, [visible]);
  const form = useRequiredForm();
  const asked = onlyColoured(open, a, matNow);
  const save = () => { if (anyAnswer(a)) onPick(a); };
  return (
    <Sheet
      title={t("mod.gutters.open.sheetTitle")}
      visible={visible}
      height="large"
      onClose={onClose}
      dirty={anyAnswer(a)}
      onSave={save}
      footer={<View testID="open-save"><Button label={t("mod.gutters.open.save")} size="bar" full disabled={!anyAnswer(a)} onPress={save} /></View>}
    >
      <AttrBody inSheet>
        <View testID="open-sheet" style={{ gap: space[4] }}>
          <T v="caption" tone="mut">{t("mod.gutters.open.sheetHint")}</T>
          <MaterialQuestions later={false} asked={asked} a={a} onAnswer={setA} ch={ch} dsNow={dsNow} form={form} />
        </View>
      </AttrBody>
    </Sheet>
  );
}
