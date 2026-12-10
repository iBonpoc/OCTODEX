import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { ButtonPair } from "./pairs";
import { T, type IconKey } from "./primitives";
import type { IconAction } from "./templates/types";
import { Card } from "./surfaces";
import { headSummaryParts, stepWords } from "./headSummaryRule";

type Step = { label: string; onPress: () => void; testID: string; icon?: IconKey; disabled?: boolean; outline?: boolean };

/**
 * HeadSummary — part 4 of the one head of every object screen (DS §12.13, #4015): the key figure ONCE (its word 13 `mut`, the sum
 * `figure` 26 tabular), one quiet line under it (due, sent, paid…), then the step buttons as a pair the whole width — the second on
 * the left, the main filled on the right; one step alone — the whole width (`ButtonPair`). The button never repeats the sum
 * (`stepWords`). `filledBelow`: the screen has its own filled button lower down — the head's main is quiet (one yellow, DS §1).
 * `square`: a round icon at the row's end (the visit's notes, `ButtonPair icon`); a `disabled` step stands greyed; `main.outline` — the
 * main is quiet and, with a second, the pair two equals (#4015 PR 7б). `pairTestID` — the pair's own place (`visit-step-pair`).
 * Nothing to show — nothing drawn. testIDs: `<testID>`, `<testID>-figure`, and each step's own.
 */
export function HeadSummary({
  label,
  figure,
  note,
  main,
  second,
  filledBelow,
  layoutLabels,
  square,
  pairTestID,
  testID,
}: {
  label?: string;
  figure?: string;
  note?: string;
  main?: Step | null;
  second?: Step | null;
  filledBelow?: boolean;
  /** the second step's other labels in this place (`ButtonPair layoutLabels`): the pair keeps one layout when its second changes */
  layoutLabels?: string[];
  /** the round icon at the pair's end (drawn only with a step) */
  square?: IconAction | null;
  pairTestID?: string;
  testID: string;
}) {
  const parts = headSummaryParts({ figure, main, second, filledBelow });
  if (!parts.shown) return null;
  const body = (
      <View testID={testID} style={{ gap: space[3] }}>
        {parts.figure ? (
          <View>
            {label ? (
              <T v="caption" tone="mut" numberOfLines={1}>
                {label}
              </T>
            ) : null}
            <View testID={`${testID}-figure`}>
              <T v="figure" w="bold" tabular numberOfLines={1}>
                {figure}
              </T>
            </View>
            {note ? (
              <T v="caption" tone="mut" numberOfLines={2}>
                {note}
              </T>
            ) : null}
          </View>
        ) : null}
        {main ? (
          <ButtonPair
            fill
            layoutLabels={layoutLabels?.map(stepWords)}
            main={{ label: stepWords(main.label), onPress: main.onPress, icon: main.icon, variant: parts.mainVariant, disabled: main.disabled, testID: main.testID }}
            second={second ? { label: stepWords(second.label), onPress: second.onPress, icon: second.icon, variant: "secondary", disabled: second.disabled, testID: second.testID } : null}
            icon={square ?? null}
            equal={parts.equal}
            testID={pairTestID}
          />
        ) : null}
      </View>
  );
  // the card only round the figure: a step alone stands without it (DS §12.13.0 part 4, #4015 PR 6)
  return parts.plate ? <Card>{body}</Card> : body;
}
