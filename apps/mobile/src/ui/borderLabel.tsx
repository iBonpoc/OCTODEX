/**
 * The label on the frame's top line for a field that always shows something (DS §11 п.5): `SelectField labelOnBorder` — the same
 * look as a floating-label `TextField` with a value (#5481: «так должно быть везде»). Still, no animation: the label never rests
 * inside, the field always holds a word. Absolute children of the field's box, which draws no border of its own.
 */
import { useState } from "react";
import { Text, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Path as SvgPath } from "react-native-svg";
import { component, font, radius, space, z } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { framePath, notch } from "./floatLabelRule";
import { useFontScale } from "./fontScale";
import { RequiredMark } from "./requiredMark";

export function BorderLabel({ label, required, color, strokeWidth = component.hairline, scale, dim, testID }: { label: string; required?: boolean; /** the frame's colour */ color: string; strokeWidth?: number; /** the field's press scale and its off look: the frame and the label are the field's own */ scale: SharedValue<number>; dim?: boolean; testID?: string }) {
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const { c } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [labelW, setLabelW] = useState(0);
  const size = font.size.input * component.floatField.labelScale;
  const line = Math.round(size * font.lineHeight.body);
  // the system scales the text and its line by itself; where it stands counts with the scaled line
  const grown = Math.round(line * Math.max(1, useFontScale()));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: z.over }, dim ? { opacity: component.dimOpacity } : null, pressed]} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w > 0 ? (
        <Svg width={box.w} height={box.h} testID={testID ? `${testID}-frame` : undefined}>
          {/* `notch` counts from the unscaled width, as the floating field gives it */}
          <SvgPath d={framePath(box.w, box.h, radius.field, strokeWidth, labelW > 0 ? notch(space[3], labelW / component.floatField.labelScale) : undefined)} stroke={color} strokeWidth={strokeWidth} fill="none" />
        </Svg>
      ) : null}
      <Text
        testID={testID ? `${testID}-label` : undefined}
        aria-hidden
        numberOfLines={1}
        onLayout={(e: LayoutChangeEvent) => setLabelW(e.nativeEvent.layout.width)}
        style={{ position: "absolute", left: space[3], top: -grown / 2, maxWidth: box.w > 0 ? box.w - space[3] - component.floatField.notchPad : undefined, color: c.mut, fontFamily: font.families.regular, fontSize: size, lineHeight: line }}
      >
        {label}
        <RequiredMark on={required} />
      </Text>
    </Animated.View>
  );
}
