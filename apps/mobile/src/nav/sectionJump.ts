import { Platform } from "react-native";
import { router, type Href } from "expo-router";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { motion } from "@octo/design-tokens";
import { getNavState } from "./go";
import { appStackRoutes, tabLeave } from "./tabBarRule";
import { createTabJump, movesStack } from "./tabJump";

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
  afterApplied,
  later: (cb, ms) => {
    const id = setTimeout(cb, ms);
    return () => clearTimeout(id);
  },
  guardMs: motion.tabJumpGuardMs,
});

/** the browser's Stack has no animation: straight there */
const jump = (href: string, run: () => void) => (Platform.OS === "web" ? run() : tabJump.jump(run, movesStack(appStackRoutes(getNavState()), href)));

/**
 * A bottom tab: from a card back down to the tabs (dismissTo — navigate would push a second copy of the tabs, review #274),
 * then the tab; on the tabs themselves — just the tab. «On the tabs» = the top of the stack is the tabs, not «nothing to
 * dismiss»: after a card opened by a link ([card, (tabs)]) or the old role change ([(tabs), settings, (tabs)]) dismissTo did
 * nothing (e2e 134).
 */
export function jumpToTab(href: Href) {
  jump(href as string, () => {
    if (tabLeave(appStackRoutes(getNavState())) === "dismissTo") router.dismissTo(href);
    else router.navigate(href);
  });
}

/** An item of the side menu (820/1280): as openSection — back returns to where it was pressed — but at once (DS §14.1). */
export function jumpToSection(href: string) {
  jump(href, () => router.navigate(href as Href));
}
