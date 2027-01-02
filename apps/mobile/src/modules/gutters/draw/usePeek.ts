/** the view while the length of a side is asked: the side in sight under the window (canvas/sidePeek.ts), and the view as it was once the window is closed (#4094) */
import { useEffect, useRef, type MutableRefObject } from "react";
import { peekView, type Band } from "../canvas/sidePeek";
import type { View } from "../canvas/scene";
import type { P } from "../geometry";

export function usePeek({ side, band, view, setView, size, turn, touched, free = false, near = false, pause = false }: { side: { a: P; b: P } | null; band: Band | null; view: View | null; setView: (f: (v: View | null) => View | null) => void; size: { w: number; h: number }; turn: number; touched: MutableRefObject<boolean>; /** the canvas is used meanwhile: a view the person moved is theirs, it is not put back */ free?: boolean; /** the side is brought nearer too, not only in sight (`peekView`) */ near?: boolean; /** the person moves the view meanwhile: it is let be, and brought to the side again after it */ pause?: boolean }) {
  const base = useRef<{ v: View; touched: boolean } | null>(null);
  const put = useRef<View | null>(null);
  const key = side && band ? JSON.stringify([side, band, size, turn, near, pause]) : null;
  useEffect(() => {
    if (!side) {
      const b = base.current;
      base.current = null;
      const mine = !free || !view || !put.current || (view.k === put.current.k && view.ox === put.current.ox && view.oy === put.current.oy);
      if (b && mine) { touched.current = b.touched; setView(() => ({ ...b.v })); }
      return;
    }
    if (pause || !band || !view || size.w <= 0) return;
    base.current ??= { v: view, touched: touched.current };
    touched.current = true; // the canvas does not fit itself under the window
    const next = peekView(base.current.v, side, band, size, turn, near);
    put.current = next;
    setView(() => next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by the side and the free band, not by the view it sets
  }, [key, !side, !!view]);
  return {
    /** the plan's scale changed: the view changes with it — the one kept too */
    zoom: (f: (v: View) => View) => {
      if (base.current) base.current = { ...base.current, v: f(base.current.v) };
      setView((v) => (v ? f(v) : v));
    },
    /** the view fits the whole again — once the window is closed */
    refit: () => {
      if (base.current) base.current = { ...base.current, touched: false };
      else { touched.current = false; setView((v) => v && { ...v }); }
    },
  };
}
