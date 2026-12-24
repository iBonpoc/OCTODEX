import { router, useLocalSearchParams } from "expo-router";
import { CommsScreen } from "@/features/comms/CommsScreen";
import { MessagesScreen } from "@/features/comms/MessagesScreen";
import { useI18n } from "@/i18n";
import { useDevice } from "@/theme/ThemeProvider";
import { Segmented } from "@/ui/controls";

/** «Сообщения»: one screen, two views — conversations by people and the calls (docs/specs/87 §3; 13 §2.1; 20 «6-3»). */
export default function Messages() {
  const { t } = useI18n();
  const { wide } = useDevice();
  const view = useLocalSearchParams().view === "calls" ? "calls" : "threads";
  const views = (
    <Segmented
      // DS §9 А1: across the phone (the founder's picture, #5230); by its words from 820
      full={!wide}
      testID="messages-view"
      value={view}
      // the address keeps the view: a reload and a link open the same one, without a step in the history
      onChange={(v) => router.setParams({ view: v })}
      items={[
        { key: "threads", label: t("more.msg.threads") },
        { key: "calls", label: t("nav.calls") },
      ]}
    />
  );
  return view === "calls" ? <CommsScreen views={views} /> : <MessagesScreen views={views} />;
}
