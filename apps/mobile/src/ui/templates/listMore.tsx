/** #5693: the mark after a list's drawn portion — as it nears the screen, `onMore` (web; a phone's app draws the whole list) */
import { useEffect, useRef, type ComponentRef } from "react";
import { Platform, View } from "react-native";

/** how far before the end the next portion is asked for, px */
const AHEAD = "1000px";

export function ListMore({ onMore }: { onMore: () => void }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const node = ref.current as unknown as HTMLElement | null;
    if (!node || typeof IntersectionObserver === "undefined") return onMore();
    // the list scrolls in a box of its own: only that box as the root lets the margin look ahead
    let root = node.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onMore(), { root, rootMargin: `0px 0px ${AHEAD} 0px` });
    seen.observe(node);
    return () => seen.disconnect();
  }, [onMore]);
  return <View ref={ref} />;
}

/** a phone's app has no such mark: it keeps the whole list (CLAUDE.md rule 27 — the web now; the app is looked at before the store) */
export const PORTIONS = Platform.OS === "web";
