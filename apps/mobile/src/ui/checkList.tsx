/**
 * CheckList (DS §9 А4; sample S41 Task Progress Card, founder 02.12 #3480): an optional header with progress (`ChecklistProgress` —
 * «Сделано 3 из 7» and the bar), then the items in a column. Each item is a `DoneCircle look="list"` (the one mark of a deed, a `checkbox`
 * with `checked`): a row `checkList.row` 44 (a gloved finger), the circle `checkList.dot` 22 — open a `mut` ring, done `ink` with the check;
 * the done words `mut` and struck through (#3562); the order stays (done items do not sink). No joining line (designer #3260).
 * Inside `ReadOnly` the marks do not press. testIDs: `<testID>-<key>`, the header `<testID>-progress`.
 */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { ChecklistProgress } from "./checklistProgress";
import { DoneCircle } from "./doneCircle";

export type CheckItem = { key: string; label: string; done: boolean };

export function CheckList({ items, onToggle, caption, testID }: { items: CheckItem[]; onToggle: (key: string, done: boolean) => void; /** the header with progress (`ChecklistProgress`): what the list is of */ caption?: string; testID?: string }) {
  if (!items.length) return null;
  return (
    <View testID={testID} style={{ gap: space[2] }}>
      {caption ? <ChecklistProgress testID={testID ? `${testID}-progress` : undefined} caption={caption} done={items.filter((x) => x.done).length} total={items.length} /> : null}
      <View>
        {items.map((it) => (
          <DoneCircle
            key={it.key}
            look="list"
            done={it.done}
            label={it.label}
            title={it.label}
            onChange={(d) => onToggle(it.key, d)}
            testID={testID ? `${testID}-${it.key}` : undefined}
          />
        ))}
      </View>
    </View>
  );
}
