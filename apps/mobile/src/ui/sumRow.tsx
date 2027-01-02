import { View } from "react-native";
import { size, space, statusIcon } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Icon, T } from "./primitives";
import { RowView } from "./surfaces";

/**
 * SumRow (#5161, DS §8.3) — «word — sum» of a money block that adds up: the job's statement, what comes off the next invoice. The word
 * `body` `mut` on the left takes a second line when long, the sum `body` tabular on the right never breaks at its sign. `strong` — the one
 * line the block is for («К оплате»): the word `heading` in ink, the sum `title`. `tone="bad"` (#5516): the
 * strong line says a loss — the tone's icon before the word, both in its colour (rule 2). No frame of its own: stands in a Card or on a sheet.
 */
export function SumRow({ label, value, strong, firm, tone, testID }: { label: string; value: string; strong?: boolean; /** the sum 600 — a column of sums to be read down (the estimate's money, #5571) */ firm?: boolean; tone?: "bad"; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID}>
      <RowView style={{ justifyContent: "space-between", gap: space[2] }}>
        {tone ? <Icon name={statusIcon[tone]} s={size.iconSm} color={c.status[tone].text} /> : null}
        <T v={strong ? "heading" : "body"} tone={tone ?? (strong ? "ink" : "mut")} style={{ flex: 1 }}>
          {label}
        </T>
        <T v={strong ? "title" : "body"} w={firm && !strong ? "semibold" : undefined} tone={tone} tabular>
          {value}
        </T>
      </RowView>
    </View>
  );
}
