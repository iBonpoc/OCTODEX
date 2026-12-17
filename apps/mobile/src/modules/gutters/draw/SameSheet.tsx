/**
 * «Сделать одинаковыми» (#4508, founder 16.12): the kinds a mixed drawing has — the main one first — as rows of one list (`GroupRow`,
 * DS §5.5: a row is an action, no «›»); a press makes every gutter (downspout) of the drawing this kind and closes the sheet; the canvas
 * says «Сделано одинаковыми» with «Вернуть» for 5 s (rule 5). Only the app's own parts (rule 29): `Sheet`, `ListGroup`, `GroupRow`.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import type { DrawingHint } from "../canvas/checks";
import { fmtLen, type LenFormat } from "../canvas/format";
import { variantLabel } from "./hintText";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

export function SameSheet({ hint, fmt, onPick, onClose }: { hint: DrawingHint | null; fmt: LenFormat; onPick: (h: DrawingHint, key: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const code = hint?.code === "mixed_gutter" || hint?.code === "mixed_ds" ? hint.code : null;
  return (
    <Sheet visible={!!code} onClose={onClose} title={t(k("sameTitle"))}>
      {hint && code ? (
        <View style={{ gap: space[3] }} testID="draw-same-sheet">
          <T v="caption" tone="mut">{t(k("sameHint"))}</T>
          <ListGroup separate>
            {(hint.variants ?? []).map((v) => (
              <GroupRow
                key={v.key}
                testID={`draw-same-${v.key}`}
                title={t(k("mixedItem"), { what: variantLabel(t, code, v.key), n: v.count })}
                subtitle={code === "mixed_gutter" ? fmtLen(v.lengthIn, fmt) : undefined}
                onPress={() => onPick(hint, v.key)}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}
    </Sheet>
  );
}
