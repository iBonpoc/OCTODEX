/**
 * #4750 (founder 19.12, DS §19а): the canvas toolbar — a floating plate of tool cells. `Toolbar` is the plate (`ov`, hairline `bd`,
 * radius `card`); `ToolButton` is a cell: the picture only (its word is read aloud, shown by `title` on the web and written over it on a
 * long press), visible `dockBtn` 40 in a zone of 44, a square of radius `iconButton` (one shape, #4694). The chosen tool is the ONE
 * cell with the frame «Выбранное» (`fillStyle`); the storey's `ring` is its colour on the edge, never «selected»; off — `dimOpacity`.
 * A mode is told in a word (#5521 review: an eye alone reads as «show / hide»): `say` — over the cell for a moment when the press turns it on; `word` —
 * beside the icon, where the plate has room.
 */
import { type ReactNode } from "react";
import { View, type ViewProps } from "react-native";
import { component, drawing, motion, radius, size as sizes, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "@/ui/fill";
import { Icon, Press, T, type IconKey } from "@/ui/primitives";
import { useTooltip } from "@/ui/tooltip";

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
  say,
  sayEnd,
  word,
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
  /** a mode: what the press that turns it on says over the cell */
  say?: string;
  /** … from the cell's right edge: the plate stands at the right side of the screen */
  sayEnd?: boolean;
  /** `label` beside the icon */
  word?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const s = component.dockBtn;
  // the one tip of the app (#4864): the mouse after `tipDelayMs`, the keyboard focus, the long press on a touch screen
  const tip = useTooltip(label, { below, size: s, align: sayEnd ? "end" : "start" });
  return (
    <Press
      testID={testID}
      onPress={disabled ? () => {} : () => { if (say && !selected) tip.say(say); onPress(); }}
      onLongPress={tip.longPress}
      delayLongPress={motion.longPressMs}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      {...({ ...tip.events, ...(selected !== undefined ? { "aria-pressed": !!selected } : {}) } as object)}
      visibleHeight={s}
      containerStyle={grow ? { flex: 1 } : undefined}
      style={{ alignItems: "center", minWidth: sizes.hitMin }}
    >
      <View
        style={[
          { minWidth: s, height: s, paddingHorizontal: body ? space[1] : word ? space[2] : 0, flexDirection: "row", gap: space[1], borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" },
          // (a cell with its word is as wide as what is in it: the frame's room is kept, or the chosen one would push its neighbours from under the second tap)
          selected ? fillStyle(c) : ring ? { borderWidth: drawing.ringW, borderColor: ring } : word ? { borderWidth: component.selectedBorder, borderColor: "transparent" } : null,
          disabled ? { opacity: component.dimOpacity } : null,
        ]}
      >
        {body ? (
          <T v="caption" center w="semibold" numberOfLines={1}>{body}</T>
        ) : icon ? (
          <Icon name={icon} s={sizes.iconMd} color={selected ? c.ink : selected === false || dim ? c.mut : c.ink} />
        ) : null}
        {word && !body ? <T v="caption" w="semibold" tone={selected ? undefined : "mut"} numberOfLines={1}>{label}</T> : null}
      </View>
      {tip.bubble}
    </Press>
  );
}
