/**
 * «Новый чертёж» (#4153, founder 10.12: «когда я рисую чертеж, он должен у меня спрашивать сразу… какого вида будет у меня gutters и
 * какого вида у меня будет downspout»; design- and crm-review 11.12): one sheet, two groups — Gutter (profile, size, colour) and
 * Downspout (kind, size, colour) — the fields of the «Для новых» windows (`brief`: nothing under «Ещё»). The fields come filled by the
 * company's settings, so one «Начать» starts as usual; the answers are this drawing's «для новых» (the same store, `toolDefaults`).
 * ✕, the swipe, Esc and Android «Назад» close it with what is in the fields; with an edit the sheet asks first (DS Б1).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { dsFor, hasAny, newDirty, patchDs, patchRun, resetKind, runFor, type NewDefaults } from "../canvas/toolDefaults";
import type { Choices } from "../settings";
import { AttrBody, DsAttrsView, RunAttrsView } from "./AttrPanel";

export function NewDrawingAsk({ visible, draft, was, ch, story, onDraft, onStart, onClose }: {
  visible: boolean;
  /** the answers so far */
  draft: NewDefaults;
  /** the drawing's «для новых» when the sheet opened: an edit is a difference from it */
  was: NewDefaults;
  ch: Choices;
  story: number;
  onDraft: (nd: NewDefaults) => void;
  /** «Начать» (and «Сохранить» of the question about an edit): the answers are kept */
  onStart: () => void;
  /** closed with nothing to keep (or «Не сохранять») */
  onClose: () => void;
}) {
  const { t } = useI18n();
  const run = runFor(ch, story, draft);
  return (
    <Sheet
      title={t("mod.gutters.draw.ask.title")}
      visible={visible}
      height="large"
      onClose={onClose}
      dirty={newDirty(draft, was)}
      onSave={onStart}
      footer={<View testID="draw-ask-start"><Button label={t("mod.gutters.draw.ask.start")} size="bar" full onPress={onStart} /></View>}
    >
      <AttrBody inSheet>
        <View testID="draw-ask" style={{ gap: space[4] }}>
          <T v="caption" tone="mut">{t("mod.gutters.draw.ask.hint")}</T>
          <View testID="draw-ask-run" style={{ gap: space[3] }}>
            <T v="heading" w="semibold">{t("mod.gutters.draw.ask.run")}</T>
            <RunAttrsView forNew brief run={{ id: "ask-run", a: [0, 0], b: [0, 0], attrs: run }} onAttrs={(p) => onDraft(patchRun(ch, draft, p))} onLength={() => {}} ch={ch} />
          </View>
          <View testID="draw-ask-ds" style={{ gap: space[3] }}>
            <T v="heading" w="semibold">{t("mod.gutters.draw.ask.ds")}</T>
            <DsAttrsView forNew brief ds={{ ...dsFor(ch, draft), id: "ask-ds", runId: "", atIn: 0 }} onAttrs={(p) => onDraft(patchDs(ch, draft, p))} ch={ch} run={run} />
          </View>
          {hasAny(draft) ? (
            <View testID="draw-ask-reset" style={{ alignItems: "flex-start" }}>
              <Button label={t("mod.gutters.draw.newDefaults.reset")} icon="undo" variant="secondary" size="sm" onPress={() => onDraft(resetKind(resetKind(draft, "run"), "ds"))} />
            </View>
          ) : null}
        </View>
      </AttrBody>
    </Sheet>
  );
}
