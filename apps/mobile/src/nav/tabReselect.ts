/**
 * DS §7.3 (З35): the lit tab pressed again — like UITabBarController. From a card above the tab: back to the tab's root (the
 * TabBar's usual `dismissTo`); on the root itself: the page goes to its top. No react-native here (vitest, .claude/rules/native.md).
 */

/** "top" — already on the tab's root: scroll the page up; "go" — anything else: the TabBar's usual way to the tab */
export function reselectAction(p: {
  /** the tab pressed */
  pressed: string;
  /** the lit tab (TabBar `current`) */
  current: string | undefined;
  /** where we are now (`usePathname`) and its query (`useGlobalSearchParams`) */
  path: string;
  params: Readonly<Record<string, string | string[] | undefined>>;
  /** the tab's own address (`sectionHref` / a module's `href`), maybe with a query (`/leads?tab=leads`) */
  href: string;
}): "top" | "go" {
  if (p.pressed !== p.current) return "go";
  // the root is an address, not a place in the stack: «Деньги» opens /invoice above «(tabs)» and is its own root there; a card
  // (/client/c1) is another address — the press takes the usual way back to the root
  const [hrefPath, query = ""] = p.href.split("?");
  if (hrefPath !== p.path) return "go";
  // «Лиды» on the «Клиенты» chip is not the tab's root: the press brings the root chip back, as before
  for (const [k, v] of new URLSearchParams(query)) {
    const now = p.params[k];
    if ((Array.isArray(now) ? now[0] : now) !== v) return "go";
  }
  return "top";
}

type Listener = () => void;
/** the focused screens' «to the top», the last focused last: only it answers (a tab keeps its screen mounted when it loses focus) */
const listeners: Listener[] = [];

/** a screen listens while it is focused (Screen: useFocusEffect); returns the unsubscribe */
export function onTabReselect(fn: Listener): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.lastIndexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** the TabBar: the lit tab pressed again on its root — the focused screen goes to its top; false when nobody listens */
export function emitTabReselect(): boolean {
  const fn = listeners[listeners.length - 1];
  if (!fn) return false;
  fn();
  return true;
}
