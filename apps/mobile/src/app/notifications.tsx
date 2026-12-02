import { HeaderButton } from "@/ui/headerIcon";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n";
import { useNoticeCard } from "@/features/notices";
import { bellNotices } from "@/nav/notices";
import { GroupedList, ListGroup } from "@/ui/groupedList";
import { Empty, Screen } from "@/ui/surfaces";

/**
 * «Уведомления» — the bell on «Главная» (docs/specs/13 v2 §3.14): one row per event, each its own frame, each opens its object
 * (estimate, job, late visit). New first, read below. The same notices and cards as «Сегодня» (features/notices).
 */
export default function Notifications() {
  const { t } = useI18n();
  const { db, role, readNotices } = useStore();
  const card = useNoticeCard();
  const { unread, read } = bellNotices(db, role);
  const anyServerUnread = unread.some((n) => n.kind !== "visit.late");
  return (
    <Screen
      title={t("notice.title")}
      right={anyServerUnread ? <HeaderButton icon="check" label={t("nav.notices.readAll")} testID="notices-read-all" onPress={readNotices} /> : undefined}
    >
      {!unread.length && !read.length ? (
        <Empty icon="bell" title={t("nav.notices.empty")} hint={t("nav.notices.emptyHint")} />
      ) : (
        // rule 12 (#3519 В1): each notice its own frame; the read ones below, under «Прочитанные»
        <GroupedList>
          <ListGroup separate testID="notices-unread">{unread.map(card)}</ListGroup>
          <ListGroup separate title={t("nav.notices.earlier")} testID="notices-read">{read.map(card)}</ListGroup>
        </GroupedList>
      )}
    </Screen>
  );
}
