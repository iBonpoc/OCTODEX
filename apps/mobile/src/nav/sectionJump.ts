import { Platform } from "react-native";
import { router, type Href } from "expo-router";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { motion } from "@octo/design-tokens";
import { getNavState } from "./go";
import { appStackRoutes, appStackTop, tabLeave } from "./tabBarRule";
import { createTabJump, landsOn, type Jump } from "./tabJump";
import { armPlace } from "./keptPlace";

function answer(cb: () => void) {
  "worklet";
  scheduleOnRN(cb);
}

/**
 * The flag's `animation: "none"` is on the native screens. A frame is not enough on iOS: the main thread takes the latest tree,
 * so with the main thread busy two commits become one and the closing screen misses its option. The frame lets React's commit
 * leave JS; then a job put on the main queue after it runs after its mount. Android mounts commits one by one, in order.
 */
const afterApplied = (cb: () => void) => {
  requestAnimationFrame(() => scheduleOnUI(answer, cb));
};

/** the root Stack listens to it (RootStack) */
export const tabJump = createTabJump({
  top: () => appStackTop(getNavState()),
  afterApplied,
  later: (cb, ms) => {
    const id = setTimeout(cb, ms);
    return () => clearTimeout(id);
  },
  guardMs: motion.tabJumpGuardMs,
});

/** the browser's Stack has no animation: straight there */
const jump = (j: Jump) => {
  // #5172: a list this press opens anew gets its search and place back
  if (!landsOn(appStackTop(getNavState()), j.href)) armPlace(j.href);
  return Platform.OS === "web" ? j.run() : tabJump.jump(j);
};

/**
 * A bottom tab: from a card back down to the tabs (dismissTo — navigate would push a second copy of the tabs, review #274),
 * then the tab; on the tabs themselves — just the tab. «On the tabs» = the top of the stack is the tabs, not «nothing to
 * dismiss»: after a card opened by a link ([card, (tabs)]) or the old role change ([(tabs), settings, (tabs)]) dismissTo did
 * nothing (e2e 134).
 */
export function jumpToTab(href: Href) {
  const how = () => tabLeave(appStackRoutes(getNavState()));
  jump({ href: href as string, how, run: () => (how() === "dismissTo" ? router.dismissTo(href) : router.navigate(href)) });
}

/** An item of the side menu (820/1280, the rail and the drawer over it): as openSection — back returns to where it was pressed — but at once (DS §14.1). */
export function jumpToSection(href: string) {
  jump({ href, how: () => "navigate", run: () => router.navigate(href as Href) });
}
