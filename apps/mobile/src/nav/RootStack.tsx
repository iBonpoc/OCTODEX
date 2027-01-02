import { useSyncExternalStore } from "react";
import { Stack } from "expo-router";
import { useTheme } from "@/theme/ThemeProvider";
import { sameDraft } from "./openDrafts";
import { GuardedScreen } from "./RouteGuard";
import { tabJump } from "./sectionJump";
import { appearedTop } from "./tabJump";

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
          const top = appearedTop(e, route.key, navigation.getState());
          if (top) tabJump.settled(top);
        },
      })}
    >
      {/* #5571: a draft opened again from the card over it (estimate → client → the estimate) is the same editor, never a second one */}
      <Stack.Screen name="estimate/[id]" dangerouslySingular={sameDraft} />
    </Stack>
  );
}
