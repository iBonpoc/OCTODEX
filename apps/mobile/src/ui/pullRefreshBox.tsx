/**
 * #4557 (DS §14.6 «Потянуть, чтобы обновить», §16 7.6): the system pull indicator — one look for the page (`Screen` `onRefresh`) and the
 * showcase's live sample (`PullRefreshBox`, Настройки → «Дизайн-система» → «Шаблоны»). Phones only: the web has no finger pull.
 */
import { useState, type ReactElement, type ReactNode } from "react";
import { Platform, RefreshControl, ScrollView } from "react-native";
import { useTheme } from "@/theme/ThemeProvider";

/** the pull's indicator in the theme's colours (`mut` on `surf`); `top` — where it shows under a header laid over the page */
export function pullControl(x: { refreshing: boolean; onRefresh: () => void; top?: number; c: { mut: string; surf: string } }): ReactElement {
  return <RefreshControl refreshing={x.refreshing} onRefresh={x.onRefresh} tintColor={x.c.mut} colors={[x.c.mut]} progressBackgroundColor={x.c.surf} progressViewOffset={x.top} />;
}

/** a block that can be pulled down on a phone (the indicator spins until `onRefresh` resolves); the web shows the children as they are */
export function PullRefreshBox({ onRefresh, children, testID }: { onRefresh: () => Promise<void>; children: ReactNode; testID?: string }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  if (Platform.OS === "web") return <>{children}</>;
  const pull = () => {
    setBusy(true);
    void onRefresh().finally(() => setBusy(false));
  };
  return (
    <ScrollView testID={testID} nestedScrollEnabled alwaysBounceVertical refreshControl={pullControl({ refreshing: busy, onRefresh: pull, c })}>
      {children}
    </ScrollView>
  );
}
