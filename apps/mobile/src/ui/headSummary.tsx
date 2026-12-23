import { View } from "react-native";
import { layout, size, space, type StatusName } from "@octo/design-tokens";
import { useDevice, useTheme } from "@/theme/ThemeProvider";
import { ButtonPair } from "./pairs";
import { Icon, Press, T, type IconKey } from "./primitives";
import { StatusNote } from "./statusNote";
import type { IconAction } from "./templates/types";
import { Card } from "./surfaces";
import { headSummaryParts, stepWords, summaryPairMax } from "./headSummaryRule";

/** `idle` (#4134): the main step that cannot be done yet — the grey cell of `Button idle` (DS §7.4) in both themes; a plain
 *  `disabled` main keeps its dimmed yellow (busy) and reads as live in the dark theme (design-review) */
type Step = { label: string; onPress: () => void; testID: string; icon?: IconKey; disabled?: boolean; idle?: boolean; outline?: boolean };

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
  about,
  note,
  aside,
  main,
  second,
  filledBelow,
  layoutLabels,
  square,
  pairTestID,
  reason,
  reasonTone,
  row,
  open,
  testID,
}: {
  label?: string;
  figure?: string;
  /** #5093: what it is («vanity, toilet, tile») — one quiet line of its own over the note, cut at its end; the note keeps its sums */
  about?: string;
  note?: string;
  /** #5105 (the client's money card): short quiet lines at the right of the figure, its baseline («Смета $3,420» / «Оплачено $342») */
  aside?: string[];
  main?: Step | null;
  second?: Step | null;
  filledBelow?: boolean;
  /** the second step's other labels in this place (`ButtonPair layoutLabels`): the pair keeps one layout when its second changes */
  layoutLabels?: string[];
  /** the round icon at the pair's end (drawn only with a step) */
  square?: IconAction | null;
  pairTestID?: string;
  /** #4093 п.б: why a greyed step cannot be done yet — one quiet line under the pair (DS §4 «причина шага рядом с кнопкой — до 2 строк») */
  reason?: string;
  /** the reason is a problem (late, missed): icon + word in this status tone (warn / bad) instead of the quiet line */
  reasonTone?: "warn" | "bad";
  /** #4259 (founder via #4093: «Маржа — строкой в итогах»): one quiet line of the figure's card under its note — the estimate's
   *  margin; a `tone` (warn: «Маржа не посчитана · строк без себестоимости: 4») — its icon and words (StatusNote, rule 2); `onPress`
   *  — the line is a link with «›» (to the lines without a cost), the zone 44. Only with the figure */
  row?: { label: string; tone?: Exclude<StatusName, "neutral">; onPress?: () => void; testID: string } | null;
  /** #5105: the figure (its word and quiet lines with it) opens what it counts — «›» at the right, the whole block is the link */
  open?: { onPress: () => void; testID: string } | null;
  testID: string;
}) {
  const { wide } = useDevice();
  const { c } = useTheme();
  const parts = headSummaryParts({ figure, main, second, filledBelow, square: !!square });
  const pairMax = summaryPairMax({ wide, plate: parts.plate, formMax: layout.formMax });
  if (!parts.shown) return null;
  const sum = (
    <>
      {/* the word over the whole width (a job's name is long); under it the figure and, at its right, the quiet lines */}
      {label ? (
        <T v="caption" tone="mut" numberOfLines={aside ? 2 : 1}>
          {label}
        </T>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", columnGap: space[3] }}>
        <View testID={`${testID}-figure`}>
          <T v="figure" w="bold" tabular numberOfLines={1}>
            {figure}
          </T>
        </View>
        {aside?.length ? (
          <View testID={`${testID}-aside`} style={{ alignItems: "flex-end", marginLeft: "auto" }}>
            {aside.map((x) => (
              <T key={x} v="caption" tone="mut" tabular numberOfLines={1}>
                {x}
              </T>
            ))}
          </View>
        ) : null}
      </View>
    </>
  );
  const body = (
      <View testID={testID} style={{ gap: space[3] }}>
        {parts.figure ? (
          <View>
            {open ? (
              <Press testID={open.testID} onPress={open.onPress} accessibilityRole="link" accessibilityLabel={[label, figure, ...(aside ?? [])].filter(Boolean).join(", ")} style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
                <View style={{ flex: 1, minWidth: 0 }}>{sum}</View>
                <Icon name="chevronRight" s={size.iconSm} color={c.mut} />
              </Press>
            ) : (
              sum
            )}
            {about ? (
              <T v="caption" tone="mut" numberOfLines={1}>
                {about}
              </T>
            ) : null}
            {note ? (
              <T v="caption" tone="mut" numberOfLines={2}>
                {note}
              </T>
            ) : null}
            {row ? (
              <Press
                testID={row.testID}
                onPress={row.onPress}
                disabled={!row.onPress}
                accessibilityRole={row.onPress ? "link" : "text"}
                accessibilityLabel={row.label}
                // the «›» stays by the words — on 820 a line the width of the card tore it off to the edge (design review PR1)
                style={{ minHeight: size.hitMin, flexDirection: "row", alignItems: "center", gap: space[2], alignSelf: "flex-start", maxWidth: "100%" }}
              >
                <View style={{ flexShrink: 1, minWidth: 0 }}>
                  {row.tone ? (
                    <StatusNote tone={row.tone}>{row.label}</StatusNote>
                  ) : (
                    <T v="caption" tone="mut">
                      {row.label}
                    </T>
                  )}
                </View>
                {row.onPress ? <Icon name="chevronRight" s={size.iconXs} color={c.mut} /> : null}
              </Press>
            ) : null}
          </View>
        ) : null}
        {main ? (
          // DS §12.13.0 ч.4 (#4114 п.2): from 820 a step WITHOUT the sum's card is not wider than a form (`layout.formMax` 560), on
          // the left edge — two halves of ~330 and one yellow strip of ~670 across the column read as a banner, not a button; inside
          // the sum's card the card bounds the row (design-review 10.12); the phone keeps the whole width
          <View testID={`${testID}-pair`} style={pairMax ? { maxWidth: pairMax, width: "100%" } : undefined}>
          <ButtonPair
            fill
            layoutLabels={layoutLabels?.map(stepWords)}
            main={{ label: stepWords(main.label), onPress: main.onPress, icon: main.icon, variant: parts.mainVariant, disabled: main.disabled, idle: main.idle, testID: main.testID }}
            second={second ? { label: stepWords(second.label), onPress: second.onPress, icon: second.icon, variant: "secondary", disabled: second.disabled, testID: second.testID } : null}
            icon={square ?? null}
            equal={parts.equal}
            testID={pairTestID}
          />
          </View>
        ) : square ? (
          // #4093 п.б (design-review): no step left — the square's action as one button the whole width, its icon and its words
          // («Открыть PDF»): a lone round icon at the edge read as torn off (DS §12.13.0 ч.4: one button — the whole width)
          <ButtonPair fill main={{ label: square.a11y, icon: square.icon, variant: "secondary", onPress: square.onPress, testID: square.testID }} testID={pairTestID} />
        ) : null}
        {reason && main ? (
          <View testID={`${testID}-reason`}>
            {reasonTone ? (
              // #4851 (design review): a problem in the status tone — icon + word (rule 2), as the phone's bar says it
              <StatusNote tone={reasonTone}>{reason}</StatusNote>
            ) : (
              <T v="caption" tone="mut" numberOfLines={2}>
                {reason}
              </T>
            )}
          </View>
        ) : null}
      </View>
  );
  // the card only round the figure: a step alone stands without it (DS §12.13.0 part 4, #4015 PR 6)
  return parts.plate ? <Card>{body}</Card> : body;
}
