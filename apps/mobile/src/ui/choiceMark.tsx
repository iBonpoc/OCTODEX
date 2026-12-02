import type { ReactNode } from "react";
import { View } from "react-native";
import { component, radius, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { choiceMarkLook, type ChoiceMarkKind } from "./choiceRowRule";
import { Icon } from "./primitives";

/**
 * The ONE mark of a chosen value in the app (DS §9в.1; founder 02.12.2026, #2527: «Галочка справа или кружок слева. Кружок слева»):
 * a circle `choiceRow.mark` 22 at the LEFT of a row, before its avatar or icon. One of many (`one`) — an empty ring `mut`; the chosen
 * one — the ring `ink` with the dot `dot` 10. Several (`several`) — an empty ring; a chosen one — the circle filled `ink` with the check
 * `glyph` 14 `surf` (as iOS Mail / Reminders when editing). Never `acc`, never green (rule 2). A picture: the state is read from the row
 * (`radio` / `option`). The `ChoiceRow`, `OptionRow`, `PickerSheet` rows and the value menu (`Menu`, §9б.4) draw it.
 * testID: the circle — `mark-<testID>` (never a prefix match of its row); the chosen sign inside (dot or check) — `<testID>-check`.
 */
/**
 * The left slot of a choice row built on `ListRow` (an own sheet not yet on `ChoiceList`): the circle first, then the row's own
 * avatar or icon — the same order as `ChoiceRow` (DS §9в.1).
 */
export function ChoiceLead({ on, kind = "one", testID, children }: { on: boolean; kind?: ChoiceMarkKind; testID?: string; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
      <ChoiceMark kind={kind} on={on} testID={testID} />
      {children}
    </View>
  );
}

export function ChoiceMark({ kind = "one", on, testID }: { kind?: ChoiceMarkKind; on: boolean; testID?: string }) {
  const { c } = useTheme();
  const k = component.choiceRow;
  const look = choiceMarkLook(kind, on);
  return (
    <View
      // `mark-<testID>`, not `<testID>-mark`: a test that lists a group's rows by their prefix (`[data-testid^="<group>-"]`) must not
      // count the circle as one more row (#3710 turned the night matrix red that way)
      testID={testID ? `mark-${testID}` : undefined}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: k.mark,
        height: k.mark,
        flexShrink: 0,
        borderRadius: radius.pill,
        borderWidth: k.ring,
        borderColor: look.ring === "ink" ? c.ink : c.mut,
        backgroundColor: look.fill === "ink" ? c.ink : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {look.inner === "dot" ? (
        <View testID={testID ? `${testID}-check` : undefined} style={{ width: k.dot, height: k.dot, borderRadius: radius.pill, backgroundColor: c.ink }} />
      ) : look.inner === "check" ? (
        <View testID={testID ? `${testID}-check` : undefined}>
          <Icon name="check" s={k.glyph} color={c.surf} />
        </View>
      ) : null}
    </View>
  );
}
