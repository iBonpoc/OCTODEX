import { useRef, useState } from "react";
import { useFieldScroll, type FieldBinding } from "./requiredForm";
import { View } from "react-native";
import { component, radius, size, space } from "@octo/design-tokens";
import { Platform } from "react-native";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { Menu, type MenuItem } from "./overlays";
import { LeadingMark, PickerSheet, type PickerItem } from "./pickerSheet";
import { opensList } from "./menuLayout";
import { Icon, Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";

/** a longer list is not a menu (DS А2: more than 12 → PickerSheet) */
export const MENU_MAX = component.select.menuMaxItems;

/**
 * One of 5–12 values, kept in a form row (DS А2, #947): a row — the label on the left, the value (`mut`) and a chevron
 * on the right — and the `Menu` at the row on tap, a check at the chosen one. Under 5 short values — `Segmented`;
 * more than 12 or a search — `PickerSheet`. An error shows a line with a mark under the row.
 */
export function SelectField<K extends string>({
  label,
  value,
  items,
  onChange,
  placeholder,
  error,
  testID,
  disabled,
  field,
  labelAbove,
  bare,
  onOpen,
  expanded,
  controls,
  rowRef,
  list,
  lead,
  opens,
  more,
  topAction,
}: {
  label: string;
  value: K | null | undefined;
  /** a picture / a sample / a line under the name, or a long name, open a list instead of the menu (DS §9б.2); `top` — its own group first */
  items: PickerItem<K>[];
  onChange: (k: K) => void;
  /** shown while nothing is chosen (default «Выберите») */
  placeholder?: string;
  /** a line under the row, `bad` with a mark */
  error?: string;
  testID?: string;
  disabled?: boolean;
  /** a required field of a form (`useRequiredForm().field(id)`): its error and its place for the scroll */
  field?: FieldBinding;
  /** the label over the field, as a number field has it (a row of narrow fields, DS §8.3 «Кол-во · Ед. · Цена»); the
   *  field itself shows only the value */
  labelAbove?: boolean;
  /** the field shows only its value and has no label of its own (the row names it: a part's count row «Elbow A · 75° ⌄ · − n +», DS §9б.2) —
   *  the label is still read aloud */
  bare?: boolean;
  /** the owner's own sheet opens instead of the menu — a list with groups and «＋ Новый …» (the sources, spec 56 §3а.5); `items` then
   *  only name the chosen value */
  onOpen?: () => void;
  /** with `onOpen`: what the owner opened under the row is open now (DateField's calendar) — read to the screen reader */
  expanded?: boolean;
  /** with `expanded`: the id of what opens under the row (`aria-controls`; no `aria-haspopup` — it is not a popup) */
  controls?: string;
  /** names longer than `select.menuMaxChars` (parts of a supplier's chart): a list, not a menu (DS §9б.1 п.6) — the place says so */
  list?: boolean;
  /** the row itself — the owner gives the focus back to it (DateField after a pick) */
  rowRef?: (n: React.ComponentRef<typeof View> | null) => void;
  /** what stands before the value: the chosen person's avatar (`PeopleField`, DS §9 А3) */
  lead?: React.ReactNode;
  /** with `onOpen`: what the owner opens — a menu at the field («⌄», `aria-haspopup` menu) or a list («›», a dialog) (DS §9б.2) */
  opens?: "menu" | "list";
  /** a word after the value that never gives way («+2» after the names of `PeopleField multiple`): the value is cut first */
  more?: string;
  /** one action first in the field's list (`PickerSheet topAction`, #3611); the field then always opens the list «›» */
  topAction?: { label: string; onPress: () => void; testID?: string };
}) {
  const { c } = useTheme();
  const { t } = useI18n();
  const ro = useReadOnly();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const chosen = items.find((i) => i.key === value);
  const shownError = error ?? field?.error;
  const shown = chosen?.label ?? placeholder ?? t("ui.select.choose");
  // «Ничего» and the like first, their own group — in the menu as in the list (DS §9б.2)
  const ordered = [...items.filter((i) => i.top), ...items.filter((i) => !i.top)];
  const menu: MenuItem<K>[] = ordered.map((i, n) => ({ key: i.key, label: i.label, selected: i.key === value, group: n > 0 && !!ordered[n - 1]!.top && !i.top, testID: testID ? `${testID}-${i.key}` : undefined }));
  // more than 12 values, a picture or the place's `list` are not a menu: a list (DS §9б.1); the field's «›» says so before the tap
  const long = !onOpen && (!!list || !!topAction || opensList(items, MENU_MAX));
  const [picker, setPicker] = useState(false);
  // the list's action opens its next step only once the list has gone (one sheet at a time, DS Б1)
  const pendingAction = useRef<(() => void) | null>(null);
  // web: the focus goes back to the row when the sheet closes — Esc, a pick or the ✕ (DS А3), as the menu does
  const opener = useRef<Element | null>(null);
  const openPicker = () => {
    if (Platform.OS === "web" && typeof document !== "undefined") opener.current = document.activeElement;
    setPicker(true);
  };
  const closePicker = () => {
    setPicker(false);
    const el = opener.current as HTMLElement | null;
    opener.current = null;
    if (Platform.OS === "web" && el && typeof el.focus === "function") requestAnimationFrame(() => el.isConnected && el.focus());
  };
  useFieldScroll(field);
  const open = () => (onOpen ? onOpen() : long ? openPicker() : ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h })));
  return (
    <View ref={field?.anchorRef} collapsable={false} style={{ gap: space[1] }} testID={testID ?? field?.testID}>
      {/* a form field's label is `caption` (DS §4.1: «Подписи полей форм — caption, а не micro»): one size with NumberField / TextField
          beside it in a row, so their frames stand on one line (#2426) */}
      {labelAbove && !bare ? (
        <T v="caption" tone="mut" numberOfLines={1}>
          {label}
        </T>
      ) : null}
      <View ref={(n) => { ref.current = n; rowRef?.(n); }} collapsable={false}>
        <Press
          testID={testID ? `${testID}-button` : undefined}
          onPress={open}
          disabled={disabled || ro}
          visibleHeight={size.fieldPhone}
          accessibilityRole="button"
          // the web reads the label instead of the button's text and ignores the value: the chosen one goes into the label
          accessibilityLabel={Platform.OS === "web" ? `${label}, ${shown}${more ? ` ${more}` : ""}` : label}
          accessibilityValue={{ text: more ? `${shown} ${more}` : shown }}
          accessibilityState={{ expanded: !!anchor || picker || !!expanded, disabled: !!(disabled || ro) }}
          // the web reads `aria-expanded` only when it is set on the element (as est-bar-total does)
          {...({ "aria-expanded": !!anchor || picker || !!expanded } as object)}
          {...(expanded !== undefined && onOpen && controls ? ({ "aria-controls": controls } as object) : ({ "aria-haspopup": opens === "menu" ? "menu" : long || onOpen ? "dialog" : "menu" } as object))}
          style={{
            minHeight: size.fieldPhone,
            flexDirection: "row",
            alignItems: "center",
            gap: space[2],
            paddingHorizontal: space[3],
            borderRadius: radius.field,
            borderWidth: component.hairline,
            borderColor: shownError ? c.status.bad.fill : c.bdField,
            backgroundColor: c.in,
          }}
        >
          {labelAbove || bare ? null : (
            // a field with a person («Кто», «Бригада»): the label is short and always whole — the names give way (#3539 review)
            <T v="body" style={lead || more ? { flexGrow: 1, flexShrink: 0 } : { flex: 1 }} numberOfLines={1}>
              {label}
            </T>
          )}
          {chosen?.leading && ("swatch" in chosen.leading || "none" in chosen.leading) ? <LeadingMark leading={chosen.leading} inField /> : null}
          {lead ?? null}
          <T v="body" tone={labelAbove || bare ? "ink" : "mut"} numberOfLines={1} style={(labelAbove || bare) && !more ? { flex: 1 } : { flexShrink: 1 }}>
            {shown}
          </T>
          {more ? (
            <View style={(labelAbove || bare) ? { flex: 1, flexShrink: 0 } : { flexShrink: 0 }}>
              <T v="body" tone={labelAbove || bare ? "ink" : "mut"} numberOfLines={1}>
                {more}
              </T>
            </View>
          ) : null}
          <Icon name={long || opens === "list" ? "chevronRight" : "chevronDown"} s={size.iconSm} color={c.mut} />
        </Press>
      </View>
      {shownError ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }} accessibilityLiveRegion="polite" testID={(testID ?? field?.testID) ? `${testID ?? field?.testID}-error` : undefined}>
          <Icon name="alert" s={size.iconSm} color={c.status.bad.text} />
          <T v="caption" tone="bad">
            {shownError}
          </T>
        </View>
      ) : null}
      {long ? (
        <PickerSheet visible={picker} title={label} items={items} search={items.length >= component.select.searchFrom} value={value} onSelect={(k) => { field?.clear(); onChange(k); }} onClose={closePicker} onExited={() => { const go = pendingAction.current; pendingAction.current = null; go?.(); }} topAction={topAction ? { ...topAction, onPress: () => { pendingAction.current = topAction.onPress; } } : undefined} testID={testID ? `${testID}-picker` : undefined} />
      ) : (
        <Menu visible={!!anchor} anchor={anchor} items={menu} onSelect={(k) => { field?.clear(); onChange(k); }} onClose={() => setAnchor(null)} a11yLabel={label} fit />
      )}
    </View>
  );
}
