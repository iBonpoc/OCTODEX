import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { component, space } from "@octo/design-tokens";
import { ReadOnly } from "./controls";
import { useFontScale } from "./fontScale";
import { modeFieldScale, modeRowShape } from "./modeRowLayout";
import { ModePick, modePickW } from "./pctUsdField";
import { T } from "./primitives";
import { ToggleRow } from "./toggleRow";

/**
 * A totals row of a group (DS §8.7а): the word, what the value is counted in, the value field right in the row and the sum on the right —
 * no sheet. Two ways («%» and «$») — two squares (`ModePick`), and the field always stands: empty or 0 is «none», the sum «—» (#5571, the
 * founder's prototype: no «off» between them). One way (the tax, «%») — a switch, the field only while it is on. Where the row is narrow:
 * still one line; only a large font that leaves no room puts «word · sum» first and the rest under it. `note` — a line under the row.
 * `locked` — read only (a signed estimate).
 */
export function ModeRow<K extends string, O extends string>({
  title,
  modes,
  mode,
  off,
  onMode,
  field,
  sum,
  note,
  locked,
  testID,
}: {
  title: string;
  /** the ways to count, without «off» */
  modes: { key: K; label: string }[];
  mode: K | O;
  /** the value of `mode` when there is none */
  off: O;
  /** two ways: another one is picked while a value stands; one way: switched on (its key) or off (`off`) */
  onMode: (k: K | O) => void;
  /** the value field for the way shown */
  field: (k: K) => ReactNode;
  /** the sum on the right («−$40.00», «$77.24»); «—» — none */
  sum: string;
  note?: ReactNode;
  locked?: boolean;
  testID?: string;
}) {
  const [w, setW] = useState(0);
  const [sumNow, setSumNow] = useState(0);
  const scale = useFontScale();
  const pair = modePickW(2);
  const shape = modeRowShape(w, pair, scale, sumNow);
  // (its own line under «word · sum»: there is room for a long number whole)
  const fieldW = Math.round((shape === "wide" ? component.modeRow.fieldW : component.modeRow.fieldNarrowW * (shape === "two" ? 2 : 1)) * modeFieldScale(scale));
  const single = modes.length === 1;
  const on = mode !== off;
  /** the way the value is counted in now; none — no value */
  const now = modes.find((m) => m.key === mode)?.key;
  // no value: which square is framed — the one picked here, else the first («%»)
  const [picked, setPicked] = useState<K>(now ?? modes[0]!.key);
  useEffect(() => {
    if (now) setPicked(now);
  }, [now]);
  const shown = now ?? picked;
  const pick = (k: K) => {
    setPicked(k);
    onMode(k);
  };
  const word = (
    <T v="body" tone="mut" numberOfLines={2} style={shape === "wide" ? { width: component.modeRow.titleW } : shape === "line" ? { width: component.modeRow.titleMinW } : { flex: 1, minWidth: 0 }}>
      {title}
    </T>
  );
  const way = (
    <ReadOnly value={!!locked}>
      {single ? (
        <ToggleRow bare testID={testID ? `${testID}-mode` : undefined} label={title} value={on} onChange={(v) => onMode(v ? modes[0]!.key : off)} />
      ) : (
        <ModePick items={modes} value={shown} onChange={pick} label={title} testID={testID ? `${testID}-mode` : undefined} />
      )}
    </ReadOnly>
  );
  // the fields of the rows end in one column; the place the switch leaves goes to its field (a rate has up to four decimals, #5154)
  const fieldBox = single && !on ? null : (
    <ReadOnly value={!!locked}>
      <View testID={testID ? `${testID}-field` : undefined} style={{ width: single ? fieldW + pair - component.switch.w : fieldW, flexShrink: 1 }}>{field(shown)}</View>
    </ReadOnly>
  );
  const block = (
    <View style={{ width: pair + space[2] + fieldW, flexShrink: 1, flexDirection: "row", alignItems: "center", columnGap: space[2] }}>
      {way}
      {fieldBox}
    </View>
  );
  const total = (
    <View testID={testID ? `${testID}-sum` : undefined} style={{ minWidth: shape === "wide" ? component.modeRow.sumW : component.modeRow.sumMinW, alignItems: "flex-end", marginLeft: "auto", flexShrink: 0 }}>
      <View onLayout={(e) => setSumNow(Math.ceil(e.nativeEvent.layout.width))}>
        <T v="body" w="semibold" tabular numberOfLines={1}>
          {sum}
        </T>
      </View>
    </View>
  );
  const line = { flexDirection: "row", alignItems: "center", columnGap: space[2] } as const;
  return (
    <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width - 2 * space[4])} style={{ paddingHorizontal: space[4], paddingVertical: space[1], gap: space[1], justifyContent: "center" }}>
      {shape !== "two" ? (
        <View testID={testID ? `${testID}-head` : undefined} style={line}>
          {word}
          {block}
          {total}
        </View>
      ) : (
        <>
          <View testID={testID ? `${testID}-head` : undefined} style={line}>
            {word}
            {total}
          </View>
          {block}
        </>
      )}
      {note}
    </View>
  );
}
