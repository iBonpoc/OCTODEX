/**
 * #5674 (rule 5): the browser's «назад» over a sheet with typed input asks «Сохранить изменения?» instead of leaving with it.
 * The sheet holds its screen's removal (usePreventRemove); the app's own ways out go on as they were (./sheetBackRule.ts).
 * A sheet that stands outside any screen (the name question, the quick menu) holds nothing: the screens change under it.
 */
import { useContext, useEffect, useRef, useState } from "react";
import { usePreventRemove } from "expo-router";
import { NavigationRouteContext } from "expo-router/react-navigation";
import { isBrowserBack, onHeld, type BackHold } from "./sheetBackRule";

/** the open holds, the last opened last */
const holds: BackHold[] = [];
/** a sheet takes this «назад»: its question is the one to ask, not the screen's under it */
export const sheetTakesBack = (action: { type: string }): boolean => holds.length > 0 && isBrowserBack(action);

function Hold({ onBack }: { onBack: () => void }) {
  const [armed, setArmed] = useState(true);
  useEffect(() => {
    if (!armed) setArmed(true);
  }, [armed]);
  const live = useRef({ onBack, disarm: () => {} });
  live.current.onBack = onBack;
  const me = useRef<BackHold>({ ask: () => live.current.onBack(), disarm: () => live.current.disarm(), rearm: () => setArmed(false) }).current;
  useEffect(() => {
    holds.push(me);
    return () => void holds.splice(holds.indexOf(me), 1);
  }, [me]);
  live.current.disarm = usePreventRemove(armed, ({ data, repeat }) => onHeld(holds, me, data.action, repeat));
  return null;
}

export function SheetBackHold({ onBack }: { onBack: () => void }) {
  return useContext(NavigationRouteContext) ? <Hold onBack={onBack} /> : null;
}
