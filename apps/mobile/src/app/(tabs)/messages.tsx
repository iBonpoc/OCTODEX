import { router, useLocalSearchParams } from "expo-router";
import { CommsScreen } from "@/features/comms/CommsScreen";
import { MessagesScreen } from "@/features/comms/MessagesScreen";
import { useI18n } from "@/i18n";
import { Segmented } from "@/ui/controls";

/** «Сообщения»: one screen, two views — conversations by people and the calls (docs/specs/87 §3; 13 §2.1; 20 «6-3»). */
export default function Messages() {
  const { t } = useI18n();
  const view = useLocalSearchParams().view === "calls" ? "calls" : "threads";
  const views = (
    <Segmented
      full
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
