/**
 * «Проверка чертежа» (docs/specs/79-gutters-drawing-checks.md §5.2–5.3, #3449; the look — «Дизайн-система» №4, 02.12.2026).
 * The hints of the drawing as rows (`GroupRow`, the `warn` icon, the finding in 1–2 lines, «где» under it, no «›» — a row is an
 * action): a press closes the sheet and the canvas picks the place. «Так задумано» — on a phone a swipe left (and the same on a long press);
 * on the web and on 820 / 1280, where there is no swipe, the DS's fallback — `ListRow` with `Button` secondary sm on the right
 * (design review 79-2 №1: an action said and not reachable is no action);
 * the hint goes to the folded group «Отмечено так задуманным · N» at the bottom, from where it comes back the same way.
 * Never blocking: nothing here stops the estimate.
 */
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { Collapsible } from "@/ui/collapsible";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { Icon, T } from "@/ui/primitives";
import { Button } from "@/ui/controls";
import { Card, ListRow } from "@/ui/surfaces";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { size as sizes } from "@octo/design-tokens";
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
    h.code === "no_ds" ? t(k("no_ds"))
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
  const { c } = useTheme();
  const { device } = useDevice();
  // a swipe only on a phone of its own (native); the web and the wide screens get a button (spec 79 §5.3 fallback)
  const swipe = Platform.OS !== "web" && device === "phone";
  const row = (h: DrawingHint, isKept: boolean) => {
    const x = hintText(t, h, drawing, fmt);
    const act = isKept
      ? { key: "back", label: t(k("back")), icon: "undo" as const, onPress: () => onBack(h), testID: `draw-check-back-${h.key}` }
      : { key: "ok", label: t(k("ok")), icon: "check" as const, onPress: () => onKeep(h), testID: `draw-check-ok-${h.key}` };
    if (!swipe) {
      return (
        <View key={h.key} testID={`draw-check-${h.key}`}>
          <ListRow
            left={<Icon name="warn" s={sizes.iconMd} color={c.status.warn.text} />}
            title={x.title}
            subtitle={x.where}
            // #4028: «Нет downspo…» was cut beside the button on 390 — the finding takes two lines, never cut in the middle of a word
            lines={2}
            onPress={() => onGo(h)}
            right={<View testID={act.testID}><Button label={act.label} variant="secondary" size="sm" onPress={act.onPress} /></View>}
          />
        </View>
      );
    }
    return (
      <GroupRow
        key={h.key}
        testID={`draw-check-${h.key}`}
        lead={{ icon: "warn" }}
        title={x.title}
        wrap
        subtitle={x.where}
        onPress={() => onGo(h)}
        swipe={{ right: [act] }}
      />
    );
  };
  const list = (hs: DrawingHint[], isKept: boolean) => (swipe ? <ListGroup>{hs.map((h) => row(h, isKept))}</ListGroup> : <Card>{hs.map((h) => row(h, isKept))}</Card>);
  return (
    <Sheet visible={visible} onClose={onClose} title={t(k("title"))}>
      <View style={{ gap: space[3] }} testID="draw-checks-sheet">
        <T v="caption" tone="mut">{t(k(swipe ? "hint" : "hintWeb"))}</T>
        {hints.length ? list(hints, false) : <T v="body" tone="mut">{t(k("none"))}</T>}
        {kept.length ? (
          <Collapsible title={t(k("kept"))} count={kept.length} testID="draw-checks-kept">
            {list(kept, true)}
          </Collapsible>
        ) : null}
      </View>
    </Sheet>
  );
}
