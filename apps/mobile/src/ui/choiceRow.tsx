import { FRAME_MARK, LOOK } from "./formLook";
import { ChoiceMark } from "./choiceMark";
import { useId } from "react";
import { Platform, View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { CheckMark } from "./checkMark";
import { Avatar } from "./controls";
import { Icon, Press, T, type IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";
import { choiceAccessory, choiceKeepsMarkPlace, choiceRole, choiceRowHeight, choiceSaid, choiceShowsValue, iconAsAvatar, type ChoiceRowKind } from "./choiceRowRule";

/** `large` — the icon at the avatar's size, in a list of people («Не назначать» `minusCircle`) */
export type ChoiceRowLead = { icon: IconKey; large?: boolean } | { avatar: string };

/**
 * One row of a choice window (DS §9в, #3388; founder «да» 02.12.2026 — #3429). 48 (`rowOption`; 44 on 820 / 1280), with a subtitle 56
 * (`choiceRow.sub`); on the left an icon 24 or an avatar 32; on the right ONE of: the thin check `ink` (a chosen value), «›» (the next
 * step), nothing. No fill and no `acc` on the chosen row. A dangerous action — red word with its red icon (`status.bad.text`, rule 2).
 * The row stands in a group card (`ChoiceList`, `ActionList`): the side field 16, the hairline from the text. The rules — `choiceRowRule.ts`.
 */
export type RowStatus = { icon: IconKey; tone: "ok" | "warn" | "neutral"; text: string };

export function ChoiceRow({
  status,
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
  /** прототип #5562: занятость — значок и слово вместо второй строки */
  status?: RowStatus;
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
        minHeight,
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        paddingHorizontal: space[4],
        paddingVertical: space[2],
        opacity: dim || off ? component.dimOpacity : 1,
        ...(LOOK && FRAME_MARK && kind === "choice" && selected ? { borderWidth: component.floatField.focusW, borderColor: c.acc, borderRadius: radius.field, backgroundColor: c.surf2, marginHorizontal: space[1], marginVertical: space[1], paddingHorizontal: space[4] - space[1] - component.floatField.focusW } : null),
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
        {status ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
            <Icon name={status.icon} s={size.iconXs} color={status.tone === "neutral" ? c.mut : c.status[status.tone].text} />
            <T v="caption" tone="mut" numberOfLines={1} style={[{ flexShrink: 1 }, status.tone === "warn" ? { color: c.status.warn.text } : null]}>
              {status.text}
            </T>
          </View>
        ) : subtitle ? (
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
      {LOOK && FRAME_MARK && kind === "choice" ? (
        <View style={{ width: size.iconMd, alignItems: "center" }}>{selected ? <Icon name="check" s={size.iconMd} color={c.ink} /> : null}</View>
      ) : LOOK && kind === "choice" && !FRAME_MARK ? (
        <ChoiceMark multiple={multiple} selected={!!selected} testID={testID && selected ? `${testID}-check` : undefined} />
      ) : acc === "check" ? (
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
