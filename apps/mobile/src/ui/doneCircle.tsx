import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "./haptics";
import { Icon, Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";
import { RequiredMark, useRequiredName } from "./requiredMark";

/**
 * «Сделано» of a task or a checklist item (DS §9 А4, spec 56 §6): a mark of a deed, not a choice. The circle 22 on the left
 * (`checkbox.size`); empty — the `mut` ring; done — `status.ok.fill` + `check`, the words `mut` and struck through. The only
 * `checkbox` with `checked` in the app (besides `Toggle`'s `switch`). `selection` on a change. With `title` the whole row presses.
 */
export function DoneCircle({
  done,
  onChange,
  label,
  title,
  disabled,
  look,
  testID,
  required,
}: {
  /** #5229: an item the work is not closed without — the red «*» after its words */
  required?: boolean;
  done: boolean;
  onChange: (done: boolean) => void;
  /** read aloud («Позвонить Смитам»); without `title` the circle stands alone */
  label: string;
  /** the words beside the circle: struck through when done */
  title?: string;
  disabled?: boolean;
  /** a checklist item (`CheckList`, DS §9 А4, S41): the circle `checkList.dot` 22 — open a `mut` ring `dash` 1.5, done `ink` with the
   *  check; a row `checkList.row` 44; the done words `mut` and struck through (#3562) */
  look?: "list";
  testID?: string;
}) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const requiredName = useRequiredName();
  const off = !!(disabled || ro);
  const list = look === "list";
  const k = component.checkList;
  const s = list ? k.dot : component.checkbox.size;
  const st = c.status.ok;
  return (
    <Press
      testID={testID}
      onPress={() => {
        haptics.selection();
        onChange(!done);
      }}
      disabled={off}
      visibleHeight={s}
      accessibilityRole="checkbox"
      accessibilityLabel={requiredName(label, !!required, "input")}
      {...((required ? { "aria-required": true } : null) as object)}
      accessibilityState={{ checked: done, disabled: off }}
      // web: React Native Web does not write aria-checked from the state — without it the mark is silent there (as Toggle, P4c)
      {...({ "aria-checked": done, "aria-disabled": off || undefined } as object)}
      style={{ minHeight: list ? k.row : size.hitMin, minWidth: size.hitMin, flexDirection: "row", alignItems: "center", gap: space[3] }}
    >
      <DoneMark done={done} look={look} testID={testID ? `${testID}-circle` : undefined} />
      {title ? (
        <T v="body" tone={done ? "mut" : "ink"} numberOfLines={list ? 3 : undefined} style={{ flex: 1, textDecorationLine: done ? "line-through" : "none" }}>
          {title}
          <RequiredMark on={required} />
        </T>
      ) : null}
    </Press>
  );
}

/**
 * #3780 п.4: the circle of `DoneCircle` alone — a mark that is not pressed. A checklist photo item is done by its photo (not by a tap),
 * and shows «сделано» the same way as a tick item: the open `mut` ring, done — `ink` with the check (`look="list"`); never a second kind
 * of mark (the green ✓ was one). Not dimmed: it is not a disabled control, it is a state.
 */
export function DoneMark({ done, look, testID }: { done: boolean; look?: "list"; testID?: string }) {
  const { c } = useTheme();
  const list = look === "list";
  const k = component.checkList;
  const s = list ? k.dot : component.checkbox.size;
  const st = c.status.ok;
  return (
    <View
      testID={testID}
      style={{
        width: s,
        height: s,
        borderRadius: radius.round.done,
        borderWidth: done ? 0 : list ? k.dash : component.checkbox.border,
        borderStyle: "solid",
        borderColor: c.mut,
        backgroundColor: list ? (done ? c.ink : "transparent") : done ? st.fill : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {done ? <Icon name="check" s={list ? k.glyph : size.iconSm} color={list ? c.surf : st.on} /> : null}
    </View>
  );
}
