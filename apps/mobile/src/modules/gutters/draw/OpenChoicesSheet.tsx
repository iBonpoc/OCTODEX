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
import { anyOpen, dsOpen, pricedOpen, runOpen } from "../canvas/undecided";
import type { Drawing } from "../geometry";
import type { Choices } from "../settings";
import { AttrBody } from "./AttrPanel";
import { anyAnswer, askedNow, missing, NO_ANSWERS, type MaterialAnswers } from "./materialAnswers";
import { MaterialQuestions } from "./MaterialQuestions";

export function OpenChoicesSheet({ visible, drawing, ch, onPick, onClose }: { visible: boolean; drawing: Drawing; ch: Choices; /** false — the answers choose nothing yet: the window stays and says what is missing */ onPick: (a: MaterialAnswers) => boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [a, setA] = useState<MaterialAnswers>(NO_ANSWERS);
  const form = useRequiredForm();
  useEffect(() => { if (visible) { setA(NO_ANSWERS); form.clearAll(); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  // always on, as «Начать»: with nothing answered it shows what to choose (DS §11 п.3); one answer is enough — the rest stays for later
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const asked = askedNow(drawing, a, ch);
  const run = drawing.runs.find((r) => runOpen(r.attrs).length) ?? drawing.runs[0];
  const ds = drawing.downspouts.find((x) => !x.chain && dsOpen(x).length) ?? drawing.downspouts[0];
  const save = () => {
    if (anyAnswer(a) && onPick(a)) return;
    // red — only what stands in the way: «Как у gutter» waits for the gutter's colour; nothing answered — what the price waits for (the
    // colour alone when nothing else is open)
    const priced = pricedOpen(asked);
    const need = anyAnswer(a) ? ["run.color"] : missing(a, anyOpen(priced) ? priced : asked);
    form.submit(need.map((id) => ({ id, text: t(anyAnswer(a) ? "mod.gutters.open.runColor" : "mod.gutters.open.pick") })), () => undefined, (id) => setJump((x) => ({ id, n: (x?.n ?? 0) + 1 })));
  };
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
          <MaterialQuestions later={false} asked={asked} a={a} onAnswer={(x) => { form.clearAll(); setA(x); }} ch={ch} runNow={run?.attrs} dsNow={ds ?? ch.ds} form={form} jump={jump} />
        </View>
      </AttrBody>
    </Sheet>
  );
}
