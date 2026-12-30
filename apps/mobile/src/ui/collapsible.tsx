import { useState, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { component, motion, radius, size, space, statusIcon } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, Press, T } from "./primitives";

/** the heading's words: «Готово · 2» (no count — the title alone) */
export const collapsibleTitle = (title: string, count?: number) => (count === undefined ? title : `${title} · ${count}`);

/** open when controlled (`open` given), else what the component keeps itself */
export const collapsibleOpen = (open: boolean | undefined, own: boolean) => open ?? own;

/**
 * A part that opens under its heading (BUILD-PLAN §1 поток Б): «Подробнее ˅», «Готово · 2 ˅», «Итого ˅». The heading is a row 44
 * high (`size.hitMin`): the title 13 semibold `mut`, the count after « · », the chevron; the part shows under it with a fade
 * (`durBase`; Reduce Motion — at once). Shut by default. Controlled with `open` + `onToggle`, else it keeps its own state.
 * VoiceOver: a button with `expanded`. testIDs: `<testID>` (the heading), `<testID>-body`.
 * `preview` (#4022): a picture at the heading's right — `component.collapsible.preview` (64 × 40), clipped to `radius.tip`; it is part of
 * the heading: a tap on it opens and shuts the part, it is not a button of its own (VoiceOver hears the heading once). testID `<testID>-preview`.
 * `value` (#5516): the sum of what is inside («Себестоимость ˅ … −$956.00») at the heading's right end, shut and open; read aloud with the words.
 * `tone="bad"` (#5146): the heading says a status («Убыток $200.00») — the tone's icon before the words, in its colour (rule 2).
 */
export function Collapsible({
  title,
  count,
  open,
  defaultOpen = false,
  onToggle,
  children,
  preview,
  value,
  tone,
  testID,
}: {
  title: string;
  count?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
  /** a picture at the heading's right (a page of a drawing): 64 × 40, the tap opens the part */
  preview?: ReactNode;
  /** the sum of the part, at the heading's right */
  value?: string;
  tone?: "bad";
  testID: string;
}) {
  const { c } = useTheme();
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = collapsibleOpen(open, own);
  const toggle = () => {
    const next = !isOpen;
    if (open === undefined) setOwn(next);
    onToggle?.(next);
  };
  const words = collapsibleTitle(title, count);
  return (
    <View>
      <Press
        testID={testID}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={value ? `${words}, ${value}` : words}
        accessibilityState={{ expanded: isOpen }}
        // the web reads `aria-expanded` only when it is set on the element (as SelectField does; found in review, #4022)
        {...({ "aria-expanded": isOpen } as object)}
        style={{ flexDirection: "row", alignItems: "center", gap: space[1], minHeight: size.hitMin }}
      >
        {tone ? <Icon name={statusIcon[tone]} s={size.iconSm} color={c.status[tone].text} /> : null}
        <T v="caption" w="semibold" tone={tone ?? "mut"} numberOfLines={1} style={{ flexShrink: 1 }}>
          {words}
        </T>
        <Icon name={isOpen ? "chevronUp" : "chevronDown"} s={size.iconSm} color={c.mut} />
        {value ? (
          <T v="body" tabular style={{ marginLeft: "auto" }}>
            {value}
          </T>
        ) : null}
        {preview ? (
          <View
            testID={`${testID}-preview`}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{ marginLeft: "auto", width: component.collapsible.preview.w, height: component.collapsible.preview.h, borderRadius: radius.tip, overflow: "hidden" }}
          >
            {preview}
          </View>
        ) : null}
      </Press>
      {isOpen ? (
        <Animated.View
          testID={`${testID}-body`}
          entering={FadeIn.duration(motion.durBase).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(motion.durFast).reduceMotion(ReduceMotion.System)}
        >
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}
