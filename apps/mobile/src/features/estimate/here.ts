/**
 * #5571 (spec 93 §4.2): a draft's screen is its editor. What stands on that screen and leads to the editor of the same estimate — «Исправить» of the check before the
 * send, the two variants that are the same, a module's word — opens the line or the variant right here, never a second editor over the first.
 */
import { createContext, useContext } from "react";
import { router, type Href } from "expo-router";

export interface HereAt { line?: string; option?: string }

/** the editor's address of this very estimate → the place in it; another address — null. Pure: test/estimateHere.test.ts */
export function hereOf(href: string, id: string): HereAt | null {
  const [path, query = ""] = href.split("?");
  const q = new URLSearchParams(query);
  if (path === "/estimate/new" ? q.get("id") !== id : path !== `/estimate/${encodeURIComponent(id)}`) return null;
  const line = q.get("line") ?? undefined, option = q.get("option") ?? undefined;
  return { ...(line ? { line } : {}), ...(option ? { option } : {}) };
}

/** the draft's own screen around: its estimate and how a place in it opens */
export const EstimateHere = createContext<{ id: string; open: (at: HereAt) => void; /** a window over the whole screen: it closes before another screen opens, which would stand under it */ leave?: () => void } | null>(null);

/** go to an address; the editor of the estimate whose screen this is — in place */
export function useEstimateGo(): (href: string) => void {
  const here = useContext(EstimateHere);
  return (href) => {
    const at = here && hereOf(href, here.id);
    if (here && at) here.open(at);
    else {
      here?.leave?.();
      router.push(href as Href);
    }
  };
}
