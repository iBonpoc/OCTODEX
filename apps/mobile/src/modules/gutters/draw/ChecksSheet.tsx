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
import { T } from "@/ui/primitives";
import { useDevice } from "@/theme/ThemeProvider";
import { fmtLen, type LenFormat } from "../canvas/format";
import { ESTIMATE_CODES, type DrawingHint } from "../canvas/checks";
import { partNos } from "../canvas/partNo";
import { runLengthIn, type Drawing } from "../geometry";
import { runKindText, unbroken } from "./kindText";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

/** what a hint says, in the app's language: the finding and where it is («Gutter 3 · 12′»); `est` — one more quiet line: what the estimate
 *  counts there (#4177: a corner of two kinds — «В смете — угол K‑Style 5″», or «Всё верно» reads as «counted right», crm and design review) */
export function hintText(t: (key: DictKey, p?: Record<string, string | number>) => string, h: DrawingHint, d: Pick<Drawing, "runs" | "downspouts">, fmt: LenFormat): { title: string; where: string; est?: string } {
  const len = (inches: number) => fmtLen(inches, fmt);
  // a drop and a gap are small: inches for feet-and-inches, the company's own metric unit otherwise
  const small = (inches: number) => fmtLen(inches, fmt === "ftin" ? "in" : fmt);
  const no = (id: string | undefined) => (id ? d.runs.findIndex((r) => r.id === id) : -1);
  const i = h.runIds.length ? no(h.runIds[0]) : -1;
  const whereOne = i >= 0 ? t(k("where"), { n: i + 1, len: len(runLengthIn(d.runs[i]!)) }) : t(k("whereDs"));
  // code review #4177: every code says its own words — a new one never falls into another's («Downspout не стоит на gutter»)
  switch (h.code) {
    case "no_ds": return { title: t(k("no_ds")), where: whereOne };
    case "far_ds": return { title: t(k("far_ds"), { len: len(h.lengthIn ?? 0), drop: small(h.dropIn ?? 0) }), where: whereOne };
    case "near_corner": return { title: t(k("near_corner"), { gap: small(h.gapIn ?? 0) }), where: whereOne };
    case "ds_off_run": return { title: t(k("ds_off_run")), where: whereOne };
    case "corner_mixed": {
      // the corner's first gutter is the one the estimate takes its kind from (`toMeasurement`: the corner of `findCorners`' first run)
      const [a, b] = h.runIds.map((id) => d.runs.find((r) => r.id === id));
      const kind = (r: typeof a) => (r ? unbroken(runKindText(t, r.attrs)) : "");
      const j = no(h.runIds[1]);
      return {
        title: t(k("corner_mixed"), { a: kind(a), b: kind(b) }),
        where: i >= 0 && j >= 0 ? t(k("corner_mixedWhere"), { n: i + 1, m: j + 1 }) : whereOne,
        est: t(k("corner_mixedEst"), { a: kind(a) }),
      };
    }
    case "ds_bottom_no_len": {
      // #4189: the bottom's own name (English, rule 7) and the downspout's number as on the canvas and its window («Downspout № 2», as the window's head)
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const n = h.downspoutId ? partNos(d).ds.get(h.downspoutId) : undefined;
      return {
        title: t(k("ds_bottom_no_len"), { b: x ? t(`mod.gutters.attr.b.${x.bottom.kind}` as DictKey) : "" }),
        where: n !== undefined && i >= 0 ? t(k("ds_bottom_no_lenWhere"), { n, m: i + 1 }) : whereOne,
        est: t(k("ds_bottom_no_lenEst")),
      };
    }
    case "outlet_nowhere": {
      // #4197: the outlet by its own number, as on the canvas and its window («O1», «Outlet № 1»), and its gutter
      const n = h.downspoutId ? partNos(d).outlet.get(h.downspoutId) : undefined;
      return { title: t(k("outlet_nowhere")), where: n !== undefined && i >= 0 ? t(k("outlet_nowhereWhere"), { n, m: i + 1 }) : whereOne };
    }
    default: {
      const never: never = h.code;
      return never;
    }
  }
}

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
          lead={{ icon: "warn" }}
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
        lead={{ icon: "warn" }}
        title={x.title}
        wrap
        subtitle={x.where}
        lines={x.est ? [{ text: x.est, testID: `draw-check-est-${h.key}` }] : undefined}
        onPress={() => onGo(h)}
        verb={{ label: act.label, onPress: act.onPress, testID: act.testID, a11y: `${act.label}: ${x.title}` }}
        swipe={swipe ? { right: [act] } : undefined}
      />
    );
  };
  const list = (hs: DrawingHint[], isKept: boolean) => <ListGroup>{hs.map((h) => row(h, isKept))}</ListGroup>;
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
              <ListGroup>
                {noPrice > 0 ? <GroupRow testID="draw-check-price" lead={{ icon: "warn" }} title={t("mod.gutters.view.noPriceTitle", { n: noPrice })} subtitleLines={2} chevron subtitle={t(k("priceHint"))} onPress={onPrices} /> : null}
                {est.map((h) => row(h, false))}
              </ListGroup>
            </View>
            <GroupHead title={t(k("drawing"))} />
          </>
        ) : null}
        <T v="caption" tone="mut">{t(k("hint"))}</T>
        {draw.length ? list(draw, false) : <T v="body" tone="mut">{t(k("none"))}</T>}
        {kept.length ? (
          <Collapsible title={t(k("kept"))} count={kept.length} testID="draw-checks-kept">
            {list(kept, true)}
          </Collapsible>
        ) : null}
      </View>
    </Sheet>
  );
}
