import { Platform, View } from "react-native";
import { component, size, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { CheckMark } from "./checkMark";
import { Avatar } from "./controls";
import { Icon, Press, T, type IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";
import { choiceAccessory, choiceKeepsMarkPlace, choiceRole, choiceRowHeight, choiceSaid, choiceShowsValue, type ChoiceRowKind } from "./choiceRowRule";

export type ChoiceRowLead = { icon: IconKey } | { avatar: string };

/**
 * One row of a choice window (DS §9в, #3388; founder «да» 02.12.2026 — #3429). 48 (`rowOption`; 44 on 820 / 1280), with a subtitle 56
 * (`choiceRow.sub`); on the left an icon 24 or an avatar 32; on the right ONE of: the thin check `ink` (a chosen value), «›» (the next
 * step), nothing. No fill and no `acc` on the chosen row. A dangerous action — red word with its red icon (`status.bad.text`, rule 2).
 * The row stands in a group card (`ChoiceList`, `ActionList`): the side field 16, the hairline from the text. The rules — `choiceRowRule.ts`.
 */
export function ChoiceRow({
  kind,
  title,
  subtitle,
  lead,
  leadSlot,
  selected,
  multiple,
  value,
  next,
  danger,
  dim,
  disabled,
  onPress,
  testID,
}: {
  kind: ChoiceRowKind;
  title: string;
  subtitle?: string;
  lead?: ChoiceRowLead;
  /** the group's lead place (the widest lead): a row without a lead keeps it empty, so the titles line up */
  leadSlot?: number;
  /** a choice row: chosen — the check on the right */
  selected?: boolean;
  /** a choice of several: `option` + `aria-selected` instead of `radio` */
  multiple?: boolean;
  /** an action row: the current value `mut` before the accessory */
  value?: string;
  /** an action row: opens the next step — «›» */
  next?: boolean;
  /** a dangerous action: red word and icon */
  danger?: boolean;
  /** pale (`dimOpacity`) but pressable: the press says why it cannot be done */
  dim?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { c } = useTheme();
  const { wide } = useDevice();
  const ro = useReadOnly();
  const shape = { kind, selected, next, value };
  const acc = choiceAccessory(shape);
  const minHeight = choiceRowHeight({ subtitle: !!subtitle, wide });
  const role = choiceRole(kind, multiple);
  const web = Platform.OS === "web";
  const off = !!(disabled || ro);
  const a11y =
    role === "radio"
      ? ({ accessibilityRole: "radio", ...(web ? { "aria-checked": !!selected } : null) } as object)
      : role === "option"
        ? ({ role: "option", "aria-selected": !!selected } as object)
        : ({ accessibilityRole: "button" } as object);
  const ink = danger ? c.status.bad.text : c.ink;
  return (
    <Press
      testID={testID}
      onPress={onPress}
      disabled={off}
      visibleHeight={minHeight}
      {...a11y}
      accessibilityState={kind === "choice" ? { selected: !!selected, disabled: off } : { disabled: off }}
      accessibilityLabel={choiceSaid(title, subtitle, choiceShowsValue(shape) ? value : undefined)}
      style={{
        minHeight,
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        paddingHorizontal: space[4],
        paddingVertical: space[2],
        opacity: dim || off ? component.dimOpacity : 1,
      }}
    >
      {lead && "icon" in lead ? (
        <View style={{ width: leadSlot || size.iconMd, alignItems: "center" }}>
          <Icon name={lead.icon} s={size.iconMd} color={ink} />
        </View>
      ) : lead && "avatar" in lead ? (
        <View style={{ width: leadSlot || component.choiceRow.avatar, alignItems: "center" }}>
          <Avatar initials={lead.avatar} s={component.choiceRow.avatar} />
        </View>
      ) : leadSlot ? (
        <View style={{ width: leadSlot }} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="body" numberOfLines={2} style={danger ? { color: ink } : undefined}>
          {title}
        </T>
        {subtitle ? (
          <T v="caption" tone="mut" numberOfLines={2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {choiceShowsValue(shape) ? (
        <View style={{ flexShrink: 1 }} testID={testID ? `${testID}-value` : undefined}>
          <T v="body" tone="mut" numberOfLines={1}>
            {value!}
          </T>
        </View>
      ) : null}
      {acc === "check" ? (
        <View style={{ width: size.iconMd, alignItems: "center" }}>
          <CheckMark testID={testID ? `${testID}-check` : undefined} />
        </View>
      ) : acc === "next" ? (
        <View testID={testID ? `${testID}-next` : undefined} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
        </View>
      ) : choiceKeepsMarkPlace(shape) ? (
        <View style={{ width: size.iconMd }} />
      ) : null}
    </Press>
  );
}
