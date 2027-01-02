import { Children, isValidElement, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { Button, IconButton } from "./controls";
import { useTheme } from "@/theme/ThemeProvider";
import { Menu, type MenuItem } from "./overlays";
import { Icon, Press, T, type IconKey } from "./primitives";
import type { IconAction } from "./templates/types";
import { buttonPairLayout, fieldRowLayout, halvesLayout, keptPairLayout, pairOrder, pairShell, pairLabels } from "./pairLayout";
import { RowView } from "./surfaces";
import { InRowCtx } from "./inRow";
import { useFontScale } from "./fontScale";

type ButtonProps = ComponentProps<typeof Button>;

/** rule 3 (#4669, #4804, DS §7.1): a MAIN button (`primary`, also the idle one) is seen 44 — `component.mainBar`; a lone secondary or a pair of
 *  two secondaries keeps 40 / 36. What stands in a row with such a main one (the second, the square, the menu's round) is 44 too — one height in a row */
const isMain = (b: ButtonProps) => b.variant === undefined || b.variant === "primary";

/**
 * Two buttons of a form, a sheet or a card (DS §7.3 «Порядок в паре», §7.4; founder 21.11.2026, #2350: «две кнопки в ряд»): in a row
 * `space[2]` apart when both labels fit (`buttonPairLayout`): the `second` (the cell `surf2`, yellow words) on the LEFT, the filled
 * `main` on the RIGHT — as ActionBar and HIG «Alerts» (#3647, `pairOrder`) — and, with `icon`, a round icon 40 at the row's end
 * («☎», «✎»). A long label or a narrow screen — the column, `main` on top (the icon then at the end of the second's row). One button
 * (no `second`) — the whole width. The screen does not choose: the rule is here.
 */
export function ButtonPair({ main, second: secondProp, first, icon, equal = false, fill = false, layoutLabels, keepRow = false, halves: always = false, testID, ids }: { main: ButtonProps; second?: ButtonProps | null | false; icon?: IconAction | null;
  /** #5374 (founder 25.12, DS §7.3): a THIRD way of one choice, left of the second — «Звонок · Письмо · SMS». Always one row of equal
   *  shares (as `keepRow`); where the words do not fit a third — no icons. With no `second` it takes the second's place */
  first?: ButtonProps | null | false;
  /** the whole width on any width — halves (or the column when the labels do not fit them), never «by words» from 560 (DS §12.13.0
   *  п.4 «парой во всю ширину», #4020: the object's summary) */
  fill?: boolean;
  /** more labels the pair is laid out by (halves or a column), as if they stood in it: a pair whose second changes with the place
   *  (the estimate's «Подписать здесь» → «Смета» on «Подпись на месте», #4015 PR 5) keeps one layout, so nothing under it moves */
  layoutLabels?: string[];
  /** #5372 (founder 25.12, DS §7.3): never a column, both one height — `keptPairLayout`. Where the words do not fit a half: two
   *  lines, no icons, nothing cut down to 320. For the signed document's buttons */
  keepRow?: boolean;
  /** #5562 (founder 31.12, DS Б9): a `Banner`'s words — two equal halves across the whole width on every width, a column at a
   *  bigger text (`halvesLayout`); both keep the usual height, a label longer than its half takes two lines */
  halves?: boolean;
  /** two equal ones, no preferred (two «secondary», an outline main): the reading order stays (pairOrder, DS §7.4). Said by the place,
   *  not guessed from the variants (#3780, code-review #3666: a NowCard with an outline main would flip) */
  equal?: boolean;
  testID?: string; /** the testIDs of each button's place (the tests find a button inside its place) */ ids?: { main?: string; second?: string } }) {
  const [w, setW] = useState(0);
  // by words (a wide column): both as wide as the wider one (founder 01.01.2027, #5151) — measured, per set of words
  const [widest, setWidest] = useState<{ of: string; w: number }>({ of: "", w: 0 });
  const second = secondProp || first;
  const third = secondProp && first ? first : null;
  const both = second ? [main, second, ...(third ? [third] : [])] : [main];
  // the round icon takes its 40 and a gap out of the row first
  const big = isMain(main);   // the main one is 44; in a row its neighbours are 44 too, in a column the second stays 40
  const reserve = icon ? (big ? component.mainBar : component.roundButton.header) + space[2] : 0;
  const labels = pairLabels(both.map((b) => ({ label: b.label, icon: !!b.icon })), layoutLabels);
  const room = w ? w - reserve : w;
  const scale = useFontScale();
  // two buttons never stand one over another — only with a large system text (founder 31.12, #5562); words that do not fit a half
  // take two lines (`keptPairLayout`); `keepRow` and three ways — a row even then
  const kept = second && (keepRow || third || scale < component.buttonRow.twoRowsFromScale) ? keptPairLayout(labels, room) : null;
  const equalHalves = always && second ? halvesLayout(labels, room, scale) : null;
  const layoutBy = equalHalves ?? (fill && kept === "words" ? "row" : kept);
  const how = layoutBy ? (layoutBy === "wrap" ? "row" : layoutBy) : buttonPairLayout(labels, room, { fill });
  // keepRow in halves: both buttons take the row's height; wrapped — the words need the whole half: no icons, the small side padding
  const wrap = layoutBy === "wrap";
  // `halves`: only words in two lines make the two grow — a fitting pair keeps the height of a lone button
  const stretch = how === "row" && (!!kept || wrap);
  const half = stretch
    ? { size: "bar" as const, grow: true, style: { flexGrow: 1, ...(wrap ? { paddingHorizontal: space[2] } : null) }, ...(wrap ? { icon: undefined } : null) }
    : equalHalves === "row" ? { style: { paddingHorizontal: space[2] } } : null;
  // the web knows the width before the first paint: measured there, the pair is never hidden (and a press never waits for it)
  const box = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || w) return;
    const width = (box.current as unknown as { getBoundingClientRect?: () => { width: number } } | null)?.getBoundingClientRect?.().width;
    if (width) setW(width);
  }, [w]);
  const shell = pairShell(w);
  // the strip under the summary stands still between the sections (#2363): a row keeps the place of a main one (44) even when this section has only a quiet 40
  const square = icon ? <IconButton icon={icon.icon} glyph={icon.glyph} label={icon.a11y} onPress={icon.onPress} testID={icon.testID} size={big && !(how === "column" && second) ? "bar" : undefined} /> : null;
  // #3647 (DS §7.3, §7.4): in a row the second on the LEFT, the main on the RIGHT, the square at the end (`pairOrder`)
  const mainFirst = pairOrder(how, equal && !!second)[0] === "main";
  const words = labels.map((l) => l.label).join("|");
  const cell = {
    onLayout: (e: { nativeEvent: { layout: { width: number } } }) => {
      const now = Math.ceil(e.nativeEvent.layout.width);
      setWidest((x) => (x.of !== words ? { of: words, w: now } : now > x.w ? { of: words, w: now } : x));
    },
    style: widest.of === words ? { minWidth: widest.w } : null,
  };
  const byWords = {
    main: (
      <View testID={ids?.main} {...cell}>
        <Button size={big ? "bar" : undefined} {...main} full />
      </View>
    ),
    second: second ? (
      <View testID={ids?.second} {...cell}>
        <Button size={big ? "bar" : undefined} {...second} variant={second.variant ?? "secondary"} full />
      </View>
    ) : null,
    third: third ? (
      <View {...cell}>
        <Button size={big ? "bar" : undefined} {...third} variant={third.variant ?? "secondary"} full />
      </View>
    ) : null,
  };
  const halves = {
    main: (
      <View testID={ids?.main} style={{ flex: 1, minWidth: 0 }}>
        <Button size={big ? "bar" : undefined} {...main} {...half} style={[main.style, half?.style]} full />
      </View>
    ),
    second: second ? (
      <View testID={ids?.second} style={{ flex: 1, minWidth: 0 }}>
        <Button size={big ? "bar" : undefined} {...second} variant={second.variant ?? "secondary"} {...half} style={[second.style, half?.style]} full />
      </View>
    ) : null,
    third: third ? (
      <View style={{ flex: 1, minWidth: 0 }}>
        <Button size={big ? "bar" : undefined} {...third} variant={third.variant ?? "secondary"} {...half} full />
      </View>
    ) : null,
  };
  return (
    // #3151: not shown, not pressable and hidden from VoiceOver/TalkBack until measured (pairShell) — the layout may jump to «words» right after the first measure
    <View ref={box} testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} pointerEvents={shell.pointerEvents} accessibilityElementsHidden={shell.hidden} importantForAccessibility={shell.hidden ? "no-hide-descendants" : "auto"} style={{ flexDirection: how === "column" ? "column" : "row", alignItems: how === "column" || stretch ? "stretch" : "center", gap: space[2], opacity: shell.opacity, ...(fill && how !== "column" ? { minHeight: component.mainBar } : null) }}>
      {how === "words" ? (
        <>
          {byWords.third}
          {mainFirst ? byWords.main : byWords.second}
          {mainFirst ? byWords.second : byWords.main}
          {square}
        </>
      ) : how === "row" && second ? (
        <>
          {halves.third}
          {mainFirst ? halves.main : halves.second}
          {mainFirst ? halves.second : halves.main}
          {square}
        </>
      ) : (
        <>
          {icon && !second ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Button size={big ? "bar" : undefined} {...main} full />
              </View>
              {square}
            </View>
          ) : (
            <View testID={ids?.main}>
              <Button size={big ? "bar" : undefined} {...main} full />
            </View>
          )}
          {/* the square at the end of the last row, not a line of its own (DS §7.4, #3780: «✎ отдельной строкой — в конец ряда») */}
          {second ? (
            <View style={square ? { flexDirection: "row", alignItems: "center", gap: space[2] } : undefined}>
              <View testID={ids?.second} style={square ? { flex: 1, minWidth: 0 } : undefined}>
                <Button {...second} variant={second.variant ?? "secondary"} full />
              </View>
              {square}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/**
 * One button and its round 40 with a Menu (#2387, founder 21.11 С4: «одна „＋ Позиция“… с каким-то удобным доступом»): the button
 * does the common thing in one press (a new line — many new lines go fast), the round beside it opens the other ways (the catalog,
 * a template, a section, an option) as a Menu at itself. The button takes the row, the round its 40 at the end, `space[2]` apart.
 */
export function ButtonMenu({ main, menu, testID, ids }: {
  main: ButtonProps;
  menu: { icon: IconKey; a11y: string; items: MenuItem<string>[]; onSelect: (k: string) => void; testID?: string };
  testID?: string;
  ids?: { main?: string };
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
      <View testID={ids?.main} style={{ flex: 1, minWidth: 0 }}>
        <Button size={isMain(main) ? "bar" : undefined} {...main} full />
      </View>
      {menu.items.length ? (
        <View ref={ref} collapsable={false} testID={menu.testID}>
          <IconButton size={isMain(main) ? "bar" : undefined} icon={menu.icon} label={menu.a11y} onPress={() => ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => setAt({ x, y, w, h }))} />
          <Menu visible={!!at} anchor={at} items={menu.items} onSelect={menu.onSelect} onClose={() => setAt(null)} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * A pair of fields side by side (DS §9, #2350: «селекторы… дата, время… горизонтально в ряд, если помещаются»): a date and a time,
 * «с — по», a quantity and a unit. In a row of equal shares `space[2]` apart while the width holds each at `pair.fieldMin`
 * (`fieldRowLayout`), else the usual column of a form. Fields inside take the row's width (`flex: 1`, as in `RowView`).
 */
export function FieldRow({ children, testID }: { children: ReactNode; testID?: string }) {
  const [w, setW] = useState(0);
  const items = Children.toArray(children).filter((c) => isValidElement(c));
  const how = fieldRowLayout(w, items.length, useFontScale());
  if (how === "column")
    return (
      <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ gap: space[3] }}>
        {items}
      </View>
    );
  return (
    <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <RowView style={{ alignItems: "flex-start", gap: space[2] }}>
        <InRowCtx.Provider value={false}>
          {/* fields only: they stand level by their tops, no room below for a neighbour (`InRowCtx`) */}
          {items.map((c, i) => (
            // the e2e reads the frames of a row by these cells: level (#5481, e2e/fieldRows.cjs)
            <View key={i} testID="field-cell" style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
              {c}
            </View>
          ))}
        </InRowCtx.Provider>
      </RowView>
    </View>
  );
}

/**
 * Three or four quiet ways of one place in ONE row of tiles (#4892, founder 20.12 on #4833 «Б», look by the lead 20.12: «значок над
 * словом»): the icon 22 on top, the word 12/600 under it, `surf2` (no yellow, no tint), `radius.button`, the visible height
 * `component.buttonRow.h`, the touch zone ≥ 44 (`Press`); the same on 390 / 820 / 1280 — the icon fits because it stands above the word.
 * A bigger system text (≥ `twoRowsFromScale`) on a narrow row: two rows of two, never «…» (DS §4.3). Not a `Button`: no label beside an icon.
 */
export function ButtonRow({ items, testID }: { items: { props: ButtonProps; id?: string }[]; testID?: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const scale = useFontScale();
  const rows = w > 0 && w < component.buttonRow.narrow && scale >= component.buttonRow.twoRowsFromScale && items.length > 2 ? [items.slice(0, 2), items.slice(2)] : [items];
  return (
    <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ gap: space[2], alignSelf: "stretch" }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: space[2] }}>
          {row.map((it, i) => (
            // the id stands on the cell and the tile is its button inside — as every `Button` in a `ButtonPair` (tests find a button inside its place)
            <View key={it.id ?? i} testID={it.id} style={{ flex: 1, minWidth: 0 }}>
            <Press
              onPress={it.props.onPress}
              disabled={it.props.disabled}
              visibleHeight={component.buttonRow.h}
              accessibilityRole="button"
              accessibilityLabel={it.props.accessibilityLabel ?? it.props.label}
              style={{ minHeight: component.buttonRow.h, borderRadius: radius.button, backgroundColor: c.surf2, alignItems: "center", justifyContent: "center", gap: space[1], paddingHorizontal: space[1], paddingVertical: space[2] }}
            >
              {it.props.icon ? <Icon name={it.props.icon} s={component.button.glyph} color={c.ink} /> : null}
              <T v="micro" w="semibold" center numberOfLines={2} style={{ color: c.ink }}>
                {it.props.label}
              </T>
            </Press>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
