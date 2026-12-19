/**
 * #4750 (founder 19.12, DS §19а): the canvas toolbar — a floating plate of tool cells. `Toolbar` is the plate (`ov`, hairline `bd`,
 * radius `card`); `ToolButton` is a cell: the picture only (its word is read aloud, shown by `title` on the web and written over it on a
 * long press), visible `dockBtn` 40 in a zone of 44, a square of radius `iconButton` (one shape, #4694). The chosen tool is the ONE
 * inverted cell (`ink` fill, the icon in `bg`); the storey's `ring` is its colour on the edge, never «selected»; off — `dimOpacity`.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View, type ViewProps } from "react-native";
import { component, drawing, motion, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "@/ui/fill";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";

export function Toolbar({ children, row = true, held, style, ...rest }: ViewProps & { children: ReactNode; row?: boolean; /** the grip is held (the toolbar is being carried): the edge is `ink`, `drawing.ringW` thick */ held?: boolean }) {
  const { c } = useTheme();
  return (
    <View
      {...rest}
      style={[
        { flexDirection: row ? "row" : "column", alignItems: "center", padding: space[2], gap: space[1], borderRadius: radius.card, backgroundColor: c.ov, borderWidth: held ? drawing.ringW : component.hairline, borderColor: held ? c.ink : c.bd },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ToolButton({
  icon,
  body,
  label,
  a11y,
  selected,
  onPress,
  ring,
  grow,
  disabled,
  dim,
  below,
  testID,
}: {
  icon?: IconKey;
  /** words in place of the icon (the storey: «Эт N» in its colour) */
  body?: string;
  label: string;
  /** read aloud instead of `label` */
  a11y?: string;
  /** a tool that is on (inverted); `false` — a tool that is off (`mut`); none — an action (ink) */
  selected?: boolean;
  onPress: () => void;
  /** the storey's colour on the cell's edge */
  ring?: string;
  grow?: boolean;
  disabled?: boolean;
  dim?: boolean;
  /** the long-press tip under the cell instead of over it */
  below?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const s = component.dockBtn;
  const [tip, setTip] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const showTip = () => {
    setTip(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setTip(false), motion.longPressMs * 3);
  };
  return (
    <Press
      testID={testID}
      onPress={disabled ? () => {} : onPress}
      onLongPress={showTip}
      delayLongPress={motion.longPressMs}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      {...({ title: label, ...(selected !== undefined ? { "aria-pressed": !!selected } : {}) } as object)}
      visibleHeight={s}
      containerStyle={grow ? { flex: 1 } : undefined}
      style={{ alignItems: "center", minWidth: sizes.hitMin }}
    >
      <View
        style={[
          { minWidth: s, height: s, paddingHorizontal: body ? space[2] : 0, borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" },
          selected ? [fillStyle(c), { backgroundColor: c.ink }] : ring ? { borderWidth: drawing.ringW, borderColor: ring } : null,
          disabled ? { opacity: component.dimOpacity } : null,
        ]}
      >
        {body ? (
          <T v="caption" center w="semibold">{body}</T>
        ) : icon ? (
          <Icon name={icon} s={sizes.iconMd} color={selected ? c.bg : selected === false || dim ? c.mut : c.ink} />
        ) : null}
      </View>
      {tip ? (
        <View
          pointerEvents="none"
          style={{ position: "absolute", [below ? "top" : "bottom"]: s + space[1], alignSelf: "center", paddingVertical: space[1], paddingHorizontal: space[2], borderRadius: radius.tip, backgroundColor: c.ov, borderWidth: component.hairline, borderColor: c.bd }}
        >
          <T v="caption" w="semibold">{label}</T>
        </View>
      ) : null}
    </Press>
  );
}
