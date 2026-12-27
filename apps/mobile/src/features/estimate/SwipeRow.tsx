import type { ReactNode } from "react";
import { useRowCover } from "@/features/SortableList";
import { HINT_LEFT, HINT_RIGHT, swipedByHand } from "./swipeHint";
import { swipes } from "./swipeState";
import type { IconKey } from "@/ui/primitives";
import { SwipeRow as Row, type SwipeAction } from "@/ui/swipeRow";

/**
 * The swipe of an estimate row (DS Б13 п.2, spec Р2): LEFT shows buttons on the right («Заменить», «Удалить»), RIGHT shows one on
 * the left («Скрыть» / «Показать»; a full swipe runs it when the line allows — `full`). The gesture itself is the shared row
 * (`@/ui/swipeRow`: the app and the web under a finger, never with a mouse); here — the estimate's own things: its swipe state
 * (a press on a row in `durSlow` after a swipe does not open it, a scroll closes the open one) and the hint of the first estimates.
 */
export interface SwipeBtn {
  key: string;
  label: string;
  icon: IconKey;
  /** `bad` — the red one («Удалить»); the others are the plain «surf2» */
  tone?: "bad";
  /** pale, the press explains (a priced line cannot be hidden) */
  dim?: boolean;
  /** a full swipe right runs it at once (the first left button) */
  full?: boolean;
  testID?: string;
}

export function SwipeRow({
  children,
  left,
  right,
  onAct,
  hint,
  onHintPlayed,
}: {
  children: ReactNode;
  /** the swipe hint of the first estimates (DS §8.11, `./swipeHint`): `HINT_LEFT` buttons left, `HINT_RIGHT` right */
  hint?: boolean;
  /** the hint has played (the device counts the estimates it played in) */
  onHintPlayed?: () => void;
  /** the buttons revealed on the left (a swipe to the right) */
  left: SwipeBtn[];
  /** the buttons revealed on the right (a swipe to the left), in the order on screen */
  right: SwipeBtn[];
  onAct: (key: string) => void;
}) {
  // the list's «≡» lies over the right end of the row: it steps aside while the buttons are out
  const cover = useRowCover();
  const act = (b: SwipeBtn): SwipeAction => ({ ...b, onPress: () => onAct(b.key) });
  return (
    <Row
      left={left.map(act)}
      // the shared row puts its first right action at the outer edge
      right={[...right].reverse().map(act)}
      group={swipes}
      hint={hint ? { left: HINT_LEFT, right: HINT_RIGHT, onPlayed: onHintPlayed } : undefined}
      // the person swipes by hand: they know — no more hints on this device
      onDrag={swipedByHand}
      onOpenChange={cover ?? undefined}
    >
      {children}
    </Row>
  );
}
