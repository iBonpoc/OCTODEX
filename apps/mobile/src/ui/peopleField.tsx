import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { ChoiceList, type ChoiceItem } from "./choiceList";
import { Avatar, Button, TextField } from "./controls";
import { Menu, Sheet, useSheetEscape, type MenuItem } from "./overlays";
import { iconAsAvatar } from "./choiceRowRule";
import { initialsOf, peopleMode, peopleRows, peopleSummary } from "./peopleFieldRule";
import { Icon, T, type IconKey } from "./primitives";
import { SelectField } from "./selectField";

/** an Esc this soon after the field emptied itself is the one that emptied it (the browser clears a search field on Esc) */
const ESC_AFTER_CLEAR_MS = 400;
/** the key of the «Не назначать» row (a person's key never starts with «~») */
export const NOBODY = "~nobody";

export interface PersonItem<K extends string> {
  key: K;
  name: string;
  /** the avatar's letters; default — the first letters of the first two words */
  initials?: string;
  /** the load under the name («2 выезда · 1 задача»), the trade, «Подрядчик» */
  subtitle?: string;
}

type One<K extends string> = { multiple?: false; value: K | null | undefined; onChange: (k: K | null) => void };
type Many<K extends string> = { multiple: true; value: K[]; onChange: (keys: K[]) => void };

type PickerProps<K extends string> = {
  /** what is chosen («Кто», «Кому назначить») — the list and its search are read with it */
  label: string;
  people: PersonItem<K>[];
  /** the «Не назначать» row's words: the row stands first, `minusCircle` at the avatar's size; its value is `null` */
  none?: string;
  /** #3940: the «none» row's icon when it is not «Не назначать» — «Вся компания» (`users`) in the event form; default `minusCircle` */
  noneIcon?: IconKey;
  /** «я»: second, after «Не назначать», with «Вы» under the name */
  me?: K;
  /** the search on top (the field gives it from `select.searchFrom` 13 people) */
  search?: boolean;
  /** one: the tap also closes the sheet the list is in (its only question — «Кому назначить» in the Plan, #3349) */
  closeOnPick?: boolean;
  testID?: string;
} & (One<K> | Many<K>);

/**
 * `PeoplePicker` — the people as a `ChoiceList` (DS §9 А3, §9в): avatar 32, the name, the load `mut` under it, the thin check
 * `ink` on the right; «Не назначать» first, «я» second; the search on top for a big team (#3440) — by a part of the name, the
 * initials, the words' starts. Inside a sheet: the field's own sheet, or a sheet of its own (`AssignSheet` of the Plan: a tap
 * chooses and closes, no «Сохранить» — #3349). Esc first clears the search, then the sheet closes.
 */
export function PeoplePicker<K extends string>(props: PickerProps<K>) {
  const { label, people, none, me, search, closeOnPick, testID } = props;
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const qNow = useRef(q);
  qNow.current = q;
  const clearedAt = useRef(0);
  const change = (v: string) => {
    if (!v && qNow.current) clearedAt.current = Date.now();
    setQ(v);
  };
  useSheetEscape(search ? () => (qNow.current ? (change(""), true) : Date.now() - clearedAt.current < ESC_AFTER_CLEAR_MS) : null);
  const rows = peopleRows(people, { query: search ? q : "", me, none: !!none });
  const items: ChoiceItem<K>[] = rows.map((r) =>
    r.none
      ? { key: NOBODY as K, title: none!, icon: props.noneIcon ?? "minusCircle", iconLarge: true }
      : {
          key: r.person.key,
          title: r.person.name,
          subtitle: r.person.key === me ? [t("ui.people.me"), r.person.subtitle].filter(Boolean).join(" · ") : r.person.subtitle,
          avatar: r.person.initials ?? initialsOf(r.person.name),
        },
  );
  return (
    <View testID={testID} style={{ gap: space[3] }}>
      {search ? (
        <View testID={testID ? `${testID}-search` : undefined} accessibilityRole="search">
          <TextField type="search" icon="search" value={q} onChangeText={change} placeholder={t("ui.people.search")} label={`${label}: ${t("ui.people.search")}`} />
        </View>
      ) : null}
      {items.length === 0 ? (
        <View testID={testID ? `${testID}-empty` : undefined} accessibilityLiveRegion="polite">
          <T v="body" tone="mut">
            {t("ui.people.empty", { q: q.trim() })}
          </T>
        </View>
      ) : props.multiple ? (
        <ChoiceList multiple testID={testID ? `${testID}-list` : undefined} label={label} items={items} value={props.value} onChange={props.onChange} />
      ) : (
        <ChoiceList
          testID={testID ? `${testID}-list` : undefined}
          label={label}
          items={items}
          value={props.value ?? (none ? (NOBODY as K) : null)}
          onChange={(k) => props.onChange(k === NOBODY ? null : k)}
          closeOnPick={closeOnPick}
        />
      )}
    </View>
  );
}

/**
 * `PeopleField` — one shared field for choosing people (DS §9 А3, А4, Б0 rows 4–5; #3440, #3349): «Кто» in a task, the
 * people of a visit, «Кому назначить». The field: the label, the chosen person with an avatar (several — «Ivan, Emily +1»).
 * HOW it opens is decided by the count (`peopleFieldRule.ts`): a small team — a menu at the field with avatars (all its rows,
 * «Не назначать» too, up to 6, seen whole; «⌄»); more — a sheet-list (`PeoplePicker`, «›»); from 13 people — the search on top.
 * One person: a tap chooses and closes. Several: always the sheet, a tap adds or takes away, «Готово · N» applies, ✕ leaves it
 * as it was. The default («я» or the last chosen) is the caller's: it gives `value`.
 */
export function PeopleField<K extends string>(
  props: {
    label: string;
    people: PersonItem<K>[];
    none?: string;
    /** the «none» row's icon (default `minusCircle`): «Вся компания» — `users` (#3940) */
    noneIcon?: IconKey;
    me?: K;
    /** shown while nobody is chosen and there is no «Не назначать» (default «Выберите») */
    placeholder?: string;
    /** the label over the field (a row of fields, DS §9б.2) */
    labelOnBorder?: boolean;
    disabled?: boolean;
    testID?: string;
  } & (One<K> | Many<K>),
) {
  const { label, people, none, me, placeholder, labelOnBorder, disabled, testID } = props;
  const { c } = useTheme();
  const { t } = useI18n();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<K[]>([]);
  const mode = peopleMode({ people: people.length, none: !!none, multiple: props.multiple });
  const byKey = (k: K) => people.find((p) => p.key === k);
  const chosen = props.multiple ? props.value.map(byKey).filter((p): p is PersonItem<K> => !!p) : props.value ? [byKey(props.value)].filter((p): p is PersonItem<K> => !!p) : [];
  const sum = peopleSummary(chosen.map((p) => p.name));
  const shown = chosen.length ? sum.names : (none ?? placeholder ?? t("ui.select.choose"));
  // «+N» is its own word after the names: the names give way («…»), the count is never cut (#3539 review)
  const more = sum.more ? t("ui.people.more", { n: sum.more }) : undefined;
  const first = chosen[0];
  // web: the focus goes back to the field when the sheet closes (DS А3), as the menu does by itself
  const opener = useRef<Element | null>(null);
  const openSheet = () => {
    if (Platform.OS === "web" && typeof document !== "undefined") opener.current = document.activeElement;
    if (props.multiple) setDraft(props.value);
    setSheet(true);
  };
  const closeSheet = () => {
    setSheet(false);
    const el = opener.current as HTMLElement | null;
    opener.current = null;
    if (Platform.OS === "web" && el && typeof el.focus === "function") requestAnimationFrame(() => el.isConnected && el.focus());
  };
  const open = () => (mode === "menu" ? ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAnchor({ x, y, w, h })) : openSheet());
  const ordered = peopleRows(people, { me, none: !!none });
  // the field 44 holds the small avatar 28; a menu row — the avatar 32 of the sheet's list (`choiceRow.avatar`)
  const avatar = (p: PersonItem<K>, s: number = component.avatar.sm) => <Avatar initials={p.initials ?? initialsOf(p.name)} s={s} />;
  const A = component.choiceRow.avatar;
  const menu: MenuItem<K>[] = ordered.map((r) =>
    r.none
      ? {
          key: NOBODY as K,
          label: none!,
          selected: !props.multiple && !props.value,
          // the circle as wide as an avatar (as in the sheet's list): the icon overflows only its box's empty corners
          lead: (
            <View style={{ width: A, alignItems: "center" }}>
              <Icon name={props.noneIcon ?? "minusCircle"} s={iconAsAvatar(A)} color={c.mut} />
            </View>
          ),
          testID: testID ? `${testID}-${NOBODY}` : undefined,
        }
      : {
          key: r.person.key,
          label: r.person.key === me ? `${r.person.name} · ${t("ui.people.me")}` : r.person.name,
          selected: !props.multiple && props.value === r.person.key,
          lead: avatar(r.person, A),
          testID: testID ? `${testID}-${r.person.key}` : undefined,
        },
  );
  const changed = props.multiple && (draft.length !== props.value.length || draft.some((k) => !props.value.includes(k)));
  const apply = () => {
    if (props.multiple) props.onChange(draft);
    closeSheet();
  };
  return (
    <View>
      {/* the field is the one form field (`SelectField`): the avatar before the value; the arrow says what opens (DS §9б.2) —
          «⌄» the menu at the field, «›» the list */}
      <SelectField
        testID={testID}
        label={label}
        labelOnBorder={labelOnBorder}
        // nobody chosen and no «Не назначать»: the field is empty — its «Выберите» is not a value (`ph`)
        value={chosen.length || none ? "v" : null}
        items={chosen.length || none ? [{ key: "v", label: shown }] : []}
        placeholder={shown}
        onChange={() => {}}
        onOpen={open}
        opens={mode === "menu" ? "menu" : "list"}
        expanded={!!anchor || sheet}
        lead={first ? avatar(first) : undefined}
        more={more}
        disabled={disabled}
        rowRef={(n: React.ComponentRef<typeof View> | null) => {
          ref.current = n;
        }}
      />
      {mode === "menu" && !props.multiple ? (
        <Menu
          visible={!!anchor}
          anchor={anchor}
          items={menu}
          onSelect={(k) => props.onChange(k === NOBODY ? null : k)}
          onClose={() => setAnchor(null)}
          a11yLabel={label}
          fit
        />
      ) : (
        <Sheet
          visible={sheet}
          onClose={closeSheet}
          title={label}
          height={mode === "search" ? "large" : "fit"}
          dirty={changed}
          onSave={apply}
          footer={
            props.multiple ? <Button testID={testID ? `${testID}-done` : undefined} variant="secondary" size="bar" full label={t("ui.people.done", { n: draft.length })} onPress={apply} /> : undefined
          }
        >
          {props.multiple ? (
            <PeoplePicker multiple testID={testID ? `${testID}-picker` : undefined} label={label} people={people} me={me} search={mode === "search"} value={draft} onChange={setDraft} />
          ) : (
            <PeoplePicker
              testID={testID ? `${testID}-picker` : undefined}
              label={label}
              people={people}
              none={none}
              noneIcon={props.noneIcon}
              me={me}
              search={mode === "search"}
              value={props.value}
              onChange={props.onChange}
              closeOnPick
            />
          )}
        </Sheet>
      )}
    </View>
  );
}
