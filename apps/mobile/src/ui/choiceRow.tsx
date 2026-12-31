import { useId } from "react";
import { Platform, View } from "react-native";
import { component, nestedRadius, size, space, spaceHalf } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { CheckMark } from "./checkMark";
import { chosenRow } from "./fill";
import { NEST_OUTERS } from "./nestedRadiusPairs";
import { Avatar } from "./controls";
import { Icon, Press, T, type IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";
import { choiceAccessory, choiceKeepsMarkPlace, choiceRole, choiceRowHeight, choiceSaid, choiceShowsValue, iconAsAvatar, type ChoiceRowKind } from "./choiceRowRule";

/** `large` — the icon at the avatar's size, in a list of people («Не назначать» `minusCircle`) */
export type ChoiceRowLead = { icon: IconKey; large?: boolean } | { avatar: string };

/**
 * One row of a choice window (DS §9в, #3388; founder «да» 02.12.2026 — #3429). 48 (`rowOption`; 44 on 820 / 1280), with a subtitle 56
 * (`choiceRow.sub`); on the left an icon 24 or an avatar 32; on the right ONE of: the thin check `ink` (a chosen value), «›» (the next
 * step), nothing. No fill on the chosen row: the «Выбранное» frame and the check (#5562). A dangerous action — red word with its red icon (`status.bad.text`, rule 2).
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
  hint,
  onPress,
  testID,
}: {
  kind: ChoiceRowKind;
  title: string;
  subtitle?: string;
  lead?: ChoiceRowLead;
  /** the group's lead place (the widest lead): a row without a lead keeps it empty, so the titles line up */
  leadSlot?: number;
  /** a choice row: chosen — the frame and the check on the right (#5562) */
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
  /** what the screen reader adds after the label: the next step, the risk (DS §9в.1; `ActionList` builds it by `choiceHints`) */
  hint?: string;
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
  // the web drops `accessibilityHint`: the hint is a hidden line the row points to (`aria-describedby`)
  const hintId = `choice-hint-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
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
      accessibilityHint={hint}
      {...(web && hint ? ({ "aria-describedby": hintId } as object) : null)}
      style={{
        // a chosen value: the frame and the check (#5562); the frame stands `hair` inside the card, the words stay where they were
        ...(kind === "choice" ? { ...chosenRow(c, !!selected, nestedRadius(NEST_OUTERS.cardOnSheet.r, spaceHalf.hair)), margin: spaceHalf.hair } : null),
        minHeight: kind === "choice" ? minHeight - 2 * spaceHalf.hair : minHeight,
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        paddingHorizontal: kind === "choice" ? space[4] - spaceHalf.hair - component.selectedBorder : space[4],
        paddingVertical: kind === "choice" ? space[2] - component.selectedBorder : space[2],
        opacity: dim || off ? component.dimOpacity : 1,
      }}
    >
      {lead && "icon" in lead ? (
        <View style={{ width: leadSlot || (lead.large ? component.choiceRow.avatar : size.iconMd), alignItems: "center" }}>
          {/* among avatars the round icon's circle is the avatar's size (it overflows only its box's empty corners) */}
          <Icon name={lead.icon} s={lead.large ? iconAsAvatar(component.choiceRow.avatar) : size.iconMd} color={lead.large ? c.mut : ink} />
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
      {web && hint ? (
        <View nativeID={hintId} style={{ display: "none" }}>
          <T v="caption">{hint}</T>
        </View>
      ) : null}
    </Press>
  );
}
