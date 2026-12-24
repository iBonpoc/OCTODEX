import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { Empty, Screen } from "@/ui/surfaces";
import { MessageSheet, type MessagePreset } from "./MessageSheet";
import { messageThreads, ownerName } from "./messages";
import { useHelp } from "@/features/help/useHelp";

/**
 * «Сообщения» (docs/specs/20 «6-3»; 13 §2.1.1): one card per person (or per lead / client when the person is not known),
 * the last text on it; the card opens the conversation. «＋ Новое сообщение».
 */
export function MessagesScreen({ views }: { views?: ReactNode }) {
  const { t, time, day } = useI18n();
  const help = useHelp("messages");
  const { db, role } = useStore();
  const [writing, setWriting] = useState<MessagePreset | null>(null);
  const threads = messageThreads(db, role, t("acct.deletedName"));
  const write = () => setWriting({});
  return (
    <Screen fab="messages" fabOn={{ message: write }} title={t("nav.messages")} subtitle={t("nav.messages.hint")} help={help}>
      {views}
      {threads.length === 0 ? (
        <Empty icon="sms" title={t("nav.messages.empty")} hint={t("nav.messages.emptyHint")} action={<Button testID="messages-empty-new" label={t("w6.msg.new")} icon="sms" variant="secondary" onPress={write} />} />
      ) : (
        // rule 12 (#3519 В1): each conversation its own frame — who, the day and the time quiet on the right; the last text (two lines); whose · how · how many
        <ListGroup separate testID="messages-threads">
          {threads.map((th) => {
            const last = th.items[0]!;
            const whose = th.owner ? ownerName(db, th.owner) : "";
            return (
              <GroupRow
                key={th.key}
                testID={`thread-${th.key}`}
                title={th.title || t("nav.comms.unknown")}
                value={`${day(last.at)} · ${time(last.at)}`}
                // the day and the time: a quiet mark (13 `mut`) at the end of the name's line, not a figure (review of #3566)
                valueMark
                valueTop
                subtitle={last.note || undefined}
                extra={[
                  ...(whose && whose !== th.title ? [whose] : []),
                  t(last.kind === "email" ? "nav.comms.email" : "nav.comms.sms"),
                  ...(th.items.length > 1 ? [t("w6.msg.count", { n: th.items.length })] : []),
                ].join(" · ")}
                lead={{ icon: last.kind === "email" ? "mail" : "sms" }}
                wrap
                // DS §5.5: a row that only opens its screen shows «›»
                chevron
                onPress={() => router.push(`/messages/${th.key}` as never)}
              />
            );
          })}
        </ListGroup>
      )}
      <MessageSheet preset={writing} onClose={() => setWriting(null)} />
    </Screen>
  );
}
