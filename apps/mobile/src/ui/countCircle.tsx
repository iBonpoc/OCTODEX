/**
 * #5644 (founder 01.01: «в одной строке в кружочке»): how many are inside, after the word of a view tab or a filter chip — on the
 * same line, one look everywhere. A small `surf3` circle (a pill for two digits); `fresh` — new messages waiting: the ink one.
 * Nothing at zero. The word's own label says the number to a screen reader, the circle is not read on its own.
 */
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { countText } from "./countText";
import { T } from "./primitives";

export function CountCircle({ n, fresh, testID }: { n: number | undefined; fresh?: boolean; testID?: string }) {
  const { c } = useTheme();
  const text = countText(n);
  if (!text) return null;
  return (
    <View testID={testID} style={{ minWidth: component.count.h, height: component.count.h, paddingHorizontal: space[1], borderRadius: radius.round.count, backgroundColor: fresh ? c.ink : c.surf3, alignItems: "center", justifyContent: "center" }}>
      <T v="micro" w="semibold" tabular capped style={{ color: fresh ? c.bg : c.ink }}>
        {text}
      </T>
    </View>
  );
}
