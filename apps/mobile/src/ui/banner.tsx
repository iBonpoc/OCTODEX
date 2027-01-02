import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import {
  component,
  space,
  statusIcon,
} from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Button, IconButton } from "./controls";
import { useFontScale } from "./fontScale";
import { ButtonPair } from "./pairs";
import { Icon, T } from "./primitives";
import {
  bannerLayout,
  closable,
  sayChangeBy,
  spoken,
  titleChanged,
  type BannerSlot,
  type BannerTone,
} from "./bannerRules";

/**
 * A screen's state (DS Б9, §15.3; #957, #1426): «Модуль не подключён — только просмотр», «Нет в прайсе: 24». Not the result
 * of an action (that is a toast) and not a chip on every card: one state — one banner, under the header, over the content.
 * The tone's icon + the words (rule 2), a title, an optional hint, at most one action; «✕» without a plate.
 * Two kinds (#5562, founder 31.12): the full one — the words under the text across the whole card, two are equal halves, the
 * decision left, both on a plate; the row ~56 (`compact`) — one button at the right 8 from the frame, a decision there is a «✕»
 * (its words are the «✕»'s name). A bigger text — the button goes under the words. No «⋯», no «›».
 * `dismiss` (#4028): a warn put away by a decision («Оставить так») that the caller remembers on the object.
 * The order of urgency across banners (Н-62) is not here yet: a screen shows the one it needs.
 */
type Act = { label: string; onPress: () => void };
type BannerBase = {
  title: string;
  hint?: string;
  /** the one thing to do about it */
  action?: Act;
  /** the row ~56 (§15.3): over a canvas or a busy screen; the hint is said, not shown */
  compact?: boolean;
  /** not read since #5562 (no «⋯», the word is always beside): the estimate editor still passes them */
  wordsInMenu?: boolean;
  wordBeside?: boolean;
  /** #5146: the title in parts — «Нет цены: 1», «Нет себестоимости: 3», each on a line of its own; `title` is what is said */
  facts?: string[];
  testID?: string;
};
/** only an info banner may be closed; only info and warn may be put away by a decision (§15.3): the type says it */
export type BannerProps = BannerBase &
  (
    | {
        tone: "info";
        onClose?: () => void;
        /** the «✕»'s name for the screen reader; «Скрыть» by default */ closeLabel?: string;
        dismiss?: Act;
      }
    | {
        tone: "warn";
        onClose?: never;
        closeLabel?: never;
        /** «Оставить так»: the caller remembers it on the object */ dismiss?: Act;
      }
    | {
        tone: Exclude<BannerTone, "info" | "warn">;
        onClose?: never;
        closeLabel?: never;
        dismiss?: never;
      }
  );

export function Banner({
  tone,
  title,
  hint,
  action,
  compact = false,
  facts,
  dismiss,
  onClose,
  closeLabel,
  testID,
}: BannerProps) {
  const { c } = useTheme();
  const { t } = useI18n();
  // the tone is said, not only drawn (rule 2 for the screen reader): «Предупреждение. Модуль не подключён…»
  const toneWord = t(`ui.banner.tone.${tone}`);
  // a change of the screen's state is said once (Б9): iOS by an announcement; Android and the web read the live region (bannerRules)
  const said = useRef(title);
  useEffect(() => {
    if (!titleChanged(said.current, title)) return;
    said.current = title;
    if (sayChangeBy(Platform.OS) === "announce")
      AccessibilityInfo.announceForAccessibility(spoken(toneWord, title));
  }, [title, toneWord]);
  const big = useFontScale() >= component.buttonRow.twoRowsFromScale;
  const place = bannerLayout({ compact, big, action: !!action, dismiss: !!dismiss });
  const acts: Record<BannerSlot, Act | undefined> = { action, dismiss };
  const slotId = (k: BannerSlot) => (testID ? `${testID}-${k}` : undefined);
  // under the words (#5562): both on a plate — the action with the accent's words, the decision with plain ones; the order in a
  // pair is `ButtonPair`'s (the main one right)
  const bottom = (k: BannerSlot) => ({
    label: acts[k]!.label,
    onPress: acts[k]!.onPress,
    ...(k === "action" ? { variant: "secondary" as const } : { variant: "ghost" as const, style: { backgroundColor: c.surf2 } }),
  });
  const [lead, other] = place.under;
  const under = lead ? (
    <ButtonPair
      fill={!other}
      halves
      main={bottom(lead)}
      second={other ? bottom(other) : null}
      ids={{ main: slotId(lead), second: other ? slotId(other) : undefined }}
    />
  ) : null;
  // a word kept in the layout but clipped to a hairline: what the screen reader says and the eye does not need
  const unseen = (s: string) => (
    <View
      style={{
        position: "absolute",
        width: component.hairline,
        height: component.hairline,
        overflow: "hidden",
      }}
    >
      <T v="caption">{s}</T>
    </View>
  );
  // the «✕»: the decision of a row, else an info banner's closing. No plate, a zone of 44; it takes no height of its own
  const cross = place.cross && dismiss
    ? { id: "dismiss", label: dismiss.label, onPress: dismiss.onPress }
    : closable(tone, onClose)
      ? { id: "close", label: closeLabel ?? t("ui.banner.close"), onPress: onClose }
      : null;
  const close = cross ? (
    <View
      testID={testID ? `${testID}-${cross.id}` : undefined}
      style={compact ? { marginVertical: -space[1], ...(under ? { marginRight: -space[2] } : null) } : { marginVertical: -space[3], marginRight: -space[2] }}
    >
      <IconButton icon="close" bare label={cross.label} onPress={cross.onPress} />
    </View>
  ) : null;
  // two troubles stand whole beside the button on 375 («Нет себестоимости: 2»): the row gives them its gaps and the button's sides
  const tight = !!facts && place.beside;
  // the title (and the hint) start at the top beside the mark; a lone line stands in the middle
  const align = !compact && hint ? ("flex-start" as const) : ("center" as const);
  const box = {
    flexDirection: "row",
    alignItems: align,
    gap: tight ? space[2] : space[3],
    ...(compact
      ? {
          paddingVertical: space[2],
          paddingLeft: space[3],
          // the button under the words has equal sides 12/12 (the «✕» keeps its 4 by its own margin)
          paddingRight: under ? space[3] : cross ? space[1] : space[2],
          // with a button the row is as high as it (8 from the frame)
          ...(place.beside ? null : { minHeight: component.banner.row }),
        }
      : { padding: space[3], minHeight: component.banner.row }),
    borderRadius: component.banner.radius,
    borderWidth: component.hairline,
    borderColor: c.status[tone].fill,
    backgroundColor: c.surf,
  } as const;
  const inside = (
    <>
      <View testID={testID ? `${testID}-icon` : undefined}>
        <Icon name={statusIcon[tone]} s={component.banner.icon} color={c.status[tone].text} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: facts ? 0 : space[1] }}>
        {unseen(toneWord)}
        {facts ? (
          <View accessible accessibilityLabel={title}>
            {facts.map((x) => (
              <T key={x} v="body" w="semibold">
                {x}
              </T>
            ))}
          </View>
        ) : (
          <T v="body" w="semibold">
            {title}
          </T>
        )}
        {hint && compact ? unseen(hint) : null}
        {hint && !compact ? (
          <T v="caption" tone="mut">
            {hint}
          </T>
        ) : null}
      </View>
      {place.beside || close ? (
        // the button and the «✕» stand together: the «✕»'s own room is the space between them
        <View style={{ flexDirection: "row", alignItems: "center", alignSelf: compact ? "center" : "flex-start", ...(tight ? { marginLeft: -space[1] } : null) }}>
          {place.beside && action ? (
            <View testID={slotId("action")}>
              <Button label={action.label} variant="secondary" onPress={action.onPress} style={tight ? { paddingHorizontal: space[2] } : undefined} />
            </View>
          ) : null}
          {close}
        </View>
      ) : null}
    </>
  );
  return (
    <View
      testID={testID}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      style={under ? { ...box, flexDirection: "column", alignItems: "stretch", justifyContent: "center", gap: space[3] } : box}
    >
      {under ? <View style={{ flexDirection: "row", alignItems: align, gap: space[3] }}>{inside}</View> : inside}
      {under}
    </View>
  );
}
