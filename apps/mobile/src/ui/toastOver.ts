import { useEffect, useState, useSyncExternalStore, type ComponentRef, type RefObject } from "react";
import type { View } from "react-native";
import { motion } from "@octo/design-tokens";

/**
 * A field that is drawn on must get the finger even where the toast lies over it (#5478: a signature lost under a notice —
 * e2e/cloud 103). Such a field says it is here (`useUnderToast`); while the toast lies over one, its plate lets touches
 * through to it («Вернуть» still takes its own) and is not swiped. Elsewhere the toast is as always.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const overlaps = (a: Box, b: Box): boolean => a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

type Node = RefObject<ComponentRef<typeof View> | null>;
const fields = new Set<Node>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const count = () => fields.size;

export function useUnderToast(ref: Node) {
  useEffect(() => {
    fields.add(ref);
    emit();
    return () => {
      fields.delete(ref);
      emit();
    };
  }, [ref]);
}

const boxOf = (ref: Node, to: (b: Box) => void) => ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => to({ x, y, w, h }));

/** does the plate lie over such a field now; looked at again and again while there is one (the screen scrolls under the toast) */
export function useOverField(plate: Node): boolean {
  const n = useSyncExternalStore(subscribe, count, count);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!n) return setOver(false);
    const look = () =>
      boxOf(plate, (a) => {
        let left = fields.size;
        let hit = false;
        fields.forEach((f) =>
          boxOf(f, (b) => {
            hit = hit || overlaps(a, b);
            if (--left === 0) setOver(hit);
          }),
        );
      });
    look();
    const id = setInterval(look, motion.durFast);
    return () => clearInterval(id);
  }, [n, plate]);
  return over;
}
