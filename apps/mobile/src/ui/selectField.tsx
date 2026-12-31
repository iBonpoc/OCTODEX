import { useRef, useState } from "react";
import { useFieldGroup, useFieldScroll, type FieldBinding } from "./requiredForm";
import { View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { component, font, radius, size, space } from "@octo/design-tokens";
import { Platform } from "react-native";
import { BorderLabel } from "./borderLabel";
import { labelOverhang } from "./floatLabelRule";
import { useInRow } from "./inRow";
import { useI18n } from "@/i18n";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { Menu, Sheet, useSheetBody, type MenuItem } from "./overlays";
import { LeadingMark, PickerSheet, type Leading, type PickerItem } from "./pickerSheet";
import { ChoiceList } from "./choiceList";
import { selectWay, sheetRowScroll } from "./menuLayout";
import { useFontScale } from "./fontScale";
import { RequiredMark, useRequiredCtx, useRequiredName } from "./requiredMark";
import { Icon, Press, T } from "./primitives";
import { useReadOnly } from "./readOnly";
import { LOOK, PROTO, useInGroup } from "./formLook";

/** a longer list is not a menu (DS А2, Б0: more than 6 → a sheet-list; #3635) */
export const MENU_MAX = component.select.menuMaxItems;

/** #5314: the icon of an answer that is not a value («Решим позже») */
const markOf = (i: { leading?: Leading }) => (i.leading && "mark" in i.leading ? i.leading.mark : undefined);

/**
 * One value of a form, kept in a form row (DS А2, §9б, #947): a row — the label, the value (`mut`) and an arrow — and on a tap
 * what `selectWay` says (one rule for every value menu, Б0, #3635): 2–6 short values — the `Menu` at the row, a check at the
 * chosen one («⌄»); more than 6, or the big system text (`fontScale` ≥ 1,35) — the same values as a sheet-list `fit`
 * (`ChoiceList`: the check on the right, a tap chooses and closes; «›»); from 13, with pictures or groups — `PickerSheet` (the
 * search from 13). An error shows a line with a mark under the row.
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
  labelOnBorder = true,
  bare,
  onOpen,
  expanded,
  controls,
  rowRef,
  list,
  lead,
  opens,
  more,
  required: requiredProp,
  icon,
}: {
  /** прототип #5562, вид A: значок строки */
  icon?: import("./primitives").IconKey;
  /** #5229: a choice must be made — the red «*» after the label, «обязательно» in the name */
  required?: boolean;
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
  /** the label on the frame's top line, as a `TextField` with a value has it (DS §11 п.5, #5481); the field itself shows only
   *  the value. ON by default — the label stands on the frame everywhere; `bare` draws none */
  labelOnBorder?: boolean;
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
}) {
  const { c } = useTheme();
  const { t } = useI18n();
  const ro = useReadOnly();
  const fontScale = useFontScale();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const chosen = items.find((i) => i.key === value);
  const shownError = error ?? field?.error;
  const inRequired = useRequiredCtx();
  const required = !!(requiredProp || field?.required || inRequired);
  const requiredName = useRequiredName();
  const shown = chosen?.label ?? placeholder ?? t("ui.select.choose");
  // «Ничего» and the like first, their own group — in the menu as in the list (DS §9б.2)
  // «Своя…» last, after a line, with the pencil (#3780)
  const ordered = [...items.filter((i) => i.top), ...items.filter((i) => !i.top && !i.own), ...items.filter((i) => i.own && !i.top)];
  const menu: MenuItem<K>[] = ordered.map((i, n) => ({ key: i.key, label: i.label, selected: i.key === value, icon: i.own ? "pencil" : markOf(i), group: n > 0 && ((!!ordered[n - 1]!.top && !i.top) || (!!i.own && !ordered[n - 1]!.own)), testID: testID ? `${testID}-${i.key}` : undefined }));
  // more than 6 values, the big text, a picture or the place's `list` are not a menu: a list (DS §9б.1, Б0); the field's «›» says so before the tap
  const way = onOpen ? "menu" : selectWay(items, { fontScale, list, maxItems: MENU_MAX });
  const long = way !== "menu";
  const { wide } = useDevice();
  const group = useInGroup();
  const proto = !!LOOK && !bare;
  const onBorder = !!labelOnBorder && !bare && !proto;
  const inRow = useInRow();
  // the phone's bigger text: the frame grows with the line, as the text field beside it
  const textLine = Math.round(font.size.input * font.lineHeight.body);
  const line = Math.round(textLine * Math.max(1, useFontScale()));
  const height = proto ? (group ? PROTO.rowH : PROTO.fieldH) : (onBorder ? (wide ? component.field.h : component.field.phone) : size.fieldPhone) + line - textLine;
  const [picker, setPicker] = useState(false);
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
  useFieldGroup(field);
  const rowIcon = icon ?? (testID?.includes("date") ? "calendar" : testID?.includes("start") ? "clock" : testID?.includes("job") ? "wrench" : testID?.includes("vendor") ? "cart" : testID?.includes("categor") ? "tag" : testID?.includes("method") ? "wallet" : testID?.includes("unit") ? "ruler" : "layers");
  const press = useSharedValue(1);
  const open = () => (onOpen ? onOpen() : long ? openPicker() : ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h })));
  return (
    <View ref={field?.anchorRef} collapsable={false} style={{ gap: space[1], marginTop: onBorder ? labelOverhang(line) : 0, marginBottom: onBorder && inRow ? labelOverhang(line) : 0 }} testID={testID ?? field?.testID}>
      <View ref={(n) => { ref.current = n; rowRef?.(n); }} collapsable={false}>
        {/* beside the button, not in it: the button's text stays the chosen value; first in reading order, drawn over (zIndex) */}
        {onBorder ? <BorderLabel label={label} required={required} color={shownError ? c.status.bad.text : c.bdField} scale={press} dim={disabled || ro} testID={testID ? `border:${testID}` : undefined} /> : null}
        <Press
          testID={testID ? `${testID}-button` : undefined}
          onPress={open}
          scale={press}
          disabled={disabled || ro}
          visibleHeight={height}
          accessibilityRole="button"
          // the web reads the label instead of the button's text and ignores the value: the chosen one goes into the label
          accessibilityLabel={Platform.OS === "web" ? `${requiredName(label, required, "button")}, ${shown}${more ? ` ${more}` : ""}` : requiredName(label, required, "button")}
          accessibilityValue={{ text: more ? `${shown} ${more}` : shown }}
          accessibilityState={{ expanded: !!anchor || picker || !!expanded, disabled: !!(disabled || ro) }}
          // the web reads `aria-expanded` only when it is set on the element (as est-bar-total does)
          {...({ "aria-expanded": !!anchor || picker || !!expanded } as object)}
          {...(expanded !== undefined && onOpen && controls ? ({ "aria-controls": controls } as object) : ({ "aria-haspopup": opens === "menu" ? "menu" : long || onOpen ? "dialog" : "menu" } as object))}
          style={{
            minHeight: height,
            flexDirection: "row",
            alignItems: "center",
            // the label on the border (or none): the row holds only the value and «⌄» — they stand close, as a menu button's (#4707: Inter is wider,
            // «Onto lower roof» in a half-width field at 1280 had no room left at 8); a label in the row keeps 8 from its value
            gap: proto && group ? space[3] : onBorder || bare ? space[1] : space[2],
            paddingHorizontal: space[3],
            borderRadius: radius.field,
            borderWidth: proto && group ? 0 : component.hairline,
            // with the label on the border the frame is drawn by `BorderLabel`, cut under the label
            borderColor: onBorder ? "transparent" : shownError ? c.status.bad.text : c.bdField,
            backgroundColor: proto && group ? "transparent" : c.in,
          }}
        >
          {proto ? (group ? (
            <>
              <Icon name={rowIcon} s={size.iconMd} color={c.mut} />
              <T v="body" tone={shownError ? "bad" : "ink"} style={{ flexShrink: 0 }}>{label}<RequiredMark on={required && !chosen} /></T>
              <T v="body" tone={chosen ? "ink" : "ph"} numberOfLines={2} style={{ flex: 1, textAlign: "right" }}>{shown}{more ? ` ${more}` : ""}</T>
            </>
          ) : (
            <View style={{ flex: 1, minWidth: 0, paddingVertical: space[1] }}>
              {chosen || placeholder ? (
                <>
                  <T v="caption" tone="mut" numberOfLines={1}>{label}<RequiredMark on={required && !chosen} /></T>
                  <T v="body" tone={chosen ? "ink" : "ph"} numberOfLines={2} style={{ fontSize: font.size.input }}>{shown}{more ? ` ${more}` : ""}</T>
                </>
              ) : (
                <T v="body" tone="ph" style={{ fontSize: font.size.input }} numberOfLines={1}>{label}<RequiredMark on={required && !chosen} /></T>
              )}
            </View>
          )) : (<>
          {onBorder || bare ? null : (
            // a field with a person («Кто», «Бригада»): the label is short and always whole — the names give way (#3539 review)
            <T v="body" style={lead || more ? { flexGrow: 1, flexShrink: 0 } : { flex: 1 }} numberOfLines={1}>
              {label}
              <RequiredMark on={required} />
            </T>
          )}
          {chosen?.leading && ("swatch" in chosen.leading || "none" in chosen.leading || "mark" in chosen.leading) ? <LeadingMark leading={chosen.leading} inField /> : null}
          {lead ?? null}
          <T v="body" tone={chosen ? (onBorder || bare ? "ink" : "mut") : "ph"} numberOfLines={1} style={(onBorder || bare) && !more ? { flex: 1 } : { flexShrink: 1 }}>
            {shown}
          </T>
          {more ? (
            <View style={(onBorder || bare) ? { flex: 1, flexShrink: 0 } : { flexShrink: 0 }}>
              <T v="body" tone={onBorder || bare ? "ink" : "mut"} numberOfLines={1}>
                {more}
              </T>
            </View>
          ) : null}
          </>)}
          <Icon name={proto || long || opens === "list" ? "chevronRight" : "chevronDown"} s={size.iconSm} color={c.mut} />
        </Press>
      </View>
      {shownError ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], ...(proto && group ? { paddingHorizontal: space[3], paddingBottom: space[2] } : null) }} accessibilityLiveRegion="polite" testID={(testID ?? field?.testID) ? `${testID ?? field?.testID}-error` : undefined}>
          <Icon name="alert" s={size.iconSm} color={c.status.bad.text} />
          <T v="caption" tone="bad">
            {shownError}
          </T>
        </View>
      ) : null}
      {way === "sheet" ? (
        <Sheet visible={picker} onClose={closePicker} title={label} height="fit">
          <ValueList label={label} items={ordered} value={value} onChange={(k) => { field?.clear(); onChange(k); }} testID={testID ? `${testID}-picker` : undefined} />
        </Sheet>
      ) : long ? (
        <PickerSheet visible={picker} title={label} items={items} search={items.length >= component.select.searchFrom} value={value} onSelect={(k) => { field?.clear(); onChange(k); }} onClose={closePicker} testID={testID ? `${testID}-picker` : undefined} />
      ) : (
        <Menu visible={!!anchor} anchor={anchor} items={menu} onSelect={(k) => { field?.clear(); onChange(k); }} onClose={() => setAnchor(null)} a11yLabel={label} fit />
      )}
    </View>
  );
}

/** the values of a field in its sheet-list (DS §9в.2, Б0; #3635): one `ChoiceList`, a tap chooses and closes; it opens at the chosen
 *  row — as the menu did (А2): the body scrolls so the chosen one is in its middle (a phone on its side, a small screen) */
function ValueList<K extends string>({ label, items, value, onChange, testID }: { label: string; items: PickerItem<K>[]; value: K | null | undefined; onChange: (k: K) => void; testID?: string }) {
  const body = useSheetBody();
  const done = useRef(false);
  const index = items.findIndex((i) => i.key === value);
  return (
    <View
      collapsable={false}
      onLayout={(e) => {
        if (done.current || !body || index < 0) return;
        const { y, height } = e.nativeEvent.layout;
        // the body tells its own size in the same frame or a few later: the scroll is made then
        const tryAt = (left: number) =>
          requestAnimationFrame(() => {
            const s = body.size();
            if (done.current) return;
            if (!s.viewH) return void (left > 0 && tryAt(left - 1));
            done.current = true;
            body.scrollTo(sheetRowScroll({ index, count: items.length, listY: y, listH: height, viewH: s.viewH, contentH: Math.max(s.contentH, y + height) }));
          });
        tryAt(5);
      }}
    >
      <ChoiceList<K> label={label} testID={testID} items={items.map((i, n) => ({ key: i.key, title: i.label, icon: i.own ? ("pencil" as const) : markOf(i), group: n > 0 && ((!!items[n - 1]!.top && !i.top) || (!!i.own && !items[n - 1]!.own)) }))} value={value} onChange={onChange} closeOnPick />
    </View>
  );
}
