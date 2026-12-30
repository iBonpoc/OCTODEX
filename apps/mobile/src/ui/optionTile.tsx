import { useNestedRadius } from "./nestedRadius";
import { Platform, View } from "react-native";
import { component, radius, size, space, spaceHalf } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { fillStyle } from "./fill";
import { Icon, Press, T, type IconKey } from "./primitives";
import { useReadOnly } from "./readOnly";
import { rovingKeyDown } from "./rovingKeys";

/**
 * One tile (DS §9 А2б): an icon over a word, `optionTile.h` 76 tall, not wider than `optionTile.maxW`. A choice tile chosen —
 * the frame «Выбранное» (`selectedFrame`, #4890) + 600, no mark; not chosen — `ink` 400 (not `mut`: it would read as switched off), no fill, the field frame. The action tile (`role` button) never carries a mark.
 */
function Tile({
  label,
  icon,
  selected,
  action,
  onPress,
  testID,
  disabled,
  dense,
  low,
  picture,
}: {
  /** #5538: the drawing IS the choice — a large one (`optionTile.picture`), the tile taller (`pictureH`) */
  picture?: boolean;
  /** #5314: the low row under the tiles (44): the icon beside the word — an answer that is not one of the kinds («Решим позже») */
  low?: boolean;
  /** a row of four or more: the smaller word (#3051) */
  dense?: boolean;
  label: string;
  icon: IconKey;
  selected?: boolean;
  action?: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  const nestInner = useNestedRadius(radius.inner); // DS §6.1а (#4045): in a card or a sheet — by the outer
  const { c } = useTheme();
  const on = !!selected && !action;
  const web = Platform.OS === "web";
  const h = picture ? component.optionTile.pictureH : component.optionTile.h;
  return (
    <Press
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      visibleHeight={low ? size.hitMin : h}
      containerStyle={{ flexGrow: 1 }}
      accessibilityRole={action ? "button" : "radio"}
      accessibilityState={action ? { disabled: !!disabled } : { selected: on, disabled: !!disabled }}
      {...(!action && web ? ({ "aria-checked": on } as object) : null)}
      accessibilityLabel={label}
      style={{
        // fills its cell: every tile of a row is as tall as the tallest (a name on two lines, a larger text size) — #3051
        flexGrow: 1,
        minHeight: low ? size.hitMin : h,
        borderRadius: nestInner,
        borderWidth: component.hairline,
        borderColor: c.bdField,
        alignItems: "center",
        // pictures start on one line across the row (#5538): a two-line name must not lift its drawing over the neighbours'
        justifyContent: picture ? "flex-start" : "center",
        gap: low ? space[2] : space[1],
        ...(low ? { flexDirection: "row" as const } : null),
        // 4 at the sides: a row of four on 390 reads «Corrugated» whole (#3051)
        // the chosen frame is wider than the hairline (#4890): the padding gives the difference back, so every tile of a row stays as tall as before
        paddingHorizontal: (picture ? spaceHalf.tight : space[1]) - (on ? component.selectedBorder - component.hairline : 0),
        paddingVertical: on ? space[2] - (component.selectedBorder - component.hairline) : space[2],
        ...(on ? fillStyle(c) : { backgroundColor: "transparent" }),
      }}
    >
      {picture ? (
        <Icon name={icon} s={component.optionTile.picture} crop={component.optionTile.pictureCrop} line={component.optionTile.pictureLine} color={c.ink} />
      ) : (
        <Icon name={icon} s={size.iconMd} color={c.ink} />
      )}
      {/* a row of 4–5 (a trade module's window): `micro`, so the longest word of the supplier's chart («Corrugated») reads whole in the
          side panel's 360 too (#3051) */}
      <T v={dense ? "micro" : "caption"} w={on ? "semibold" : "regular"} style={{ color: c.ink }} center numberOfLines={2}>
        {label}
      </T>
    </Press>
  );
}

/**
 * Tiles: one of 2–3 and an action on the same object (DS §9 А2б, spec 56 §3 row 5а) — only where the guard lists it (a trade
 * module's drawing: «Наружный · Внутренний · Разъединить»). All tiles are one size; the choice is a `radiogroup` of `radio`, the action a
 * `button` outside it, `space[3]` 12 from the choice (not 8), with no mark, neither yellow nor red. A choice applies at once.
 */
export function OptionTiles<K extends string>({
  label,
  items,
  value,
  onChange,
  action,
  more,
  moreLabel,
  low,
  picture,
  testID,
}: {
  /** #5538 (DS §А2б «рисунок и есть выбор»): the kinds told apart by their drawing (a trade module's kinds) */
  picture?: boolean;
  /** #5314: an answer that is not one of the kinds («Решим позже») — a low row the whole width under the tiles, the same `radiogroup` */
  low?: { key: K; label: string; icon: IconKey };
  /** what the group is a choice of — read with it («Угол») */
  label: string;
  items: { key: K; label: string; icon: IconKey }[];
  value: K | null | undefined;
  onChange: (k: K) => void;
  /** the action tile after the choice («Разъединить») */
  action?: { label: string; icon: IconKey; onPress: () => void; testID?: string };
  /** #495 а (DS §А2б, design-review 17.12): another choice of the same group, other in kind («Rain Chain» under the four pipes) — a second
   *  row on the left, each tile the width and height of the first row's; one `radiogroup` for both rows, the arrows go through all */
  more?: { key: K; label: string; icon: IconKey }[];
  /** долги #4607 (DS §А2б): the words over the second row («Вместо downspout») — why it stands apart; none — no line */
  moreLabel?: string;
  /** each tile — `<testID>-<key>`; its mark — `<testID>-<key>-check` */
  testID?: string;
}) {
  const { c } = useTheme();
  const ro = useReadOnly();
  const n = items.length;
  const all = [...items, ...(more ?? []), ...(low ? [low] : [])];
  const maxW = component.optionTile.maxW;
  const web = Platform.OS === "web";
  // every tile the same width: the choice gets n shares plus its own gaps, the action one share (gap 12 between them); each
  // tile stops at `optionTile.maxW` and the row stays on the left (1280)
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "stretch" }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ gap: space[3], flexGrow: n, flexShrink: 1, flexBasis: space[2] * (n - 1), maxWidth: maxW * n + space[2] * (n - 1) }}
        {...(web ? ({ onKeyDown: (e: Parameters<typeof rovingKeyDown>[0]) => rovingKeyDown(e, '[role="radio"]', (i) => !ro && all[i] && onChange(all[i]!.key), "horizontal") } as object) : null)}
      >
        <View style={{ flexDirection: "row", gap: space[2] }}>
          {items.map((it) => (
            <View key={it.key} style={{ flex: 1 }}>
              <Tile picture={picture} dense={n >= 4} testID={testID ? `${testID}-${it.key}` : undefined} label={it.label} icon={it.icon} selected={it.key === value} disabled={ro} onPress={() => onChange(it.key)} />
            </View>
          ))}
        </View>
        {/* the second row (#495 а): the first row's n cells, the tiles in the first ones, the rest empty — so each is as wide */}
        {more?.length ? (
          <View style={{ gap: space[1] }}>
          {moreLabel ? <View testID={testID ? `${testID}-more-label` : undefined}><T v="caption" tone="mut">{moreLabel}</T></View> : null}
          <View testID={testID ? `${testID}-more` : undefined} style={{ flexDirection: "row", gap: space[2] }}>
            {Array.from({ length: Math.max(n, more.length) }, (_, i) => more[i]).map((it, i) => (
              <View key={it?.key ?? `empty-${i}`} style={{ flex: 1 }}>
                {it ? <Tile picture={picture} dense={n >= 4} testID={testID ? `${testID}-${it.key}` : undefined} label={it.label} icon={it.icon} selected={it.key === value} disabled={ro} onPress={() => onChange(it.key)} /> : null}
              </View>
            ))}
          </View>
          </View>
        ) : null}
        {low ? <Tile low testID={testID ? `${testID}-${low.key}` : undefined} label={low.label} icon={low.icon} selected={low.key === value} disabled={ro} onPress={() => onChange(low.key)} /> : null}
      </View>
      {action ? (
        <>
          {/* the action stands apart: the 12 gap with a hairline in its middle */}
          <View testID={testID ? `${testID}-divider` : undefined} style={{ width: component.hairline, backgroundColor: c.bd, marginHorizontal: (space[3] - component.hairline) / 2 }} />
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, maxWidth: maxW }}>
          <Tile testID={action.testID ?? (testID ? `${testID}-action` : undefined)} label={action.label} icon={action.icon} action disabled={ro} onPress={action.onPress} />
          </View>
        </>
      ) : null}
    </View>
  );
}
