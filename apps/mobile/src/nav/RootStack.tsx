import { useSyncExternalStore } from "react";
import { Stack } from "expo-router";
import { useTheme } from "@/theme/ThemeProvider";
import { GuardedScreen } from "./RouteGuard";
import { tabJump } from "./sectionJump";

/**
 * The app's own stack: going deeper and back — the system's slide; while a tab is being changed — nothing (#5132, nav/tabJump.ts).
 * On its own, so the flag redraws the stack and not the whole shell.
 */
export function RootStack() {
  const { c } = useTheme();
  const instant = useSyncExternalStore(tabJump.subscribe, tabJump.instant, tabJump.instant);
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, ...(instant ? { animation: "none" as const } : null) }}
      screenLayout={(props) => <GuardedScreen {...props} />}
      screenListeners={({ navigation, route }) => ({
        transitionEnd: (e: { data?: { closing?: boolean } }) => {
          const s = navigation.getState();
          // only the screen on top now: the end of an earlier change must not bring the slide back under the next one
          if (!e.data?.closing && s?.routes[s.index]?.key === route.key) tabJump.settled();
        },
      })}
    />
  );
}
