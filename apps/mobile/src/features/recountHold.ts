/**
 * #5461: while somebody sends an estimate, looks at it as the client does or signs it, no draft is counted again by itself: the sum in his eyes does not
 * change between «Отправить» and the send. The last one gone — RecountDrafts asks again.
 */
import { useEffect } from "react";

let holds = 0;
const freed = new Set<() => void>();
export const isRecountHeld = () => holds > 0;
export function holdRecount(): () => void {
  holds += 1;
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    holds -= 1;
    if (!holds) setTimeout(() => !holds && [...freed].forEach((f) => f()), 0);
  };
}
export function onRecountFree(cb: () => void): () => void {
  freed.add(cb);
  return () => void freed.delete(cb);
}
export function useRecountHold(active: boolean) {
  useEffect(() => (active ? holdRecount() : undefined), [active]);
}
