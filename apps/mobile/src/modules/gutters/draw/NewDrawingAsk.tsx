/**
 * «Новый чертёж» (#4153, #4402; #5314 — the founder's newer words 24.12: «Все вопросы из этого меню должны быть обязательными к выбору и не
 * должно быть предварительно заполнено ничего. Но… можно не выбирать сразу»): every question is asked with nothing filled in and has «Решим
 * позже» among its answers; one switch on top leaves for later all that is empty and folds the questions (off — the answers are back).
 * «Начать» is always on: with a question unanswered it leads to the first one and marks them all (DS §11 п.3). The answers are this drawing's «для
 * новых» (`toolDefaults`); what is left for later carries its mark (`canvas/undecided.ts`). ✕ / «Назад» without «Начать» leaves the drawing.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { useRequiredForm } from "@/ui/requiredForm";
import { ToggleRow } from "@/ui/toggleRow";
import type { NewDefaults } from "../canvas/toolDefaults";
import { materialText } from "../openText";
import type { Choices } from "../settings";
import { AttrBody } from "./AttrPanel";
import { anyAnswer, answersToDefaults, askedOf, LATER, laterRest, missing, NO_ANSWERS, type MaterialAnswers } from "./materialAnswers";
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
  const [a, setA] = useState<MaterialAnswers>(NO_ANSWERS);
  const [all, setAll] = useState(false);
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const asked = askedOf(ch);
  const form = useRequiredForm(["run.profile", "run.size", "run.color", "ds.kind", "ds.size", "ds.color"]);
  useEffect(() => { if (visible) { setA(NO_ANSWERS); setAll(false); } }, [visible]);
  const now = all ? laterRest(a, asked) : a;
  const start = () =>
    form.submit(missing(now, asked).map((id) => ({ id, text: t("mod.gutters.open.need") })), () => onStart(answersToDefaults(ch, now)), (id) => setJump((x) => ({ id, n: (x?.n ?? 0) + 1 })));
  // what was picked before the switch stays picked — said, not hidden under the fold
  const kept = [...asked.run.filter((k) => a.run[k] && a.run[k] !== LATER), ...asked.ds.filter((k) => a.ds[k] && a.ds[k] !== LATER)].length;
  return (
    <Sheet
      title={t("mod.gutters.draw.ask.title")}
      visible={visible}
      height="large"
      onClose={onClose}
      dirty={anyAnswer(a) || all}
      onSave={start}
      footer={<View testID="draw-ask-start"><Button label={t("mod.gutters.draw.ask.start")} size="bar" full onPress={start} /></View>}
    >
      <AttrBody inSheet>
        <View testID="draw-ask" style={{ gap: space[4] }}>
          <ToggleRow testID="draw-ask-later" label={t("mod.gutters.open.allLater")} caption={t("mod.gutters.open.allLaterHint")} value={all} onChange={(v) => { form.clearAll(); setAll(v); }} />
          {/* founder 24.12: the material is never asked — but said, so a copper job is not priced as the company's Aluminum unnoticed */}
          <View testID="draw-ask-material"><T v="body" tone="mut">{materialText(t, ch)}</T></View>
          {all ? (
            <View testID="draw-ask-folded">
              <T v="body" tone="mut">{t("mod.gutters.open.allLaterText")}{kept ? ` ${t("mod.gutters.open.kept", { n: kept })}` : ""}</T>
            </View>
          ) : (
            <MaterialQuestions later asked={asked} a={a} onAnswer={setA} ch={ch} dsNow={ch.ds} form={form} jump={jump} />
          )}
        </View>
      </AttrBody>
    </Sheet>
  );
}
