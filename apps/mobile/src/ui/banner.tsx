import { useNestedRadius } from "./nestedRadius";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import {
  component,
  layout,
  radius,
  size,
  space,
  statusIcon,
} from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { Button, IconButton } from "./controls";
import { FactLine } from "./factLine";
import { Menu } from "./overlays";
import { Icon, Press, T, type IconKey } from "./primitives";
import {
  bannerLayout,
  closable,
  sayChangeBy,
  spoken,
  titleChanged,
  titleGrows,
  type BannerSlot,
  type BannerTone,
} from "./bannerRules";

/**
 * A screen's state (DS Б9, §15.3; #957, #1426): «Модуль не подключён — только просмотр», «Нет в прайсе: 24». Not the result
 * of an action (that is a toast) and not a chip on every card: one state — one banner, under the header, over the content.
 * The tone's icon + the words (rule 2), a title, an optional hint, at most one action (secondary); «✕» only on `info`.
 * `compact` (#4028): one line 44 — the icon, the title cut with «…», the words at the right; the hint is said, not shown.
 * `dismiss` (#4028): a warn put away by a decision («Так задумано») that the caller remembers on the object — not a «✕».
 * The order of urgency across banners (Н-62) is not here yet: a screen shows the one it needs.
 */
/** `icon` — its mark in the compact banner's «⋯» on the phone (each item its own, rule 32); the decision has «check» by default */
type Act = { label: string; onPress: () => void; icon?: IconKey };
type BannerBase = {
  title: string;
  hint?: string;
  /** the one thing to do about it */
  action?: Act;
  /** one line 44 (§15.3): over a canvas or a busy screen, where the full two-line banner is too big */
  compact?: boolean;
  /** #5358 (§15.3а): the app's row above everything — edge to edge, one line 44: the title, the hint only where the whole of it fits
   *  beside, the action in the line, «✕» */
  strip?: boolean;
  /** #4403: with `compact` — the words go into «⋯» at every width and a press on the line is the action (as on the phone), so the
   *  title keeps the whole line: «Без себестоимости: 3» is never cut to «Без себесто…» by a button beside it (a column of 384 on 1280) */
  wordsInMenu?: boolean;
  /** #5314: with `compact` — the title is short, so its one word («Выбрать») stands in the line on the phone too */
  wordBeside?: boolean;
  /** #4403: a quiet word at the compact line's end, before «›» («1 из 2» — which of the lines the press opens) */
  count?: string;
  /** #5146: the title in parts — «Нет цены: 1», «Нет себестоимости: 3»: where they do not fit in the line (375, a large text) the next
   *  one takes a line of its own, a count is never cut with «…» (`FactLine`); `title` is what is said */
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
        /** «Так задумано»: the caller remembers it on the object */ dismiss?: Act;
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
  strip = false,
  wordsInMenu = false,
  wordBeside = false,
  count,
  facts,
  dismiss,
  onClose,
  closeLabel,
  testID,
}: BannerProps) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const { device } = useDevice();
  const { t } = useI18n();
  // from 820 the action stands beside the words — but by the banner's own width, not the device's: in a narrow column (the right
  // column 360 on 1280, a card's side panel) it goes under the words as on the phone, the words keep the whole width (#4134,
  // design-review: «Без цены в / смете: 3», the hint in 7 lines beside the button)
  const [w, setW] = useState(0);
  const side = device !== "phone" && (w === 0 || w > layout.sidePanel);
  // the strip's line is as tall as its title: what does not fit beside it goes to a second line and is cut off
  const [lineH, setLineH] = useState<number>();
  const measure = (e: { nativeEvent: { layout: { width: number } } }) => setW(e.nativeEvent.layout.width);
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
  const place = bannerLayout({
    compact,
    side,
    action: !!action,
    dismiss: !!dismiss,
    wordsInMenu,
    wordBeside,
  });
  const acts: Record<BannerSlot, Act | undefined> = { action, dismiss };
  // the action — secondary (the one thing to do), the decision — a bare word, the quieter of the two (design review of #4028:
  // side by side they read as one weight); rule 3: 36 on the phone, 32 from 820 — inside the compact line 44 too
  const word = (k: BannerSlot) => {
    const a = acts[k]!;
    return (
      <View
        key={k}
        testID={testID ? `${testID}-${k}` : undefined}
        style={side || compact ? undefined : { alignSelf: "flex-start" }}
      >
        <Button
          label={a.label}
          variant={k === "action" ? "secondary" : "ghost"}
          size={side ? "sm" : "phone"}
          onPress={a.onPress}
        />
      </View>
    );
  };
  const words = place.inline.length ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {place.inline.map(word)}
    </View>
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
  const close = closable(tone, onClose) ? (
    <View
      testID={testID ? `${testID}-close` : undefined}
      style={side || compact ? { alignSelf: "center" } : undefined}
    >
      <IconButton
        icon="close"
        tone="plain"
        label={closeLabel ?? t("ui.banner.close")}
        onPress={onClose}
      />
    </View>
  ) : null;
  const box = {
    flexDirection: "row",
    alignItems: compact ? "center" : "flex-start",
    // (the facts need the room: «Нет цены: 1 · себестоимости: 2» is one line on 375 too)
    gap: facts ? space[2] : space[3],
    ...(compact
      ? {
          minHeight: size.hitMin,
          ...(facts ? { paddingVertical: space[1] } : null),
          paddingLeft: space[3],
          paddingRight: space[1],
        }
      : { padding: space[3] }),
    borderRadius: nestInner,
    borderWidth: component.hairline,
    borderColor: c.status[tone].fill,
    backgroundColor: c.surf,
  } as const;
  const inside = (
    <>
      <View testID={testID ? `${testID}-icon` : undefined}>
        <Icon
          name={statusIcon[tone]}
          s={facts ? size.iconSm : size.iconMd}
          color={c.status[tone].text}
        />
      </View>
      {/* from 820 the compact line's words stand right after the title, not across the column (design review of #4028); with no words
          in the line (`wordsInMenu`, #4403) the title takes the line and «⋯» stands at its right end at every width, as on the phone */}
      <View
        style={
          !titleGrows({ compact, side, inline: place.inline.length })
            ? { flexShrink: 1, gap: space[1] }
            : { flex: 1, gap: space[1] }
        }
      >
        {unseen(toneWord)}
        {facts ? (
          <FactLine facts={facts} said={title} v="body" w="semibold" />
        ) : (
          <T v="body" w="semibold" numberOfLines={compact ? 1 : undefined}>
            {title}
          </T>
        )}
        {hint && compact ? unseen(hint) : null}
        {hint && !compact ? (
          <T v="caption" tone="mut">
            {hint}
          </T>
        ) : null}
        {words && place.under ? (
          <View style={{ paddingTop: space[1] }}>{words}</View>
        ) : null}
      </View>
      {words && !place.under ? (
        <View style={{ alignSelf: "center" }}>{words}</View>
      ) : null}
      {count && compact ? (
        <View testID={testID ? `${testID}-count` : undefined} style={{ alignSelf: "center" }}>
          <T v="caption" tone="mut" tabular>
            {count}
          </T>
        </View>
      ) : null}
      {place.chevron ? (
        <View testID={testID ? `${testID}-chevron` : undefined} style={{ alignSelf: "center", paddingRight: space[2] }}>
          <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
        </View>
      ) : null}
      {place.menu.length ? (
        <BannerMore
          acts={place.menu.map((k) => ({ key: k, ...acts[k]! }))}
          testID={testID}
        />
      ) : null}
      {close}
    </>
  );
  if (strip)
    return (
      <View
        testID={testID}
        accessibilityRole="summary"
        accessibilityLiveRegion="polite"
        onLayout={measure}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space[2],
          minHeight: size.hitMin,
          paddingLeft: space[3],
          paddingRight: close ? space[1] : space[3],
          borderBottomWidth: component.hairline,
          borderColor: c.status[tone].fill,
          backgroundColor: c.surf,
        }}
      >
        <Icon name={statusIcon[tone]} s={size.iconSm} color={c.status[tone].text} />
        <View
          style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[2], overflow: "hidden", maxHeight: action ? lineH : undefined }}
        >
          {unseen(toneWord)}
          <View style={{ flexShrink: 1 }} onLayout={(e) => setLineH(e.nativeEvent.layout.height)}>
            <T v="body" w="semibold" numberOfLines={action ? 2 : undefined}>
              {title}
            </T>
          </View>
          {hint ? (
            <T v="caption" tone="mut">
              {hint}
            </T>
          ) : null}
        </View>
        {action ? (
          <View testID={testID ? `${testID}-action` : undefined}>
            <Button label={action.label} variant="secondary" size="sm" onPress={action.onPress} />
          </View>
        ) : null}
        {close}
      </View>
    );
  // the phone's compact line: the title keeps the line, a press on it is the action (as an iOS banner), «⋯» holds every word
  if (place.rowAction && action)
    return (
      <Press
        testID={testID}
        onPress={action.onPress}
        accessibilityRole="button"
        accessibilityLabel={spoken(toneWord, title)}
        accessibilityHint={action.label}
        accessibilityLiveRegion="polite"
        onLayout={measure}
        style={box}
      >
        {inside}
      </Press>
    );
  return (
    <View
      testID={testID}
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      onLayout={measure}
      style={box}
    >
      {inside}
    </View>
  );
}

/** «⋯» of a compact banner on the phone: the decision that does not fit next to the action (§15.3) */
function BannerMore({
  acts,
  testID,
}: {
  acts: (Act & { key: BannerSlot })[];
  testID?: string;
}) {
  const { t } = useI18n();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  return (
    <View
      ref={ref}
      collapsable={false}
      testID={testID ? `${testID}-more` : undefined}
      style={{ alignSelf: "center" }}
    >
      <IconButton
        icon="more"
        tone="plain"
        label={t("ui.banner.more")}
        onPress={() =>
          ref.current?.measureInWindow(
            (x: number, y: number, w: number, h: number) =>
              setAt({ x, y, w, h }),
          )
        }
      />
      <Menu
        visible={!!at}
        anchor={at}
        items={acts.map((a) => ({
          key: a.key,
          label: a.label,
          icon:
            a.icon ?? (a.key === "dismiss" ? ("check" as const) : undefined),
          testID: testID ? `${testID}-${a.key}` : undefined,
        }))}
        onSelect={(k) => acts.find((a) => a.key === k)?.onPress()}
        onClose={() => setAt(null)}
      />
    </View>
  );
}
