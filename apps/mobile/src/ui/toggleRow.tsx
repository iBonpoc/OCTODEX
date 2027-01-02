import { type ReactNode } from "react";
import { Platform, View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Toggle } from "./controls";
import { haptics } from "./haptics";
import { Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";

/**
 * One property on / off (DS §9 А5, spec 56 §3 rows 1–2): the label on the left (and a `mut` caption), the switch on the right;
 * the whole row presses — 44 and more on a phone, `field` 34 on 820 and 1280, the zone never under 44. The row is the one element:
 * `switch` + `checked`, its label is the switch's. The fields it turns on stand right under it while it is on (`children`, §11 п.19).
 * A consent by law (SMS, e-documents) is a `ToggleRow` too, off by default, the full text as its label. `selection` on a change.
 * #3970 (DS §11 п.17а, design-reviewer 09.12): in a form it is a field among fields — `variant="field"` (default) draws the field's
 * frame (`bdField`, `radius.field`, `in`, the field's height), the whole frame presses, the fields it turns on stand under the frame;
 * in a group card (settings, §12.3) it is a row of the group — `variant="row"`, no frame of its own.
 */
export function ToggleRow({
  label,
  caption,
  value,
  onChange,
  disabled,
  testID,
  children,
  variant = "field",
  bare,
}: {
  label: string;
  caption?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** the row; its switch picture — `<testID>-switch` */
  testID?: string;
  /** what this row turns on: shown right under it while it is on */
  children?: ReactNode;
  /** «field» (default) — a frame like a field, for forms; «row» — a row of a group card (settings, §12.3), no frame */
  variant?: "field" | "row";
  /** the switch alone: the label stands in a column of its own beside it (`ModeRow`, the tax), here it is only spoken */
  bare?: boolean;
}) {
  const { wide } = useDevice();
  const { c } = useTheme();
  const framed = variant === "field" && !bare;
  const ro = useReadOnly();
  const off = !!(disabled || ro);
  const h = wide ? component.field.h : size.hitMin;
  const flip = () => {
    if (off) return;
    haptics.selection();
    onChange(!value);
  };
  return (
    <View style={{ gap: space[2] }}>
      <View
        // web: Space flips a switch (React Native Web presses a Pressable on Space only for a `button`); Enter is the Pressable's own
        {...(Platform.OS === "web"
          ? ({
              onKeyDown: (e: { key: string; preventDefault: () => void }) => {
                if (e.key !== " " && e.key !== "Spacebar") return;
                e.preventDefault();
                flip();
              },
            } as object)
          : null)}
        // #3970: in a form — the field's frame around the row (the frame is a View: the Press stays a switch, not a button)
        style={framed ? { borderRadius: radius.field, borderWidth: 1, borderColor: c.bdField, backgroundColor: c.in } : undefined}
      >
        <Press
          testID={testID}
          onPress={flip}
          disabled={off}
          visibleHeight={h}
          accessibilityRole="switch"
          accessibilityLabel={caption ? `${label}, ${caption}` : label}
          accessibilityState={{ checked: value, disabled: off }}
          {...({ "aria-checked": value, "aria-disabled": off || undefined } as object)}
          style={{
            // framed: the frame's 1 + 1 are inside the field's height, as a TextField's
            minHeight: framed ? h - 2 : h,
            flexDirection: "row",
            alignItems: "center",
            gap: space[3],
            // framed: the padding is the Press's own — the whole frame presses (design-reviewer #3970)
            paddingVertical: space[1],
            ...(framed ? { paddingHorizontal: space[3] } : null),
          }}
        >
          {/* framed: words of two lines and more (a caption, the E-SIGN consent, #5146) stand space[2] off the frame; one line — the field's height as it was */}
          {bare ? null : (
            <View style={{ flex: 1, paddingVertical: framed ? space[1] : 0 }}>
              <T v="body">{label}</T>
              {caption ? (
                <T v="caption" tone="mut">
                  {caption}
                </T>
              ) : null}
            </View>
          )}
          <View testID={testID ? `${testID}-switch` : undefined}>
            <Toggle part on={value} label={label} />
          </View>
        </Press>
      </View>
      {value && children ? <View testID={testID ? `${testID}-more` : undefined}>{children}</View> : null}
    </View>
  );
}
