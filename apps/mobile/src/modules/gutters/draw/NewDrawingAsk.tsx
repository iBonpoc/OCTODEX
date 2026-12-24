/**
 * «Новый чертёж» (#4153, #4402; #5314 — the founder's newer words 24.12: «Все вопросы из этого меню должны быть обязательными к выбору и не
 * должно быть предварительно заполнено ничего. Но… можно не выбирать сразу»): every question is asked with nothing filled in and has «Решим
 * позже» among its answers; one switch on top answers all of them so. «Начать» waits for every answer. The answers are this drawing's «для
 * новых» (`toolDefaults`); what is left for later carries its mark (`canvas/undecided.ts`). ✕ / «Назад» without «Начать» leaves the drawing.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { ToggleRow } from "@/ui/toggleRow";
import type { NewDefaults } from "../canvas/toolDefaults";
import type { Choices } from "../settings";
import { AttrBody } from "./AttrPanel";
import { ALL_LATER, allLater, answersToDefaults, askedOf, complete, NO_ANSWERS, type MaterialAnswers } from "./materialAnswers";
import { MaterialQuestions } from "./MaterialQuestions";

export function NewDrawingAsk({ visible, ch, onStart, onClose }: {
  visible: boolean;
  ch: Choices;
  /** «Начать»: this drawing's «для новых» */
  onStart: (nd: NewDefaults) => void;
  /** closed without «Начать»: the drawing is left, nothing is made (#4402) */
  onClose: () => void;
}) {
  const { t } = useI18n();
  const asked = askedOf(ch);
  const [a, setA] = useState<MaterialAnswers>(NO_ANSWERS);
  useEffect(() => { if (visible) setA(NO_ANSWERS); }, [visible]);
  const ready = complete(a, asked);
  const start = () => { if (ready) onStart(answersToDefaults(ch, a)); };
  return (
    <Sheet
      title={t("mod.gutters.draw.ask.title")}
      visible={visible}
      height="large"
      onClose={onClose}
      dirty={ready}
      onSave={start}
      footer={<View testID="draw-ask-start"><Button label={t("mod.gutters.draw.ask.start")} size="bar" full disabled={!ready} onPress={start} /></View>}
    >
      <AttrBody inSheet>
        <View testID="draw-ask" style={{ gap: space[4] }}>
          <ToggleRow testID="draw-ask-later" label={t("mod.gutters.open.allLater")} caption={t("mod.gutters.open.allLaterHint")} value={allLater(a, asked)} onChange={(v) => setA(v ? ALL_LATER : NO_ANSWERS)} />
          <T v="caption" tone="mut">{t("mod.gutters.open.need")}</T>
          <MaterialQuestions later asked={asked} a={a} onAnswer={setA} ch={ch} dsNow={ch.ds} />
        </View>
      </AttrBody>
    </Sheet>
  );
}
