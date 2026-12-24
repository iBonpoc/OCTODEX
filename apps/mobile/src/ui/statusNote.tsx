import type { ReactNode } from "react";
import { View } from "react-native";
import { size, space, spaceHalf, statusIcon, type StatusName } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "./controls";
import { FactLine } from "./factLine";
import { Icon, T } from "./primitives";

/**
 * A line of text in a status colour (DS §3.1 п.2, rule 2, #1386): the tone's icon (`statusIcon`), then the words in the
 * same tone — never the colour alone. A warning under a field, «выше лимита», «не получилось»: one component, so the
 * guard in designSystem.test.ts can say «a warn / bad text outside it is a mistake». `v` — caption (default), body, or heading (a section title in a status tone: «Ждут мастера · 3»).
 */
export function StatusNote({ tone, children, facts, ids, v = "caption", action, testID }: {
  tone: Exclude<StatusName, "neutral">;
  children?: ReactNode;
  /** several facts instead of one text: each keeps whole (`FactLine`, #5146) */
  facts?: string[];
  ids?: string[];
  v?: "caption" | "body" | "heading";
  /** #4344 (DS §13.2): the one way out, a word button at the right of the line («Счёт … просрочен 9 дн · Открыть»); the words semibold */
  action?: { label: string; onPress: () => void; testID?: string };
  testID?: string;
}) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: action ? "center" : "flex-start", gap: space[action ? 2 : 1] }}>
      <View testID={testID ? `${testID}-icon` : undefined} style={{ paddingTop: v === "caption" ? 0 : spaceHalf.hair }}>
        <Icon name={statusIcon[tone]} s={size.iconSm} color={c.status[tone].text} />
      </View>
      {facts ? (
        <View style={{ flex: 1 }}>
          <FactLine facts={facts} ids={ids} v={v} tone={tone} tabular />
        </View>
      ) : (
        <T v={v} w={action ? "semibold" : undefined} tone={tone} style={{ flex: 1 }}>
          {children}
        </T>
      )}
      {action ? <Button testID={action.testID} label={action.label} size="sm" variant="ghost" tone="acc" onPress={action.onPress} /> : null}
    </View>
  );
}
