/**
 * The window's own safe area (#5358). Under the app's top strip the screens are told there is no top inset (features/UpdateBar
 * `UpdateFrame`); a `Modal` covers the strip and the status bar too, so it needs the real one.
 */
import { createContext, useContext, type ReactNode } from "react";
import { SafeAreaInsetsContext, useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";

export const WindowInsetsContext = createContext<EdgeInsets | null>(null);

export function useWindowInsets(): EdgeInsets {
  const here = useSafeAreaInsets();
  return useContext(WindowInsetsContext) ?? here;
}

/** around a `Modal`: what is inside it reads the window's insets */
export function WindowInsets({ children }: { children: ReactNode }) {
  return <SafeAreaInsetsContext.Provider value={useWindowInsets()}>{children}</SafeAreaInsetsContext.Provider>;
}
