import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useInBlock } from "./inBlock";
import { component, layout, size, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { IconButton, TextField } from "./controls";
import type { FieldType } from "./fieldTypes";
import { Menu, type MenuItem } from "./overlays";
import { Icon, Press, T, type IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";

export interface MultiValue<L extends string> {
  id: string;
  label: L;
  value: string;
}

/** one action of a row's label menu after the labels, as its own group («Сделать основным») */
export interface MultiValueAction {
  key: string;
  label: string;
  onPress: () => void;
}

/** what a value is: `phone` for numbers, `mail` for addresses (founder 21.11, #2350: «телефон значком») */
const KIND_ICON: Partial<Record<FieldType, IconKey>> = { phone: "phone", email: "mail" };

/**
 * The type of a row as an icon (founder 21.11, #2350: «просто иконки»): the value's icon and a small `chevronDown` — a menu button
 * (Мобильный · Домашний · …, a check at the current one; then, as its own group, «Сделать основным»). The word is in the menu and
 * for the screen reader only. A row with nothing to choose (the first email) — the icon alone, not a button.
 */
function KindButton<L extends string>({
  row,
  icon,
  labels,
  actions,
  onPick,
  menuTitle,
  testID,
}: {
  row: MultiValue<L>;
  icon: IconKey;
  labels: { key: L; label: string }[];
  actions: MultiValueAction[];
  onPick: (l: L) => void;
  menuTitle: string;
  testID?: string;
}) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const shown = labels.find((l) => l.key === row.label)?.label ?? (labels.length ? row.label : menuTitle);
  const items: MenuItem<string>[] = [
    ...labels.map((l) => ({ key: `label:${l.key}`, label: l.label, selected: l.key === row.label, testID: testID ? `${testID}-${l.key}` : undefined })),
    ...actions.map((a, i) => ({ key: `act:${a.key}`, label: a.label, group: i === 0 && labels.length > 0, testID: testID ? `${testID}-${a.key}` : undefined })),
  ];
  const slot = { width: size.hitMin, minHeight: size.hitMin, flexShrink: 0, alignItems: "center", justifyContent: "center" } as const;
  if (!items.length || ro)
    return (
      <View style={slot} accessible accessibilityLabel={shown} testID={testID}>
        <Icon name={icon} s={component.valueIcon} color={c.mut} />
      </View>
    );
  return (
    <View ref={ref} collapsable={false} style={{ flexShrink: 0 }}>
      <Press
        testID={testID}
        onPress={() => ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h }))}
        visibleHeight={size.hitMin}
        accessibilityRole="button"
        accessibilityLabel={`${menuTitle}, ${shown}`}
        accessibilityState={{ expanded: !!anchor }}
        aria-haspopup="menu"
        {...({ title: `${menuTitle}: ${shown}` } as object)}
        style={{ ...slot, flexDirection: "row", gap: spaceHalf.hair }}
      >
        <Icon name={icon} s={component.valueIcon} color={c.ink} />
        <Icon name="chevronDown" s={size.iconXs} color={c.mut} />
      </Press>
      <Menu
        visible={!!anchor}
        anchor={anchor}
        title={menuTitle}
        items={items}
        onClose={() => setAnchor(null)}
        onSelect={(k) => {
          if (k.startsWith("label:")) onPick(k.slice("label:".length) as L);
          else actions.find((a) => `act:${a.key}` === k)?.onPress();
        }}
      />
    </View>
  );
}

/**
 * Repeated values — phones, emails of a person (DS §9 А14а, spec 56 §3а.3; founder 21.11, #2350 «просто иконки… корзинка
 * удалить»): rows `[📞⌄] [value] [🗑]`, the last one ending in a compact «＋» (an `IconButton`, «Добавить телефон» for the screen reader;
 * #2954 — no line of its own; with no row at all the «＋» stands alone). The type — the value's icon with a small arrow, a menu (Мобильный · Домашний · …; then, as its own
 * group, «Сделать основным»); the word only in the menu. The value — the screen's own (`renderValue`) or a `TextField` of
 * `valueType`. «🗑» — `IconButton` bare, zone 44, `ink` («Удалить номер»; the screen offers «Вернуть», rule 5). No words where
 * the icon is clear. The model stays the screen's: the first row is the main one. Width on 390: icon 44 + field + 🗑 40 (+ «＋» 44 in the last row).
 */
export function MultiValueField<L extends string>({
  rows,
  labels,
  onChange,
  onRemove,
  onAdd,
  addLabel,
  removeLabel,
  menuTitle,
  actionsFor,
  renderValue,
  valueType = "text",
  icon,
  placeholder,
  fieldLabel,
  invalid,
  noteFor,
  autoFocusId,
  testID,
}: {
  rows: MultiValue<L>[];
  labels: { key: L; label: string }[];
  onChange: (id: string, patch: Partial<Pick<MultiValue<L>, "label" | "value">>) => void;
  /** the screen removes the row and offers «Вернуть» (rule 5) */
  onRemove: (id: string) => void;
  onAdd: () => void;
  /** «Добавить телефон» — read on the «＋» */
  addLabel: string;
  /** «Удалить номер» — read on the «🗑» */
  removeLabel: string;
  /** the type menu's title («Метка») */
  menuTitle: string;
  /** the row's own actions in its type menu (the second number and on: «Сделать основным») */
  actionsFor?: (row: MultiValue<L>, index: number) => MultiValueAction[];
  /** the value drawn by the screen (a `PhoneField`); without it — a `TextField` of `valueType` */
  renderValue?: (row: MultiValue<L>, index: number) => ReactNode;
  valueType?: FieldType;
  /** the type's icon; by default from `valueType` (`phone` → phone, `email` → mail) */
  icon?: IconKey;
  placeholder?: string;
  /** #3760 wave 1: the label inside each value's field («Телефон», «Email»; the floating label, DS §11 п.5) — the example
   *  (`placeholder`) is then not shown; the screen reader still hears the row's type («Мобильный») */
  fieldLabel?: string;
  /** #3760: the group is wrong (a required «phone or email»): the first value's own field gets the wrong frame (`TextField invalid`);
   *  the words stay under the group (`Anchored frame={false}`) */
  invalid?: boolean;
  /** a quiet line under a row (`caption mut`): «основной» under the first number when there are several */
  noteFor?: (row: MultiValue<L>, index: number) => string | undefined;
  /** #4369: the row whose field takes the keyboard when it appears («＋ Email» of a lead opens the sheet on the email) */
  autoFocusId?: string;
  /** the group; a row — `<testID>-row-<i>`, its parts `-remove` / `-label` / `-value`; the «＋» — `<testID>-add` */
  testID?: string;
}) {
  const ro = useReadOnly();
  const kind = icon ?? KIND_ICON[valueType] ?? "pencil";
  // #4358 (DS §11 п.17, design review А2): in a form block each value is a row of the block — a hairline between, the value on the
  // block's one left edge, the kind's menu on the right before «🗑»
  const inBlock = useInBlock();
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ gap: inBlock ? 0 : space[1], maxWidth: layout.formMax }}>
      {rows.map((r, i) => {
        const id = testID ? `${testID}-row-${i}` : undefined;
        const note = noteFor?.(r, i);
        const typeName = labels.find((l) => l.key === r.label)?.label ?? menuTitle;
        return (
          <View key={r.id} style={{ gap: spaceHalf.hair, ...(inBlock && i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bd, paddingTop: spaceHalf.tight } : null), ...(inBlock ? { paddingBottom: spaceHalf.tight } : null) }}>
            <View testID={id} style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
              {inBlock ? null : <KindButton row={r} icon={kind} labels={labels} actions={actionsFor?.(r, i) ?? []} menuTitle={menuTitle} onPick={(l) => onChange(r.id, { label: l })} testID={id ? `${id}-label` : undefined} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                {renderValue ? (
                  renderValue(r, i)
                ) : (
                  <TextField type={valueType} value={r.value} onChangeText={(v) => onChange(r.id, { value: v })} placeholder={placeholder} label={fieldLabel ?? typeName} float={!!fieldLabel} invalid={invalid && i === 0} autoFocus={!!autoFocusId && r.id === autoFocusId} a11yLabel={fieldLabel ? typeName : undefined} testID={id ? `${id}-value` : undefined} />
                )}
              </View>
              {/* #2954 (founder 26.11: «почему это всё в отдельной строке?»): «＋» stands in the last row, after «🗑» and a gap — no line
                  of its own; every row keeps both places, so the fields and the «🗑» stand in one column (design review). A lone empty
                  row has no «🗑»: removing it would leave a bare «＋» (crm-reviewer) */}
              {inBlock ? <KindButton row={r} icon={kind} labels={labels} actions={actionsFor?.(r, i) ?? []} menuTitle={menuTitle} onPick={(l) => onChange(r.id, { label: l })} testID={id ? `${id}-label` : undefined} /> : null}
              {ro ? null : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
                  {/* no «🗑» (a lone empty row): its place goes to the field, the «＋» stays at the right edge (design review) */}
                  {rows.length === 1 && !r.value.trim() ? null : (
                    <View style={{ width: size.hitMin, alignItems: "center" }}>
                      <IconButton bare icon="trash" label={removeLabel} onPress={() => onRemove(r.id)} testID={id ? `${id}-remove` : undefined} />
                    </View>
                  )}
                  <View style={{ width: size.hitMin, alignItems: "center" }}>
                    {i === rows.length - 1 ? <IconButton icon="plus" label={addLabel} onPress={onAdd} testID={testID ? `${testID}-add` : undefined} /> : null}
                  </View>
                </View>
              )}
            </View>
            {note ? (
              <View testID={id ? `${id}-note` : undefined} style={{ marginLeft: inBlock ? 0 : size.hitMin + space[1] }}>
                <T v="caption" tone="mut">
                  {note}
                </T>
              </View>
            ) : null}
          </View>
        );
      })}
      {ro || rows.length ? null : (
        <View style={{ width: size.hitMin, alignItems: "center" }}>
          <IconButton icon="plus" label={addLabel} onPress={onAdd} testID={testID ? `${testID}-add` : undefined} />
        </View>
      )}
    </View>
  );
}

/**
 * A row that does one thing, the whole width (DS §9 А14а; spec 56 §3а.3): «⊕ Добавить телефон / email / контакт» — `plusCircle` and
 * the words in `ink` (green is a status colour, never an action, rule 2); «Удалить контакт» — `tone="bad"`, the words in
 * `status.bad.text`, no icon (iOS Contacts' red row). The zone is 44; it is a `button`.
 */
export function ActionRow({ label, onPress, icon, tone, inGroup, hint, hintTestID, testID }: {
  label: string;
  onPress: () => void;
  icon?: IconKey;
  tone?: "bad";
  /** #3995 (DS §7.5): what the action means, `caption` `mut` under the words — on the words' left edge, not under the icon; read aloud as
   *  the button's hint. Not a second action */
  hint?: string;
  hintTestID?: string;
  /** #3065 (DS §7.5): a row of a ListGroup — the group's own side inset `space[4]` («Отключить», «Новая ссылка» — the last red row) */
  inGroup?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const color = tone === "bad" ? c.status.bad.text : c.ink;
  return (
    <Press
      testID={testID}
      onPress={onPress}
      disabled={ro}
      visibleHeight={size.hitMin}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={{ minHeight: size.hitMin, flexDirection: "row", alignItems: hint ? "flex-start" : "center", gap: space[2], ...(hint ? { paddingVertical: space[2] } : null), ...(inGroup ? { paddingHorizontal: space[4] } : null) }}
    >
      {/* #3065 (leader 27.11, design review): the icon stands on the left edge of the fields above, not centred in a 40 column */}
      {icon ? <Icon name={icon} s={component.valueIcon} color={color} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: space[1] }}>
        <T v="body" style={{ color }}>
          {label}
        </T>
        {/* #3995: the hint under the words, on their edge (the icon's width and the gap are the row's, not the caller's) */}
        {hint ? <View testID={hintTestID}><T v="caption" tone="mut">{hint}</T></View> : null}
      </View>
    </Press>
  );
}
