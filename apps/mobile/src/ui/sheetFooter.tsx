/**
 * The window's bottom for a button that lives deep in the content (#5562, DS Б1: the main button of a window stands in its pinned
 * footer). `<SheetFooter>` draws its children in the footer of the nearest `Sheet` — under the sheet's own `footer`; outside a
 * sheet they stand where they are written. The state of the form stays where it was. A context set between the `Sheet` and the
 * button (read-only, the body's size) does not reach the footer: the button takes what it needs by its props.
 */
import { createContext, useContext, useEffect, useId, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { space } from "@octo/design-tokens";
import { View } from "react-native";

export interface FooterSlot {
  set: (id: string, node: ReactNode) => void;
  remove: (id: string) => void;
  subscribe: (heard: () => void) => () => void;
  version: () => number;
  nodes: () => [string, ReactNode][];
}

export function createFooterSlot(): FooterSlot {
  const held = new Map<string, ReactNode>();
  const heard = new Set<() => void>();
  let version = 0;
  const tell = () => {
    version += 1;
    heard.forEach((f) => f());
  };
  return {
    set: (id, node) => {
      held.set(id, node);
      tell();
    },
    remove: (id) => {
      if (held.delete(id)) tell();
    },
    subscribe: (f) => {
      heard.add(f);
      return () => void heard.delete(f);
    },
    version: () => version,
    nodes: () => [...held],
  };
}

/** the sheet's slot, for its content */
export const FooterSlotCtx = createContext<FooterSlot | null>(null);
/** true in the footer of a window: a main button there is 44 high and as wide as the window (rule 3, #4669) */
export const InSheetFooter = createContext(false);
export const useInSheetFooter = () => useContext(InSheetFooter);

export function useFooterSlot(): FooterSlot {
  const [slot] = useState(createFooterSlot);
  return slot;
}

export function SheetFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlotCtx);
  const id = useId();
  // every render: the button's words, state and closure are the latest ones
  useLayoutEffect(() => slot?.set(id, children));
  useEffect(() => () => slot?.remove(id), [slot, id]);
  return slot ? null : <>{children}</>;
}

/** what the sheet draws at its bottom: its own `footer`, then what its content sent */
export function FooterArea({ slot, own }: { slot: FooterSlot; own: ReactNode }) {
  useSyncExternalStore(slot.subscribe, slot.version, slot.version);
  const sent = slot.nodes();
  if (!own && !sent.length) return null;
  return (
    <View testID="sheet-footer" style={{ paddingTop: space[2], gap: space[2] }}>
      <InSheetFooter.Provider value>
        {own}
        {sent.map(([id, node]) => (
          <View key={id} style={{ gap: space[2] }}>
            {node}
          </View>
        ))}
      </InSheetFooter.Provider>
    </View>
  );
}
