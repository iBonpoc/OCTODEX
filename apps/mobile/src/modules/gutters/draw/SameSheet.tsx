/**
 * «Сделать одинаковыми» (#4508, founder 16.12): the kinds a mixed drawing has — the main one first, «больше всего» — as one choice
 * (`OptionRows`, DS §9 А2а: one list, a tap chooses and the sheet closes); every gutter (downspout) of the drawing becomes the picked
 * kind and the canvas says «Сделано одинаковыми» with «Вернуть» for 5 s (rule 5). The second path (DS §13.2, design-review 17.12):
 * «Всё верно» — the kinds are meant so. Only the app's own parts (rule 29).
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { Button } from "@/ui/controls";
import { OptionRows } from "@/ui/optionRow";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import type { DrawingHint } from "../canvas/checks";
import { fmtLen, type LenFormat } from "../canvas/format";
import { variantLabel } from "./hintText";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

export function SameSheet({ hint, fmt, onPick, onKeep, onClose }: {
  hint: DrawingHint | null;
  fmt: LenFormat;
  onPick: (h: DrawingHint, key: string) => void;
  /** «Всё верно»: the kinds are meant so — kept as any hint */
  onKeep: (h: DrawingHint) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const code = hint?.code === "mixed_gutter" || hint?.code === "mixed_ds" ? hint.code : null;
  return (
    <Sheet visible={!!code} onClose={onClose} title={t(k("sameTitle"))}>
      {hint && code ? (
        <View style={{ gap: space[3] }} testID="draw-same-sheet">
          <T v="caption" tone="mut">{t(k("sameHint"))}</T>
          <OptionRows
              label={t(k("sameTitle"))}
              testID="draw-same"
              value={null}
              items={(hint.variants ?? []).map((v, i) => ({
                key: v.key,
                title: t(k("mixedItem"), { what: variantLabel(t, code, v.key), n: v.count }),
                subtitle: [i === 0 ? t(k("sameMain")) : "", code === "mixed_gutter" ? fmtLen(v.lengthIn, fmt) : ""].filter(Boolean).join(" · ") || undefined,
              }))}
              onChange={(key) => onPick(hint, key)}
            />
          <View testID="draw-same-ok">
            <Button label={t(k("ok"))} variant="secondary" full onPress={() => onKeep(hint)} />
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}
