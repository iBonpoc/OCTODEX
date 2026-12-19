/**
 * «Проверка чертежа» (docs/specs/79-gutters-drawing-checks.md §5.2–5.3, #3449; the look — «Дизайн-система» №4, 02.12.2026).
 * The hints of the drawing as rows (`GroupRow`, the `warn` icon, the finding wrapping whole, «где» under it, no «›» — a row is an
 * action): a press closes the sheet and the canvas picks the place. «Всё верно» (#4163; was «Так задумано») — the row's word step
 * (`verb`, DS §5.5) on every view; the native phone also by a swipe left (and a long press);
 * the hint goes to the folded group «Отмечено верным · N» at the bottom, from where «Показать снова» brings it back the same way.
 * Never blocking: nothing here stops the estimate.
 * #3459 PR2b (spec 79 §5.4, design-reviewer 10.12 — variant A2): lines of the estimate with no price are an item of their own group
 * «Цены» above «Чертёж» — no «Всё верно» (a price is no hint to keep), a press opens the module's prices. Only for those who change
 * prices (`canvasNoPrice`).
 * #4189 (spec 79 §5.6, design-review 11.12): the group is «Смета» (was «Цены») — what leaves money out of the estimate: the price item and a
 * Flex extension / Drain with no length (`ESTIMATE_CODES`). Its rows have no «Всё верно» (an empty value is never right, DS §15.3) and a «›»:
 * a press opens the place to fill — the prices, the downspout's window.
 */
import { Platform, View } from "react-native";
import { space } from "@octo/design-tokens";
import { useI18n, type DictKey } from "@/i18n";
import { Collapsible } from "@/ui/collapsible";
import { GroupHead, GroupRow, ListGroup } from "@/ui/groupedList";
import { Sheet } from "@/ui/overlays";
import { StatusNote } from "@/ui/statusNote";
import { T } from "@/ui/primitives";
import { useDevice } from "@/theme/ThemeProvider";
import type { LenFormat } from "../canvas/format";
import { ESTIMATE_CODES, MIXED_CODES, NO_OK_CODES, type DrawingHint } from "../canvas/checks";
import type { Drawing } from "../geometry";
import { hintText } from "./hintText";

export { hintText };

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

export function ChecksSheet({ visible, hints, kept, noPrice = 0, drawing, fmt, onClose, onExited, onGo, onKeep, onBack, onPrices }: {
  visible: boolean;
  /** the sheet has gone (#4189: the downspout's window opens after it — never two windows at once, #743) */
  onExited?: () => void;
  /** lines of the estimate with no price (0 — no such item in the group «Смета») */
  noPrice?: number;
  /** the price item pressed: the module's prices */
  onPrices?: () => void;
  hints: DrawingHint[];
  kept: DrawingHint[];
  drawing: Pick<Drawing, "runs" | "downspouts">;
  fmt: LenFormat;
  onClose: () => void;
  /** the row pressed: the sheet closes, the canvas picks the place */
  onGo: (h: DrawingHint) => void;
  /** «Всё верно» */
  onKeep: (h: DrawingHint) => void;
  /** a kept one shown again */
  onBack: (h: DrawingHint) => void;
}) {
  const { t } = useI18n();
  const { device } = useDevice();
  // the swipe — a shortcut on a phone of its own (native); the word step is seen on every view (#4163)
  const swipe = Platform.OS !== "web" && device === "phone";
  const row = (h: DrawingHint, isKept: boolean) => {
    const x = hintText(t, h, drawing, fmt);
    // #4189: a hint of the estimate — no «Всё верно» and no swipe; «›»: the press opens the downspout's window (DS §5.5)
    if (ESTIMATE_CODES.has(h.code)) {
      return (
        <GroupRow
          key={h.key}
          testID={`draw-check-${h.key}`}
          lead={{ icon: "warn", tone: "warn" }}
          title={x.title}
          wrap
          subtitle={x.where}
          lines={x.est ? [{ text: x.est, testID: `draw-check-est-${h.key}` }] : undefined}
          chevron
          onPress={() => onGo(h)}
        />
      );
    }
    // #4508 (design-review 17.12, rule 33 / DS §13.2): kinds mixed — the row is the way to the fix («›»: it opens «Сделать одинаковыми»,
    // where «Всё верно» is the second path); kept, it gets «Показать снова» as any other
    // #1330: a gutter along another — never «Всё верно»; the row shows the place (the contractor deletes one or pulls its end out)
    if ((!isKept && MIXED_CODES.has(h.code)) || NO_OK_CODES.has(h.code)) {
      return (
        <GroupRow
          key={h.key}
          testID={`draw-check-${h.key}`}
          lead={{ icon: "warn", tone: "warn" }}
          title={x.title}
          wrap
          subtitle={x.where}
          lines={x.est ? [{ text: x.est, testID: `draw-check-est-${h.key}` }] : undefined}
          chevron
          onPress={() => onGo(h)}
        />
      );
    }
    const act = isKept
      ? { key: "back", label: t(k("back")), icon: "undo" as const, onPress: () => onBack(h), testID: `draw-check-back-${h.key}` }
      : { key: "ok", label: t(k("ok")), icon: "check" as const, onPress: () => onKeep(h), testID: `draw-check-ok-${h.key}` };
    // #4163 (founder 10.12: «есть кнопка „так задумано“, а есть стрелочка… что она делает?»): one look on every view — the row's press
    // shows the place (no «›»: a row with an action has none, DS §5.5), the ONE word step «Всё верно» / «Показать снова» is the row's
    // `verb` (on a phone under the words, from 820 at the right end) — seen everywhere, not only after a swipe; the native phone keeps
    // the swipe as a shortcut. The finding wraps whole (#4149)
    return (
      <GroupRow
        key={h.key}
        testID={`draw-check-${h.key}`}
        // #4253: the triangle in the warn tone (GroupRow lead tone, DS §8) — a finding to look at; one marked «Всё верно» stays neutral
        lead={isKept ? { icon: "warn" } : { icon: "warn", tone: "warn" }}
        title={x.title}
        wrap
        subtitle={x.where}
        lines={x.est ? [{ text: x.est, testID: `draw-check-est-${h.key}` }] : undefined}
        onPress={() => onGo(h)}
        // rule 33 (#4776): «Концы почти сходятся» says what to do and has the button: «Выбрать конец» picks the gutter whose end it is (its end
        // handles show, the place is brought into sight — the person pulls the end to the other); «Всё верно» goes to a quiet icon beside it
        verb={h.code === "near_corner" && !isKept
          ? { label: t(k("pickEnd")), onPress: () => onGo(h), testID: `draw-check-pick-${h.key}`, a11y: `${t(k("pickEnd"))}: ${x.title}` }
          : { label: act.label, onPress: act.onPress, testID: act.testID, a11y: `${act.label}: ${x.title}` }}
        actions={h.code === "near_corner" && !isKept ? [{ icon: "check", a11y: `${act.label}: ${x.title}`, onPress: act.onPress, testID: act.testID }] : undefined}
        swipe={swipe ? { right: [act] } : undefined}
      />
    );
  };
  // rule 12 (#4251): a hint is a record of its own — each in its own frame, one group head over them
  const list = (hs: DrawingHint[], isKept: boolean) => <ListGroup separate>{hs.map((h) => row(h, isKept))}</ListGroup>;
  // #4189: the estimate's hints go to «Смета» with the price item; the drawing's stay under «Чертёж»
  const est = hints.filter((h) => ESTIMATE_CODES.has(h.code));
  const draw = hints.filter((h) => !ESTIMATE_CODES.has(h.code));
  const estGroup = noPrice > 0 || est.length > 0;
  return (
    <Sheet visible={visible} onClose={onClose} onExited={onExited} title={t(k("title"))}>
      <View style={{ gap: space[3] }} testID="draw-checks-sheet">
        {/* the price item looks as the hints next to it (a GroupRow, #4163: on every view), with no «Всё верно» — it opens the prices («›»:
            the row only opens a screen, DS §5.5); one group head for both (DS §12.12 «Заголовок блока») */}
        {/* «Смета» (#4189, was «Цены»): the price item first, then a bottom with no length — the testID of the group is kept (e2e 3449) */}
        {estGroup ? (
          <>
            <GroupHead title={t(k("estimate"))} />
            <View testID="draw-check-prices">
              <ListGroup separate>
                {noPrice > 0 ? <GroupRow testID="draw-check-price" lead={{ icon: "warn", tone: "warn" }} title={t("mod.gutters.view.noPriceTitle", { n: noPrice })} subtitleLines={2} chevron subtitle={t(k("priceHint"))} onPress={onPrices} /> : null}
                {est.map((h) => row(h, false))}
              </ListGroup>
            </View>
            <GroupHead title={t(k("drawing"))} />
          </>
        ) : null}
        {/* #4251 (design-review): nothing to check — a fact, not a record: the ok sign and the word (rule 2), no frame to press; and no
            «Нажмите на подсказку…» over it, there is nothing to press */}
        {draw.length ? (
          <>
            <T v="caption" tone="mut">{t(k("hint"))}</T>
            {list(draw, false)}
          </>
        ) : (
          <StatusNote tone="ok" v="body" testID="draw-check-none">{t(k("none"))}</StatusNote>
        )}
        {kept.length ? (
          <Collapsible title={t(k("kept"))} count={kept.length} testID="draw-checks-kept">
            {list(kept, true)}
          </Collapsible>
        ) : null}
      </View>
    </Sheet>
  );
}
