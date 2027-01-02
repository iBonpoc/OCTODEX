import { type ReactNode, useId } from "react";
import { boundSlop, type HitBoundSides } from "./hitBound";
import { Platform, Pressable, Text, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle, type Insets, type TextProps } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, G, Mask, Path } from "react-native-svg";
import { component, extraIcons, font, iconLayers, icons, iconMeta, motion, size, type IconLayers, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { spendRelease } from "./dragTouch";

/* ---------- Text ---------- */
export type TextVariant = Exclude<keyof typeof font.size, "input">;
type Weight = keyof typeof font.families;
type Tone = "ink" | "mut" | "ph" | "onAcc" | StatusName;

/** DS §12.12 (design/gorix-ds/GORIX-DS.md §12.12 «Шрифт»): the title 30/600, a figure 26 · 18/700, a card 17/700, text 15/500, the second
 *  line 13/500, a caption 12/600 */
const defaultWeight: Record<TextVariant, Weight> = {
  display: "semibold",
  title: "bold",
  heading: "bold",
  body: "medium",
  button: "bold",
  caption: "medium",
  micro: "semibold",
  figure: "bold",
  figureSm: "bold",
};
/** the letter spacing of a size (DS: the title −0.02 em, a figure −0.01 em) */
const trackingOf = (v: TextVariant, fs: number) =>
  v === "display" ? fs * font.tracking.display : v === "figure" || v === "figureSm" || v === "title" ? fs * font.tracking.figure : undefined;

export function T({
  v = "body",
  w,
  tone = "ink",
  style,
  children,
  numberOfLines,
  tabular,
  center,
  capped,
  fit,
  onTextLayout,
}: {
  v?: TextVariant;
  w?: Weight;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  tabular?: boolean;
  center?: boolean;
  /** a label in a fixed shape (StatusPill, QuickActions, a day pill, tab labels): Dynamic Type grows it at most `font.labelMaxScale` (BUILD-SPEC §0) */
  capped?: boolean;
  /** one line that shrinks to fit (down to `font.fitMinScale`) before it is cut: a screen's title (iOS / Android; the web cuts with «…») */
  fit?: boolean;
  /** the drawn lines (iOS / Android) — a header measures its widest one (#5280) */
  onTextLayout?: TextProps["onTextLayout"];
}) {
  const { c } = useTheme();
  const color =
    tone === "ink" ? c.ink : tone === "mut" ? c.mut : tone === "ph" ? c.ph : tone === "onAcc" ? c.onAcc : c.status[tone].text;
  const fs = font.size[v];
  const lh = v === "display" || v === "title" || v === "figure" || v === "figureSm" ? font.lineHeight.tight : font.lineHeight.body;
  return (
    <Text
      onTextLayout={onTextLayout}
      numberOfLines={fit ? 1 : numberOfLines}
      adjustsFontSizeToFit={fit || undefined}
      minimumFontScale={fit ? font.fitMinScale : undefined}
      maxFontSizeMultiplier={capped ? font.labelMaxScale : undefined}
      style={[
        {
          fontFamily: font.families[w ?? defaultWeight[v]],
          fontSize: fs,
          lineHeight: Math.round(fs * lh),
          color,
          // DS: figures are tabular everywhere (a column of sums, a timer lines up); `tabular={false}` keeps the proportional ones
          fontVariant: tabular === false ? undefined : ["tabular-nums"],
          letterSpacing: trackingOf(v, fs),
          textAlign: center ? "center" : undefined,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/* ---------- Icon ----------
 * The «Тонкие острые» set (founder 20.11.2026, #2350; DS §18.1): a thin line 1,3 at 20 pt that keeps its width on screen at any
 * size, butt ends and mitre corners, the drawing on `air` of the field. `active` — the selected state: the same icon filled
 * (its body in the colour, the details cut out of it), like Camera / Call in the founder's iOS sample. */
export type IconKey = keyof typeof icons | keyof typeof extraIcons;
/** the line width in the icon's own units: 1,3 at 20 pt, scaled so the line on screen is the same at 12…24, and undone for `air` */
export const iconStrokeFor = (s: number): number => +((iconMeta.stroke * 20) / s / iconMeta.air).toFixed(3);
export function Icon({ name, s = size.iconMd, color, active, crop, line: width }: {
  name: IconKey;
  s?: number;
  color?: string;
  active?: boolean;
  /** #5538: a large picture — only the middle `crop` units of the 24 field are shown, so the drawing fills the frame */
  crop?: number;
  /** #5538: the line's width on screen for a large picture; without it — the set's own thin line */
  line?: number;
}) {
  const { c } = useTheme();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const col = color ?? c.ink;
  if ((typeof window !== "undefined" ? window.localStorage?.getItem("ov") : null) && (name === "chevronRight" || name === "chevronDown" || name === "chevronUp")) return <View style={{ width: 0 }} />;
  const d = (icons as Record<string, string>)[name] ?? (extraIcons as Record<string, string>)[name];
  const L = (iconLayers as Record<string, IconLayers | undefined>)[name];
  const air = iconMeta.air;
  const sw = width ? +((width * (crop ?? 24)) / s / air).toFixed(3) : iconStrokeFor(s);
  const edge = crop ? (24 - crop) / 2 : 0;
  const line = { stroke: col, strokeWidth: sw, strokeLinecap: iconMeta.cap, strokeLinejoin: iconMeta.join, strokeMiterlimit: 2, fill: "none" } as const;
  const filled = !!(active && L?.fill);
  return (
    <Svg width={s} height={s} viewBox={crop ? `${edge} ${edge} ${crop} ${crop}` : iconMeta.viewBox} fill="none">
      <G transform={`translate(12 12) scale(${air}) translate(-12 -12)`}>
        {filled ? (
          <>
            <Defs>
              <Mask id={`m${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                <Path d={L!.fill!} fill={iconMeta.mask.show} />
                {L!.inner ? <Path d={L!.inner} stroke={iconMeta.mask.hide} strokeWidth={sw} strokeLinecap={iconMeta.cap} strokeLinejoin={iconMeta.join} fill="none" /> : null}
                {L!.innerDots ? <Path d={L!.innerDots} fill={iconMeta.mask.hide} /> : null}
                {L!.thin ? <Path d={L!.thin} stroke={iconMeta.mask.hide} strokeWidth={sw * iconMeta.thin} strokeLinecap={iconMeta.cap} fill="none" /> : null}
              </Mask>
            </Defs>
            <Path d={L!.fill!} fill={col} mask={`url(#m${id})`} />
            {L!.outer ? <Path d={L!.outer} {...line} /> : null}
            {L!.outerDots ? <Path d={L!.outerDots} fill={col} /> : null}
          </>
        ) : (
          <>
            <Path d={d} {...line} />
            {L?.thin ? <Path d={L.thin} {...line} strokeWidth={sw * iconMeta.thin} /> : null}
            {L?.dots ? <Path d={L.dots} fill={col} /> : null}
          </>
        )}
      </G>
    </Svg>
  );
}

/* ---------- Press: spring scale .95, hit area ≥ 44 ---------- */
export function hitSlopFor(visible: number): Insets {
  const pad = Math.max(0, (component.button.hit - visible) / 2);
  return { top: pad, bottom: pad, left: pad, right: pad };
}

/**
 * #3902 (rule 3): the web (react-native-web) ignores `hitSlop`, so a small control (the «?» 18, a chip 24) was pressable only by
 * its visible box. On the web `Press` draws the same slop as a transparent layer under its content, out by this many px on every
 * side — the zone is 44 like on the phone, the look does not change. Null — nothing to add (the control is already 44 or more).
 */
export function webHitPad(visibleHeight: number | undefined): number | null {
  if (!visibleHeight) return null;
  const pad = hitSlopFor(visibleHeight).top ?? 0;
  return pad > 0 ? pad : null;
}

export function Press({
  children,
  style,
  visibleHeight,
  disabled,
  containerStyle,
  undimmed,
  hitBound,
  scale,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  /** the press scale of the caller's own: a part drawn beside the button moves with it (`SelectField`'s frame, #5481) */
  scale?: SharedValue<number>;
  /** off without `dimOpacity`: the control draws its own off look (`Button idle`, #4120) */
  undimmed?: boolean;
  style?: StyleProp<ViewStyle>;
  /** layout style for the outer touch target (flex, alignSelf) */
  containerStyle?: StyleProp<ViewStyle>;
  /** visible height of the control; hit area is extended to 44 */
  visibleHeight?: number;
  /** the zone's limit towards a neighbour (`HitBound`) */
  hitBound?: HitBoundSides;
}) {
  const reduce = useReducedMotion();
  const own = useSharedValue(1);
  const s = scale ?? own;
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const webPad = Platform.OS === "web" ? webHitPad(visibleHeight) : null;
  const slop = visibleHeight ? boundSlop(hitSlopFor(visibleHeight), hitBound) : undefined;
  return (
    <Pressable
      {...rest}
      // #5381: a hold that acted takes the release too — else the browser taps whatever the hold has just put under the finger
      onLongPress={
        rest.onLongPress
          ? (e) => {
              spendRelease();
              rest.onLongPress?.(e);
            }
          : undefined
      }
      disabled={disabled}
      style={containerStyle}
      // no `visibleHeight` — the caller's own zone, if it has one (#5305: the sides of the card's bar)
      hitSlop={slop ?? rest.hitSlop}
      onPressIn={(e) => {
        if (!reduce) s.value = withTiming(motion.pressScale, { duration: motion.durPress });
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduce) s.value = withSpring(1, motion.spring);
        rest.onPressOut?.(e);
      }}
    >
      {webPad ? <View testID="press-hit-zone" style={{ position: "absolute", top: -webPad, bottom: -webPad, left: -(slop?.left ?? 0), right: -(slop?.right ?? 0) }} /> : null}
      <Animated.View style={[a, style, disabled && !undimmed ? { opacity: component.dimOpacity } : null]}>{children}</Animated.View>
    </Pressable>
  );
}
