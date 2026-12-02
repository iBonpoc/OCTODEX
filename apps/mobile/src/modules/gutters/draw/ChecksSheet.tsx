/**
 * «Проверка чертежа» (docs/specs/79-gutters-drawing-checks.md §5.2–5.3, #3449; the look — «Дизайн-система» №4, 02.12.2026).
 * The hints of the drawing as rows (`GroupRow`, the `warn` icon, the finding in 1–2 lines, «где» under it, no «›» — a row is an
 * action): a press closes the sheet and the canvas picks the place. «Так задумано» — a swipe left (and the same on a long press);
 * the hint goes to the folded group «Отмечено так задуманным · N» at the bottom, from where it comes back the same way.
 * Never blocking: nothing here stops the estimate.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { Collapsible } from "@/ui/collapsible";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { T } from "@/ui/primitives";
import { fmtLen, type LenFormat } from "../canvas/format";
import type { DrawingHint } from "../canvas/checks";
import { runLengthIn, type Drawing } from "../geometry";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

/** what a hint says, in the app's language: the finding and where it is («Gutter 3 · 12′») */
export function hintText(t: (key: DictKey, p?: Record<string, string | number>) => string, h: DrawingHint, d: Pick<Drawing, "runs">, fmt: LenFormat): { title: string; where: string } {
  const len = (inches: number) => fmtLen(inches, fmt);
  // a drop and a gap are small: inches for feet-and-inches, the company's own metric unit otherwise
  const small = (inches: number) => fmtLen(inches, fmt === "ftin" ? "in" : fmt);
  const title =
    h.code === "no_ds" ? t(k("no_ds"), { len: len(h.lengthIn ?? 0) })
    : h.code === "far_ds" ? t(k("far_ds"), { len: len(h.lengthIn ?? 0), drop: small(h.dropIn ?? 0) })
    : h.code === "near_corner" ? t(k("near_corner"), { gap: small(h.gapIn ?? 0) })
    : t(k("ds_off_run"));
  const i = h.runIds.length ? d.runs.findIndex((r) => r.id === h.runIds[0]) : -1;
  const where = i >= 0 ? t(k("where"), { n: i + 1, len: len(runLengthIn(d.runs[i]!)) }) : t(k("whereDs"));
  return { title, where };
}

export function ChecksSheet({ visible, hints, kept, drawing, fmt, onClose, onGo, onKeep, onBack }: {
  visible: boolean;
  hints: DrawingHint[];
  kept: DrawingHint[];
  drawing: Pick<Drawing, "runs">;
  fmt: LenFormat;
  onClose: () => void;
  /** the row pressed: the sheet closes, the canvas picks the place */
  onGo: (h: DrawingHint) => void;
  /** «Так задумано» */
  onKeep: (h: DrawingHint) => void;
  /** a kept one shown again */
  onBack: (h: DrawingHint) => void;
}) {
  const { t } = useI18n();
  const row = (h: DrawingHint, isKept: boolean) => {
    const x = hintText(t, h, drawing, fmt);
    return (
      <GroupRow
        key={h.key}
        testID={`draw-check-${h.key}`}
        lead={{ icon: "warn" }}
        title={x.title}
        wrap
        subtitle={x.where}
        onPress={() => onGo(h)}
        swipe={{
          right: [
            isKept
              ? { key: "back", label: t(k("back")), icon: "undo", onPress: () => onBack(h), testID: `draw-check-back-${h.key}` }
              : { key: "ok", label: t(k("ok")), icon: "check", onPress: () => onKeep(h), testID: `draw-check-ok-${h.key}` },
          ],
        }}
      />
    );
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t(k("title"))}>
      <View style={{ gap: space[3] }} testID="draw-checks-sheet">
        <T v="caption" tone="mut">{t(k("hint"))}</T>
        {hints.length ? <ListGroup>{hints.map((h) => row(h, false))}</ListGroup> : <T v="body" tone="mut">{t(k("none"))}</T>}
        {kept.length ? (
          <Collapsible title={t(k("kept"))} count={kept.length} testID="draw-checks-kept">
            <ListGroup>{kept.map((h) => row(h, true))}</ListGroup>
          </Collapsible>
        ) : null}
      </View>
    </Sheet>
  );
}
