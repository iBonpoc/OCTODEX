/**
 * «Новый чертёж» (#4153, founder 10.12: «когда я рисую чертеж, он должен у меня спрашивать сразу… какого вида будет у меня gutters и
 * какого вида у меня будет downspout»; design- and crm-review 11.12): one sheet, two groups — Gutter (profile, size, colour) and
 * Downspout (kind, size, colour) — the fields of the «Для новых» windows (`brief`: nothing under «Ещё»). The fields come filled by the
 * company's settings, so one «Начать» starts as usual; the answers are this drawing's «для новых» (the same store, `toolDefaults`).
 * ✕, the swipe, Esc and Android «Назад» close it with what is in the fields; with an edit the sheet asks first (DS Б1).
 * #4402 (founder 14.12): the first question is «Какой размер, дюймов?» — 4–8″, NO answer picked; «Начать» waits for it and the sheet may
 * be left without it (✕ / «Назад»: the drawing is not made, #4402 crm-review); the answer is the size of this drawing's new gutters.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { SelectField } from "@/ui/selectField";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { dsFor, hasAny, newDirty, patchDs, patchRun, resetKind, runFor, type NewDefaults } from "../canvas/toolDefaults";
import type { Choices } from "../settings";
import { dsOnGutter, SIZES_BY_PROFILE } from "../canvas/attrs";
import { AttrBody, DsAttrsView, RunAttrsView } from "./AttrPanel";
import { askSizes, keptAnswer } from "./newAsk";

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
  /** closed with nothing to keep (or «Не сохранять»); `answered` — the size was answered (#4402: not — the drawing is left, nothing is made) */
  onClose: (answered: boolean) => void;
}) {
  const { t } = useI18n();
  const run = runFor(ch, story, draft);
  // #4402: the answer is the sheet's own (null — not asked yet): asked afresh each time the sheet opens, and again when another profile
  // leaves the answer out of what the company installs
  const [size, setSize] = useState<string | null>(null);
  useEffect(() => { if (visible) setSize(null); }, [visible]);
  const asked = keptAnswer(size, run.size);
  const start = () => { if (asked !== null) onStart(); };
  return (
    <Sheet
      title={t("mod.gutters.draw.ask.title")}
      visible={visible}
      height="large"
      onClose={() => onClose(asked !== null)}
      dirty={asked !== null && newDirty(draft, was)}
      onSave={start}
      footer={<View testID="draw-ask-start"><Button label={t("mod.gutters.draw.ask.start")} size="bar" full disabled={asked === null} onPress={start} /></View>}
    >
      <AttrBody inSheet>
        <View testID="draw-ask" style={{ gap: space[4] }}>
          <T v="caption" tone="mut">{t("mod.gutters.draw.ask.hint")}</T>
          <View testID="draw-ask-size" style={{ gap: space[2] }}>
            <SelectField
              labelAbove
              required
              label={t("mod.gutters.draw.ask.size")}
              testID="draw-ask-size-pick"
              placeholder={t("mod.gutters.draw.ask.sizePick")}
              items={askSizes(ch.offer.sizes[run.profile], SIZES_BY_PROFILE[run.profile]).map((x) => ({ key: x, label: `${x}″` }))}
              value={asked}
              onChange={(x) => { setSize(x); onDraft(patchRun(ch, draft, { size: x })); }}
            />
            {asked === null ? <T v="caption" tone="mut">{t("mod.gutters.draw.ask.sizeNeed")}</T> : null}
          </View>
          <View testID="draw-ask-run" style={{ gap: space[3] }}>
            <T v="heading" w="semibold">{t("mod.gutters.draw.ask.run")}</T>
            <RunAttrsView forNew brief noSize run={{ id: "ask-run", a: [0, 0], b: [0, 0], attrs: run }} onAttrs={(p) => onDraft(patchRun(ch, draft, p))} onLength={() => {}} ch={ch} />
          </View>
          <View testID="draw-ask-ds" style={{ gap: space[3] }}>
            <T v="heading" w="semibold">{t("mod.gutters.draw.ask.ds")}</T>
            <DsAttrsView forNew brief ds={{ ...dsOnGutter(dsFor(ch, draft), run, ch), chosen: dsFor(ch, draft).chosen, id: "ask-ds", runId: "", atIn: 0 }} onAttrs={(p) => onDraft(patchDs(ch, draft, p))} ch={ch} run={run} />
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
