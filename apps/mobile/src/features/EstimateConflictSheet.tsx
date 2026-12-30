/**
 * #5505 п.1: two versions of one estimate — who changed it and when, both totals, the lines that differ, what becomes of the other one, then
 * the choice: two buttons in a row (`ButtonPair keepRow`), «✕» is «Позже» (the card stays, in the editor — the edits do). The words —
 * estimateConflict.ts (pure). `EstimateConflictSheet` — of a refused change's card; `useVersionChoice` — of the editor's «Готово».
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { useStore } from "@/data/store";
import { deviceKind } from "@/data/deviceKind";
import { conflictOf, costsIn, sameEstimate } from "@/data/estimateConflict";
import type { RejectedOp } from "@/data/outboxRejected";
import type { DB, EstimateDoc } from "@/data/types";
import { useI18n } from "@/i18n";
import { GroupRow, ListGroup } from "@/ui/groupedList";
import { useHeldSheet } from "@/ui/heldSheet";
import { Sheet, useToast } from "@/ui/overlays";
import { ButtonPair } from "@/ui/pairs";
import { T } from "@/ui/primitives";
import { keepCosts } from "./access";
import { rejectedKeepUntil } from "./attention";
import { conflictView, type Fmt } from "./estimateConflict";
import { companyToday, dayKeyIn } from "./zone";

type View2 = NonNullable<ReturnType<typeof conflictView>>;

export function useConflictFmt(): Fmt {
  const { t, money, time, day } = useI18n();
  return { t, money, time, day, today: (iso) => dayKeyIn(iso) === companyToday() };
}

/** the sheet itself; `onKeep` / `onTake` say whether the press was done — then no other press counts until it is opened again */
function VersionSheet({ v, visible, later, onClose, onExited, onKeep, onTake }: { v: View2 | null; visible: boolean; later?: string; onClose: () => void; onExited: () => void; onKeep: () => boolean; onTake: (v: View2) => boolean }) {
  const { t } = useI18n();
  // the choice takes the card away at once: what was on the sheet stays on it until it has gone
  const last = useRef<View2 | null>(null);
  if (v && visible) last.current = v;
  const x = last.current;
  const done = useRef(false);
  useEffect(() => {
    if (visible) done.current = false;
  }, [visible]);
  const once = (f: () => boolean) => () => {
    if (!done.current) done.current = f();
  };
  return (
    <Sheet
      visible={visible && !!v}
      onClose={onClose}
      onExited={onExited}
      title={x?.title}
      footer={x ? <ButtonPair keepRow testID="conflict-choice" ids={{ main: "conflict-keep", second: "conflict-take" }} main={{ label: x.keep, onPress: once(onKeep) }} second={{ label: x.take, onPress: once(() => onTake(x)) }} /> : undefined}
    >
      {x ? (
        <View testID="estimate-conflict" style={{ gap: space[4] }}>
          <ListGroup testID="conflict-sums">
            <GroupRow title={x.theirs.name} value={x.theirs.sum} testID="conflict-theirs" />
            <GroupRow title={x.mine.name} value={x.mine.sum} testID="conflict-mine" />
          </ListGroup>
          {x.rows.length ? (
            <ListGroup title={t("c5526.diff")} testID="conflict-lines">
              {x.rows.map((r, i) => <GroupRow key={i} title={r.name} subtitle={r.text} whole />)}
            </ListGroup>
          ) : null}
          {x.more || x.other ? (
            <T v="body" tone="mut">
              {[x.more ? t("c5526.more", { n: x.more }) : "", x.other ?? ""].filter(Boolean).join(" ")}
            </T>
          ) : null}
          <T v="body" tone="mut">
            {x.after}
            {later ? ` ${later}` : ""}
          </T>
        </View>
      ) : null}
    </Sheet>
  );
}

export function EstimateConflictSheet({ r, visible, onClose, onExited, onCopy }: { r: RejectedOp | null; visible: boolean; onClose: () => void; onExited: () => void; onCopy: (r: RejectedOp) => void }) {
  const { t, day } = useI18n();
  const fmt = useConflictFmt();
  const { db, dismissRejected, takeRejectedEstimate, online } = useStore();
  const toast = useToast();
  const v = r ? conflictView(db, r, deviceKind(), keepCosts(db), fmt) : null;
  const until = r ? rejectedKeepUntil(r.at) : null;
  const keep = () => {
    if (!r) return false;
    onClose();
    toast.show(t("c5526.kept"), dismissRejected(r.id));
    return true;
  };
  const take = (x: View2) => {
    if (!r) return false;
    if (!x.takes) {
      onClose();
      onCopy(r);
      return true;
    }
    const undo = takeRejectedEstimate(r.id, x.e.serverVersion!);
    // another version came at this very moment: the sheet shows it now, the person chooses again
    if (!undo) {
      toast.show(t("c5526.moved"), undefined, { tone: "bad" });
      return false;
    }
    onClose();
    toast.show(online ? t("c5526.taken") : t("offline.queued"), undo);
    return true;
  };
  return <VersionSheet v={v} visible={visible} later={until != null ? t("c5526.later", { date: day(new Date(until).toISOString()) }) : undefined} onClose={onClose} onExited={onExited} onKeep={keep} onTake={take} />;
}

type Est = DB["estimates"][number];
/** the editor's edits: what a save would write now, and for whom */
export interface EditedVersion { title: string; doc: EstimateDoc; customerId: string; propertyId: string }
/** …in the shape of a refused change's card */
const asCard = (id: string, x: EditedVersion): RejectedOp => ({
  id: `edit-${id}`, kind: "estimate.save", what: "estimate", href: `/estimate/${id}`, at: "", error: "", reason: "estimate_changed_meanwhile", estimateEdit: { ...x, costs: costsIn(x.doc) },
});

/** `seen` — the version there at the press, the one the sheet showed: a save after «Взять» goes over it and over no later one */
export interface VersionAnswer { k: "keep" | "take" | "same" | null; seen: Est | undefined }
/** the same sheet over the editor. null — «✕», the edits stay as they were; "same" — the estimate is already what the edits make it, nothing to
 *  ask; nothing there to compare with, or only the client differs — "take": what the person did is never dropped in silence */
export function useVersionChoice(): [ReactNode, (e: Est, x: EditedVersion) => Promise<VersionAnswer>] {
  const { db } = useStore();
  const fmt = useConflictFmt();
  const [open, setOpen] = useState<{ id: string; x: EditedVersion; answer: (a: VersionAnswer) => void } | null>(null);
  const held = useHeldSheet(open);
  const settled = (e: Est | undefined, x: EditedVersion): "take" | "same" | undefined => {
    const c = e && conflictOf(db, asCard(e.id, x), keepCosts(db));
    if (!c) return "take";
    if (!sameEstimate(c.diff)) return undefined;
    return e.customerId === x.customerId && e.propertyId === x.propertyId ? "same" : "take";
  };
  const answer = (k: VersionAnswer["k"], seen?: Est) => {
    open?.answer({ k, seen });
    setOpen(null);
    return true;
  };
  // the other device came to the same while the sheet was open (or the estimate is gone): the question closes, the press is never left waiting
  const gone = !!open && settled(db.estimates.find((e) => e.id === open.id), open.x) !== undefined;
  useEffect(() => {
    if (gone) answer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  return [
    <VersionSheet key="versions" v={held.value ? conflictView(db, asCard(held.value.id, held.value.x), deviceKind(), keepCosts(db), fmt, true) : null} visible={held.visible} onClose={() => answer(null)} onExited={held.onExited} onKeep={() => answer("keep")} onTake={(v) => answer("take", v.e)} />,
    (e, x) => {
      const a = settled(e, x);
      return a !== undefined ? Promise.resolve({ k: a, seen: e }) : new Promise((done) => setOpen({ id: e.id, x, answer: done }));
    },
  ];
}
