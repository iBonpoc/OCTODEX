import { type ReactNode } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { T } from "./primitives";

type TextLook = Pick<React.ComponentProps<typeof T>, "v" | "w" | "tone" | "tabular">;

/**
 * Facts with « · » between them that keep whole (#5146): «Прибыль $30.00 · наценка 30% · маржа 23.1%», «Нет цены: 1 · Нет
 * себестоимости: 3». Where they do not fit (375, a large text, ES) the next fact goes to a new line — never cut, never a dot left at
 * the end or the start of a line: each fact carries its dot before it, the dots of the first column stand outside the clipped edge.
 * The screen reader reads one line. A line that must stay one and cut its tail is `SummaryLine` / `MetaLine`.
 */
export function FactLine({ facts, said, ids, testID, ...look }: { facts: string[]; /** the whole words for the screen reader, where the facts shown are shorter */ said?: string; /** test ids of the facts, in their order */ ids?: string[]; testID?: string } & TextLook): ReactNode {
  return (
    <View testID={testID} accessible accessibilityLabel={said ?? facts.join(" · ")} style={{ overflow: "hidden", flexShrink: 1 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: -space[3] }}>
        {facts.map((x, i) => (
          <View key={x} testID={ids?.[i]} style={{ flexDirection: "row", maxWidth: "100%" }}>
            <View style={{ width: space[3], alignItems: "center" }} aria-hidden>
              <T {...look}>·</T>
            </View>
            <T {...look} style={{ flexShrink: 1 }}>
              {x}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}
