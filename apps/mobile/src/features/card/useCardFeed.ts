/**
 * The feed of an open card (#5639): read when «История» opens, read again when the records on the phone change (my own action reached the
 * server, somebody else's came) — quietly, the lines stay. The last answer is kept while the app runs: a second visit shows it at once.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readCardHistory } from "@/cloud/cardHistory";
import { useStore } from "@/data/store";
import { feedCount, joinPages, type CardKind, type CardPage } from "@/features/card/historyLines";

/** local — the phone's own history (the demo, a server before the feed); loading — the first answer is on its way; offline / failed — no network / no answer: what was read last, else the phone's own */
export type FeedState = "local" | "loading" | "ready" | "offline" | "failed";
const AGAIN_MS = 1500;
const KEEP = 20;
const kept = new Map<string, CardPage>();
const keep = (k: string, p: CardPage) => {
  kept.delete(k);
  kept.set(k, p);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  told();
};
/** the server has no feed yet (PGRST202): the phone's own history is all there is */
let before = false;
/** the tab's number listens: the feed is read by the tab's body, the number stands in the row above it */
const ears = new Set<() => void>();
const told = () => ears.forEach((f) => f());
const listen = (f: () => void) => (ears.add(f), () => void ears.delete(f));
const keyOf = (co: string | undefined, me: string, type: CardKind, id: string, notes: boolean) => [co ?? "", me, type, id, notes ? "n" : ""].join("|");

/** the number on «История»: of the lines the tab shows (`feedCount`); `own` — how many the phone's own history has */
export function useFeedCount(type: CardKind, id: string, own: number): number | undefined {
  const { db, mode, online } = useStore();
  const key = keyOf(db.company?.id, db.me, type, id, false);
  const total = useSyncExternalStore(listen, () => kept.get(key)?.total ?? undefined, () => undefined);
  const old = useSyncExternalStore(listen, () => before, () => false);
  return feedCount({ cloud: mode === "cloud" && !old, online, total, own });
}

/** a note deleted on this phone leaves every answer kept — it must not come back with the next visit to the card */
export function forgetNote(id: string) {
  for (const [k, p] of kept) {
    const not = (e: { id: string }) => e.id !== `note:${id}`;
    if (!p.items.every(not) || !p.pinned.every(not)) kept.set(k, { ...p, items: p.items.filter(not), pinned: p.pinned.filter(not) });
  }
}

export function useCardFeed(type: CardKind, id: string, notes: boolean) {
  const { db, mode, online } = useStore();
  const key = keyOf(db.company?.id, db.me, type, id, notes);
  const cloud = mode === "cloud";
  const [, draw] = useState(0);
  const [lost, setLost] = useState<string | null>(null);
  const [old, setOld] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const now = useRef(key);
  now.current = key;
  const turn = useRef(0);
  const notesNow = useRef(db.notes);
  notesNow.current = db.notes;

  const read = useCallback(async () => {
    const n = ++turn.current;
    const askedAt = new Date().toISOString();
    const a = await readCardHistory(type, id, { notes });
    // another card, another lane or a later read took over
    if (now.current !== key || turn.current !== n) return;
    if (a.ok) {
      before = false;
      keep(key, { ...joinPages(a.page, kept.get(key), (note) => notesNow.current.some((x) => x.id === note)), askedAt });
      setLost(null);
    } else if (a.old) { before = true; told(); setOld(true); }
    else setLost(key);
    draw((x) => x + 1);
  }, [key, type, id, notes]);

  const first = useRef("");
  useEffect(() => {
    if (!cloud || !online || old) return;
    if (first.current !== key) {
      first.current = key;
      void read();
      return;
    }
    const timer = setTimeout(() => void read(), AGAIN_MS);
    return () => clearTimeout(timer);
  }, [cloud, online, old, key, read, db.notes, db.activities, db.leads, db.customers, db.properties, db.estimates, db.jobs, db.visits, db.invoices, db.payments, db.changeOrders]);
  useEffect(() => () => void (now.current = ""), []);

  const page = kept.get(key);
  const more = async () => {
    const last = page?.items[page.items.length - 1];
    if (!page || !last || moreBusy) return;
    setMoreBusy(true);
    setMoreFailed(false);
    const a = await readCardHistory(type, id, { notes, before: { at: last.at, id: last.id } });
    setMoreBusy(false);
    if (now.current !== key) return;
    if (!a.ok) return setMoreFailed(true);
    const cur = kept.get(key) ?? page;
    const has = new Set(cur.items.map((e) => e.id));
    keep(key, { ...cur, items: [...cur.items, ...a.page.items.filter((e) => !has.has(e.id))], more: a.page.more });
    draw((x) => x + 1);
  };
  const state: FeedState = !cloud || old ? "local" : !online ? "offline" : lost === key ? "failed" : page ? "ready" : "loading";
  return { state, page: cloud && !old ? page : undefined, more, moreBusy, moreFailed, again: read };
}
