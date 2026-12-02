import { Children, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/ThemeProvider";
import { ChoiceRow } from "./choiceRow";
import { choiceHairlineInset, choiceLeadSlot } from "./choiceRowRule";
import type { IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";
import { rovingKeyDown } from "./rovingKeys";
import { useSheetClose } from "./overlays";
import { Card } from "./surfaces";

/**
 * The card of a group of `ChoiceRow` (DS §9в): no padding of its own (the rows keep the side field 16), a hairline `bd` between
 * the rows that starts from the text (`choiceHairlineInset`). One group — one card; `ActionList` puts its groups one under another.
 */
export function ChoiceGroup({ children, leadSlot = 0, mark, testID }: { children: ReactNode; leadSlot?: number; /** the rows carry the choice circle on the left */ mark?: boolean; testID?: string }) {
  const { c } = useTheme();
  const rows = Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  const inset = choiceHairlineInset(leadSlot, mark);
  return (
    <Card style={{ padding: 0, gap: 0 }}>
      <View testID={testID}>
        {rows.map((r, i) => (
          <View key={i}>
            {i ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.bd, marginLeft: inset }} /> : null}
            {r}
          </View>
        ))}
      </View>
    </Card>
  );
}

export interface ChoiceItem<K extends string> {
  key: K;
  title: string;
  subtitle?: string;
  icon?: IconKey;
  /** the icon at the avatar's size — a row among people («Не назначать» `minusCircle`) */
  iconLarge?: boolean;
  /** a person: the initials in an avatar 32 instead of an icon */
  avatar?: string;
}

/**
 * `ChoiceList` — a VALUE chosen in a sheet (DS §9в; replaces `OptionRows`, `StatusPicker` rows, `EndSheet`, own `ListRow` with a check —
 * by the waves of #3388). One group card; each row has the circle on the left (founder 02.12.2026, #2527: «Кружок слева»): one — a radio
 * circle, the chosen one with the dot `ink`; several — a circle, a chosen one filled `ink` with a check; no fill, no `acc`. One —
 * `radiogroup`, a tap chooses (with `closeOnPick` it also closes the sheet: the only question of the sheet); several — `listbox`
 * + `aria-multiselectable`, a tap adds or takes away, the sheet's `footer` «Готово · N» applies (Б1). Web keys: ↑ / ↓, Home / End,
 * Space / Enter.
 */
export function ChoiceList<K extends string>(
  props: {
    /** what the group is a choice of — read with it («Кому назначить») */
    label: string;
    items: ChoiceItem<K>[];
    /** the group's testID; a row — `<testID>-<key>`, its circle — `mark-<testID>-<key>`, the chosen sign in it — `<testID>-<key>-check` */
    testID?: string;
    disabled?: boolean;
    /** one: the tap also closes the sheet the list is in (the sheet's only question). Not in a page of a sheet that returns to its form */
    closeOnPick?: boolean;
  } & ({ multiple?: false; value: K | null | undefined; onChange: (k: K) => void } | { multiple: true; value: K[]; onChange: (keys: K[]) => void }),
) {
  const { label, items, testID, disabled, closeOnPick } = props;
  const ro = useReadOnly();
  const close = useSheetClose();
  const isOn = (k: K) => (props.multiple ? props.value.includes(k) : props.value === k);
  const choose = (k: K) => {
    if (props.multiple) props.onChange(props.value.includes(k) ? props.value.filter((x) => x !== k) : [...props.value, k]);
    else {
      props.onChange(k);
      if (closeOnPick) close?.();
    }
  };
  const leads = items.map((i) => (i.avatar ? { avatar: i.avatar } : i.icon ? { icon: i.icon, large: i.iconLarge } : undefined));
  const slot = choiceLeadSlot(leads);
  const group = props.multiple ? ({ role: "listbox", "aria-multiselectable": true } as object) : ({ accessibilityRole: "radiogroup" } as object);
  const web = Platform.OS === "web";
  return (
    <View
      testID={testID}
      {...group}
      accessibilityLabel={label}
      {...(web
        ? ({ onKeyDown: (e: Parameters<typeof rovingKeyDown>[0]) => rovingKeyDown(e, '[role="radio"],[role="option"]', (i) => items[i] && !disabled && !ro && choose(items[i]!.key)) } as object)
        : null)}
    >
      <ChoiceGroup leadSlot={slot} mark>
        {items.map((it, i) => (
          <ChoiceRow
            key={it.key}
            kind="choice"
            testID={testID ? `${testID}-${it.key}` : undefined}
            title={it.title}
            subtitle={it.subtitle}
            lead={leads[i]}
            leadSlot={slot}
            selected={isOn(it.key)}
            multiple={props.multiple}
            disabled={disabled}
            onPress={() => choose(it.key)}
          />
        ))}
      </ChoiceGroup>
    </View>
  );
}
