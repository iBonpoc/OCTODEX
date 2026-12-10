/**
 * «Проверка чертежа» (docs/specs/79-gutters-drawing-checks.md §5.2–5.3, #3449; the look — «Дизайн-система» №4, 02.12.2026).
 * The hints of the drawing as rows (`GroupRow`, the `warn` icon, the finding in 1–2 lines, «где» under it, no «›» — a row is an
 * action): a press closes the sheet and the canvas picks the place. «Так задумано» — on a phone a swipe left (and the same on a long press);
 * on the web and on 820 / 1280, where there is no swipe, the DS's fallback — `ListRow` with `Button` secondary sm on the right
 * (design review 79-2 №1: an action said and not reachable is no action);
 * the hint goes to the folded group «Отмечено так задуманным · N» at the bottom, from where it comes back the same way.
 * Never blocking: nothing here stops the estimate.
 * #3459 PR2b (spec 79 §5.4, design-reviewer 10.12 — variant A2): lines of the estimate with no price are an item of their own group
 * «Цены» above «Чертёж» — no «Так задумано» (a price is no hint to keep), a press opens the module's prices. Only for those who change
 * prices (`canvasNoPrice`).
 */
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { Collapsible } from "@/ui/collapsible";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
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

export function ChecksSheet({ visible, hints, kept, noPrice = 0, drawing, fmt, onClose, onGo, onKeep, onBack, onPrices }: {
  visible: boolean;
  /** lines of the estimate with no price (0 — no group «Цены») */
  noPrice?: number;
  /** the price item pressed: the module's prices */
  onPrices?: () => void;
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
            // #4028, #4149: «Нет downspo…» was cut beside the button on 390 — two lines were not enough either («…воде некуд…»): the
            // finding wraps whole, as many lines as it needs (e2e 3449 checks it is never cut)
            lines={0}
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
        {/* the price item looks as the hints next to it on this view (a GroupRow on a phone, the warn ListRow in a Card on the web and
            820 / 1280), with no «Так задумано»; one group head for both (DS §12.12 «Заголовок блока») */}
        {noPrice > 0 ? (
          <>
            <GroupHead title={t(k("prices"))} />
            <View testID="draw-check-prices">
              {swipe ? (
                <ListGroup>
                  <GroupRow testID="draw-check-price" lead={{ icon: "warn" }} title={t("mod.gutters.view.noPriceTitle", { n: noPrice })} wrap chevron subtitle={t(k("priceHint"))} onPress={onPrices} />
                </ListGroup>
              ) : (
                <Card>
                  <View testID="draw-check-price">
                    <ListRow left={<Icon name="warn" s={sizes.iconMd} color={c.status.warn.text} />} title={t("mod.gutters.view.noPriceTitle", { n: noPrice })} subtitle={t(k("priceHint"))} lines={0} onPress={onPrices} />
                  </View>
                </Card>
              )}
            </View>
            <GroupHead title={t(k("drawing"))} />
          </>
        ) : null}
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
