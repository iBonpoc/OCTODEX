import type { ReactNode } from "react";
import { View } from "react-native";
import { size, space, spaceHalf, statusIcon, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { ButtonPair } from "./pairs";
import { Icon, T } from "./primitives";

/**
 * A line of text in a status colour (DS §3.1 п.2, rule 2, #1386): the tone's icon (`statusIcon`), then the words in the
 * same tone — never the colour alone. A warning under a field, «выше лимита», «не получилось»: one component, so the
 * guard in designSystem.test.ts can say «a warn / bad text outside it is a mistake». `v` — caption (default), body, or heading (a section title in a status tone: «Ждут мастера · 3»).
 * `action` (#4344, DS §13.2 «решение рядом»): the one way out — a `secondary` button under the words, where they start.
 * `cancel` (with `action`) — the way back beside it, one row (`ButtonPair`): «Отмена» on the left, the way out on the right.
 */
export function StatusNote({ tone, children, v = "caption", action, cancel, testID }: { tone: Exclude<StatusName, "neutral">; children: ReactNode; v?: "caption" | "body" | "heading"; action?: { label: string; onPress: () => void; testID?: string }; cancel?: { label: string; onPress: () => void; testID?: string }; testID?: string }) {
  const { c } = useTheme();
  const line = (
    <View testID={action ? undefined : testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: space[1] }}>
      <View testID={testID ? `${testID}-icon` : undefined} style={{ paddingTop: v === "caption" ? 0 : spaceHalf.hair }}>
        <Icon name={statusIcon[tone]} s={size.iconSm} color={c.status[tone].text} />
      </View>
      <T v={v} tone={tone} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
  if (!action) return line;
  return (
    <View testID={testID} style={{ gap: space[2] }}>
      {line}
      {cancel ? (
        <ButtonPair main={{ label: action.label, variant: "secondary", onPress: action.onPress }} second={{ label: cancel.label, variant: "secondary", onPress: cancel.onPress }} ids={{ main: action.testID, second: cancel.testID }} />
      ) : (
      <View style={{ alignSelf: "flex-start", marginLeft: size.iconSm + space[1] }}>
        <Button label={action.label} variant="secondary" onPress={action.onPress} testID={action.testID} />
      </View>
      )}
    </View>
  );
}
