/**
 * «История» — one for every card (#5639, founder №101, №106; spec 96 §6.2): the note's field first, the pinned notes, then what happened
 * by days — what, who and when, «was → is». By 50; a long one has one button «Только заметки» and no other filter.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { space } from "@octo/design-tokens";
import { PAGE } from "@/cloud/cardHistory";
import { useStore } from "@/data/store";
import { cardNotes, eventLine, localLines, sinceAnswer, underLine, withNotes, type CardKind, type FeedCtx, type FeedLine } from "@/features/card/historyLines";
import { forgetNote, useCardFeed } from "@/features/card/useCardFeed";
import { clientHistory } from "@/features/clients";
import { jobHistory } from "@/features/jobHistory";
import { NotesBlock, useNoteActions } from "@/features/NotesBlock";
import { useI18n } from "@/i18n";
import { Button } from "@/ui/controls";
import { GroupedList, GroupRow, ListGroup } from "@/ui/groupedList";
import { Empty, RowView } from "@/ui/surfaces";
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
  const { db, role, mode, waitingNotes } = useStore();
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

  useEffect(() => { for (const id of gone.current) forgetNote(id); });

  // every record the server has tells at least that it was made: nothing at all — it is still only on this phone
  const page = feed.page && !only && feed.page.total === 0 ? undefined : feed.page;
  const behind = feed.state === "offline" || feed.state === "failed";
  const view = useMemo(() => {
    const waiting = new Set(waitingNotes);
    const own = only ? [] : localLines(subjectType === "job" ? jobHistory(db, subjectId, role) : clientHistory(db, subjectId, role), x);
    if (page) {
      const floor = page.more ? page.items[page.items.length - 1]?.at : undefined;
      const lines = (l: typeof page.items) => l.map((e) => eventLine(e, x)).filter((v): v is FeedLine => !!v);
      return withNotes(behind ? [...sinceAnswer(own, page.askedAt), ...lines(page.items)] : lines(page.items), notes, gone.current, x, { waiting, floor, total: lines(page.pinned).map((l) => ({ ...l, pinned: true })) });
    }
    return withNotes(own, notes, gone.current, x, { waiting });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- x and notes are made of these
  }, [page, behind, db, role, mode, only, subjectType, subjectId, i18n, waitingNotes]);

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
      {/* not all of it is here: said before the lines, a long feed would hide it at its end */}
      {feed.state === "offline" ? <View testID="card-feed-lost"><T v="caption" tone="mut">{t("h5639.lost")}</T></View> : null}
      {feed.state === "failed" ? (
        <View style={{ gap: space[2] }} testID="card-feed-failed">
          <T v="caption" tone="mut">{t("h5639.notAll")}</T>
          <Button testID="card-feed-again" variant="secondary" label={t("h5639.again")} onPress={() => void feed.again()} />
        </View>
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
      {(feed.state === "ready" || feed.state === "local") && !days.length ? <Empty icon={only ? "note" : "history"} title={t(only ? "h5639.noNotes" : "job3.h.empty")} /> : null}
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
