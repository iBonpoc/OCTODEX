import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { selectedFrame } from "./fill";
import { Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";

/** the width of `n` squares in a row */
export const modePickW = (n: number): number => n * size.hitMin + (n - 1) * space[1];

/**
 * What a totals row's value is counted in — «%» or «$» (DS §8.7а, #5571: the founder took the prototype 31.12): squares 44 × 44 side by side,
 * the chosen one in the «chosen» frame (`selectedFrame`), no fill. There is no «off» among them: an empty field is «none». A press on the
 * chosen one changes nothing. Each `<testID>-<key>`.
 */
export function ModePick<K extends string>({ items, value, onChange, label, testID }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; /** what the group is a choice of — read with it */ label: string; testID?: string }) {
  const { c } = useTheme();
  const ro = useReadOnly();
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: space[1] }}>
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Press
            key={i.key}
            testID={testID ? `${testID}-${i.key}` : undefined}
            onPress={() => !on && onChange(i.key)}
            disabled={ro}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: ro }}
            // web: a radio is read by aria-checked
            {...({ "aria-checked": on } as object)}
            accessibilityLabel={i.label}
            style={{ width: size.hitMin, height: size.hitMin, borderRadius: radius.inner, backgroundColor: on ? "transparent" : c.surf2, alignItems: "center", justifyContent: "center", borderWidth: component.selectedBorder, borderColor: "transparent", ...(on ? selectedFrame(c) : null) }}
          >
            <T v="body" w="semibold" tone={on ? "ink" : "mut"}>
              {i.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
}
