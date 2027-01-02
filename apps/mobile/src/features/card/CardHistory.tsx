/**
 * «История» — one for every card (#5639, founder №101, №106; spec 96 §6.2): the note's field first, the pinned notes, then what happened
 * by days — what, who and when, «was → is». By 50; a long one has one button «Только заметки» and no other filter.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { PAGE } from "@/cloud/cardHistory";
import { useStore } from "@/data/store";
import { cardNotes, eventLine, localLines, underLine, withNotes, type CardKind, type FeedCtx, type FeedLine } from "@/features/card/historyLines";
import { useCardFeed } from "@/features/card/useCardFeed";
import { clientHistory } from "@/features/clients";
import { jobHistory } from "@/features/jobHistory";
import { NotesBlock, useNoteActions } from "@/features/NotesBlock";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { RowView } from "@/ui/surfaces";
import { Skeleton } from "@/ui/skeleton";
import { T } from "@/ui/primitives";
import { useDayWord } from "@/features/useDayWord";

export function CardHistory({ subjectType, subjectId, focusNote, above, testID = "card-feed" }: {
  subjectType: Extract<CardKind, "customer" | "job">;
  subjectId: string;
  /** «＋ → Заметка»: the field is ready to type in */
  focusNote?: boolean;
  /** what stands between the field and the feed (a client's open tasks) */
  above?: ReactNode;
  testID?: string;
}) {
  const { db, role, mode } = useStore();
  const i18n = useI18n();
  const { t } = i18n;
  const dayOfLine = useDayWord();
  const acts = useNoteActions();
  const [only, setOnly] = useState(false);
  const feed = useCardFeed(subjectType, subjectId, only);
  const x: FeedCtx = { ...i18n, db, role, mode, type: subjectType, id: subjectId };
  const notes = cardNotes(db, subjectType, subjectId);

  // a note deleted here while the card is open: the server's line of it is not shown till the next answer
  const known = useRef(new Set<string>());
  const gone = useRef(new Set<string>());
  const ids = new Set(notes.map((n) => n.id));
  for (const id of known.current) if (!ids.has(id)) gone.current.add(id);
  for (const id of ids) { known.current.add(id); gone.current.delete(id); }

  const { page } = feed;
  const view = useMemo(() => {
    if (page) {
      const floor = page.more ? page.items[page.items.length - 1]?.at : undefined;
      const pins = page.pinned.map((e) => ({ ...eventLine(e, x), pinned: true }));
      return withNotes(page.items.map((e) => eventLine(e, x)), notes, gone.current, x, { server: true, floor, total: pins });
    }
    const own = only ? [] : localLines(subjectType === "job" ? jobHistory(db, subjectId, role) : clientHistory(db, subjectId, role), x);
    return withNotes(own, notes, gone.current, x, { server: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- x and notes are made of these
  }, [page, db, role, mode, only, subjectType, subjectId, i18n]);

  const days: { key: string; title: string; lines: FeedLine[] }[] = [];
  if (view.pinned.length) days.push({ key: "pinned", title: t("s5381.pinned"), lines: view.pinned });
  for (const l of view.items) {
    const title = dayOfLine(l.at);
    const last = days[days.length - 1];
    if (last && last.key !== "pinned" && last.title === title) last.lines.push(l);
    else days.push({ key: `${title}-${l.id}`, title, lines: [l] });
  }
  const long = only || (page ? (page.total ?? 0) > PAGE : view.items.length > PAGE);

  const row = (l: FeedLine) => {
    // the menu of a note is of a note the phone has
    const note = l.noteId && ids.has(l.noteId) ? l.noteId : undefined;
    const line = (
      <GroupRow
        testID={`card-event-${l.id}`}
        lead={{ icon: l.icon }}
        title={l.title}
        subtitle={underLine(l, i18n)}
        lines={l.lines.length ? l.lines.map((text) => ({ text, wrap: true })) : undefined}
        value={l.cents !== undefined ? i18n.money(l.cents) : undefined}
        whole
        chevron={!!l.href}
        onPress={l.href ? () => router.push(l.href as never) : undefined}
        actions={note ? [{ icon: "more", a11y: `${t("lead.more")}: ${l.title.slice(0, 40)}`, testID: `note-more-${note}`, onPress: () => acts.open(note) }] : undefined}
      />
    );
    return note ? <View key={l.id} ref={acts.anchor(note)} collapsable={false}>{line}</View> : <View key={l.id}>{line}</View>;
  };

  return (
    <View style={{ gap: space[4] }}>
      <NotesBlock subjectType={subjectType} subjectId={subjectId} composerOnly autoFocus={focusNote} />
      {above}
      {long ? (
        <RowView style={{ justifyContent: "flex-end" }}>
          <Button testID="card-feed-notes" size="sm" variant="ghost" label={t(only ? "h5639.allEvents" : "h5639.onlyNotes")} onPress={() => setOnly(!only)} />
        </RowView>
      ) : null}
      {feed.state === "loading" ? (
        <Skeleton shape="list" label={t("h5639.loading")} />
      ) : (
        <GroupedList testID={testID}>
          {days.map((d) => (
            <ListGroup separate key={d.key} title={d.title}>{d.lines.map(row)}</ListGroup>
          ))}
        </GroupedList>
      )}
      {only && feed.state !== "loading" && !days.length ? <T v="body" tone="mut">{t("h5639.noNotes")}</T> : null}
      {feed.state === "lost" ? <View testID="card-feed-lost"><T v="caption" tone="mut">{t("h5639.lost")}</T></View> : null}
      {page?.more && feed.state === "ready" ? (
        <View style={{ gap: space[2] }}>
          {feed.moreFailed ? <T v="caption" tone="mut">{t("h5639.moreFailed")}</T> : null}
          <Button testID="card-feed-more" variant="secondary" label={t("h5639.more")} loading={feed.moreBusy} onPress={() => void feed.more()} />
        </View>
      ) : null}
      {acts.menu}
    </View>
  );
}
