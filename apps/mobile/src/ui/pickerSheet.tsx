import { useMemo, useRef, useState } from "react";
import { pickMatches } from "./pickerMatch";
import { Image, View, type ImageSourcePropType } from "react-native";
import { useTheme } from "@/theme/ThemeProvider";
import { useI18n } from "@/i18n";
import { CheckMark } from "./checkMark";
import { Button, TextField } from "./controls";
import { chosenBleed } from "./fill";
import { Sheet } from "./overlays";
import { Icon, T, type IconKey } from "./primitives";
import { Card, ListRow } from "./surfaces";
import { component, radius, size, space } from "@octo/design-tokens";

/** an Esc this soon after the field emptied itself is the one that emptied it (the browser clears a search field on Esc) */
const ESC_AFTER_CLEAR_MS = 400;

/** what stands at the start of a row (DS §9б.6): a picture of the part, a colour's sample (only `ColorField`, rule 2, 3rd exception),
 *  «no colour» (a struck-through ring), or an icon */
export type Leading = { image: ImageSourcePropType } | { swatch: string } | { none: true } | { icon: IconKey } | { /** #5314: a quiet icon the size of a sample, no tile («Решим позже» — `clock`); does not make the list a picture list */ mark: IconKey };

export interface PickerItem<K extends string> {
  key: K;
  label: string;
  /** a line under the name (an address, a price) — `mut` */
  subtitle?: string;
  leading?: Leading;
  /** «Ничего», «As the other part», «Unpainted»: their own group over the list (DS §9б.5) */
  top?: boolean;
  /** «Своя…» — a value the person types in a field under the row: last, its own group after a line, the `pencil` (DS §9б.2, #3780) */
  own?: boolean;
  /** #3247 (DS А3 «Недавние / Все»): one of the recent — its own group «Недавние» over «Все» */
  recent?: boolean;
  /** read by the search, not shown (a phone, a company): from 3 digits the phone's digits match, any part */
  match?: string;
  /** #5511: what the search found him by when it is not in the row (one of a client's many addresses) — the line under the name while it is typed */
  foundBy?: (q: string) => string | undefined;
}

/** #3247 (DS А3 «создание из поиска»): an action row over the list — always shown, the search does not hide it; `queryLabel` —
 *  its words once something is typed («Новый клиент „Смит“») */
export interface PickerAction {
  key: string;
  label: string;
  icon: IconKey;
  queryLabel?: (q: string) => string;
  testID?: string;
}

/** the start of a row or of a field: the picture 40, the sample 24 (18 in a field) with a `mut` ring, the struck ring, an icon */
export function LeadingMark({ leading, inField }: { leading: Leading; inField?: boolean }) {
  const { c } = useTheme();
  const d = inField ? component.select.swatchField : component.select.swatchRow;
  if ("image" in leading) return <Image source={leading.image} style={{ width: component.select.thumb, height: component.select.thumb, borderRadius: radius.tip }} accessibilityIgnoresInvertColors />;
  // an icon in place of the part's picture (no photo yet): the same tile 40 (DS §9б.5)
  if ("icon" in leading)
    return (
      <View style={{ width: component.select.thumb, height: component.select.thumb, borderRadius: radius.inner, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center" }}>
        <Icon name={leading.icon} s={size.iconSm} color={c.mut} />
      </View>
    );
  if ("mark" in leading)
    return (
      <View style={{ width: d, height: d, alignItems: "center", justifyContent: "center" }}>
        <Icon name={leading.mark} s={inField ? size.iconSm : size.iconMd} color={c.mut} />
      </View>
    );
  const ring = { width: d, height: d, borderRadius: radius.round.dot, borderWidth: component.selectedBorder, borderColor: c.mut } as const;
  if ("swatch" in leading) return <View testID="swatch" style={{ ...ring, backgroundColor: leading.swatch }} />;
  return (
    <View style={{ ...ring, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <View style={{ width: d * 1.2, height: component.selectedBorder, backgroundColor: c.mut, transform: [{ rotate: "-45deg" }] }} />
    </View>
  );
}

/**
 * A long list with search (DS А3, #1164): a `large` sheet, the search first in the body, a row per item with `check`
 * at the chosen one, «Ничего не нашлось» when the search finds nothing. The list is the sheet's own scroll (no nested
 * ScrollView), so the swipe down and the keyboard keep working. `SelectField` opens it for more than 12 items.
 */
export function PickerSheet<K extends string>({
  visible,
  title,
  items,
  value,
  onSelect,
  onClose,
  onExited,
  testID = "picker-sheet",
  search = true,
  actions,
  onAction,
  many,
}: {
  visible: boolean;
  title: string;
  items: PickerItem<K>[];
  value: K | null | undefined;
  onSelect: (k: K) => void;
  onClose: () => void;
  /** the sheet is gone (what the pick opens next — a row, a field — takes its focus only now, DS Б1) */
  onExited?: () => void;
  testID?: string;
  /** people and objects always have the search (А3); a value list from a field — from `select.searchFrom` items (§9б.5) */
  search?: boolean;
  /** #3247: rows of actions over the list («⊕ Новый клиент», «Без клиента — черновик»); the sheet closes, then `onAction(key, typed)` */
  actions?: PickerAction[];
  onAction?: (key: string, typed: string) => void;
  /** #4590 (DS А3 «Несколько объектов»): a tap still picks ONE and closes (one press, the common way — the lead on #4616); the quiet
   *  «Выбрать несколько» under the search (`start`) turns marking on: then a tap marks or unmarks (`check` at the right) and the
   *  footer «Добавить · N» (`label(n)`) applies all of them; `hint` stands under the search while marking */
  many?: { label: (n: number) => string; onApply: (keys: K[]) => void; start: string; hint?: string };
}) {
  const { c } = useTheme();
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [marked, setMarked] = useState<K[]>([]);
  const [picking, setPicking] = useState(false);
  const qNow = useRef(q);
  qNow.current = q;
  // a search field clears itself on Esc in the browser, before the key reaches the sheet: that press is still the first
  const clearedAt = useRef(0);
  const change = (v: string) => {
    if (!v && qNow.current) clearedAt.current = Date.now();
    setQ(v);
  };
  const found = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? items.filter((i) => pickMatches(`${i.label} ${i.subtitle ?? ""} ${i.match ?? ""}`, q)) : items;
  }, [items, q]);
  const close = () => {
    setQ("");
    setMarked([]);
    setPicking(false);
    onClose();
  };
  const apply = () => {
    const keys = marked;
    setQ("");
    setMarked([]);
    setPicking(false);
    many?.onApply(keys);
    onClose();
  };
  return (
    // Esc: the first press clears the search, the second closes (DS А3)
    <Sheet
      visible={visible}
      onClose={close}
      onExited={onExited}
      title={title}
      height="large"
      // marked ones are changes: ✕, a swipe or Esc ask «Сохранить изменения?» first (DS Б1, as «Несколько» of people; design review)
      dirty={!!many && marked.length > 0}
      onSave={apply}
      footer={many && marked.length ? <Button testID={`${testID}-apply`} variant="secondary" size="bar" full label={many.label(marked.length)} onPress={apply} /> : undefined}
      // DS А3: the search is pinned under the header — the list scrolls under it
      sticky={
        search ? (
          <View testID={`${testID}-search`} accessibilityRole="search">
            <TextField type="search" icon="search" value={q} onChangeText={change} placeholder={t("ui.picker.search")} label={t("ui.picker.search")} />
            {many && !picking ? (
              <View testID={`${testID}-many`} style={{ paddingTop: space[1], alignItems: "flex-start" }}>
                <Button label={many.start} icon="check" variant="ghost" size="sm" onPress={() => setPicking(true)} />
              </View>
            ) : many?.hint ? (
              <View testID={`${testID}-hint`} style={{ paddingTop: space[1] }}>
                <T v="caption" tone="mut">{many.hint}</T>
              </View>
            ) : null}
          </View>
        ) : undefined
      }
      onEscape={() => (qNow.current ? (change(""), true) : Date.now() - clearedAt.current < ESC_AFTER_CLEAR_MS)}>
      <View testID={testID} style={{ gap: space[2] }}>
        {actions?.length ? (
          <Card>
            {actions.map((a, n) => (
              <View key={a.key} testID={a.testID ?? `${testID}-action-${a.key}`}>
                {n > 0 ? <View style={{ height: component.hairline, backgroundColor: c.bd }} /> : null}
                <ListRow
                  title={q.trim() && a.queryLabel ? a.queryLabel(q.trim()) : a.label}
                  left={<LeadingMark leading={{ icon: a.icon }} />}
                  chevron={false}
                  minHeight={component.rowOption}
                  onPress={() => {
                    const typed = q.trim();
                    setQ("");
                    onClose();
                    onAction?.(a.key, typed);
                  }}
                />
              </View>
            ))}
          </Card>
        ) : null}
        {found.length === 0 ? (
          <View testID={`${testID}-empty`} accessibilityLiveRegion="polite">
            <T v="body" tone="mut">
              {t("ui.picker.empty", { q: q.trim() })}
            </T>
          </View>
        ) : (
          <>
            {[
              { rows: found.filter((i) => i.top) },
              // #3247 (DS А3): «Недавние» over «Все» — titled only when there are recent ones
              { rows: found.filter((i) => !i.top && i.recent), title: t("ui.picker.recent") },
              { rows: found.filter((i) => !i.top && !i.recent), title: found.some((i) => !i.top && i.recent) ? t("ui.picker.all") : undefined },
            ].map(({ rows: group, title: gt }, g) =>
              group.length ? (
                <View key={g} style={{ gap: space[1] }}>
                {gt ? <T v="caption" tone="mut">{gt}</T> : null}
                <Card>
                  {group.map((i, n) => (
                    <View key={i.key} testID={`${testID}-${i.key}`}>
                      {n > 0 ? <View style={{ height: component.hairline, backgroundColor: c.bd }} /> : null}
                      <View style={chosenBleed(c, many && picking ? marked.includes(i.key) : i.key === value)}>
                        <ListRow
                          title={i.label}
                          subtitle={(q.trim() && i.foundBy?.(q)) || i.subtitle}
                          left={i.leading ? <LeadingMark leading={i.leading} /> : undefined}
                          selected={many && picking ? marked.includes(i.key) : i.key === value}
                          chevron={false}
                          minHeight={component.rowOption - 2 * component.selectedBorder}
                          lines={2}
                          right={(many && picking ? marked.includes(i.key) : i.key === value) ? <CheckMark /> : undefined}
                          onPress={() => {
                            if (many && picking) return setMarked((m) => (m.includes(i.key) ? m.filter((x) => x !== i.key) : [...m, i.key]));
                            setQ("");
                            onSelect(i.key);
                            onClose();
                          }}
                        />
                      </View>
                    </View>
                  ))}
                </Card>
                </View>
              ) : null,
            )}
          </>
        )}
      </View>
    </Sheet>
  );
}
