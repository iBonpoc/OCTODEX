/**
 * What is open over the screen — a sheet, a menu, a window in the middle, a full-screen mode (#5517). A question that comes by itself (after a field was
 * left) never lies over another one: it waits until they are gone. Two native Modals at once also lose one of them.
 */
import { useEffect } from "react";
import { motion } from "@octo/design-tokens";

let open = 0;
const waiting = new Set<() => void>();

/** the layer is on the screen (its way out too) */
export function layerOpened(): () => void {
  let on = true;
  open++;
  return () => {
    if (!on) return;
    on = false;
    open--;
    // what a menu's item opens comes a moment after the menu (`menuPick`), and iOS shows no Modal while another one leaves
    setTimeout(() => {
      if (open) return;
      for (const f of [...waiting]) {
        if (open) return;
        if (waiting.delete(f)) f();
      }
    }, motion.durFast);
  };
}
export function useOpenLayer(visible: boolean) {
  useEffect(() => (visible ? layerOpened() : undefined), [visible]);
}
/** now when nothing is open, else once all of it has gone; the answer takes the wait back */
export function whenNoLayer(f: () => void): () => void {
  if (!open) {
    f();
    return () => {};
  }
  waiting.add(f);
  return () => void waiting.delete(f);
}
