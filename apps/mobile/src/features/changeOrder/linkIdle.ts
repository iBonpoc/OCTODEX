/**
 * #5522: a change order whose link is made but did not go to the client yet (the send sheet was closed). The server knows only that the link lives («sent»), so this
 * phone remembers: it was the one that made the link. Ids only; another phone reads the server's word.
 */
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ID } from "@/data/types";
import type { GuardedUndo } from "@/data/undo";

export const LINK_IDLE_KEY = "octo.co.linkIdle.v1";
const MAX = 200;
export const parseIdle = (raw: string | null): ID[] => {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is ID => typeof x === "string").slice(-MAX) : [];
  } catch {
    return [];
  }
};

const NONE: readonly ID[] = [];
let ids: readonly ID[] = NONE;
let read: Promise<void> | null = null;
const listeners = new Set<() => void>();
const put = (next: readonly ID[]) => {
  ids = next;
  listeners.forEach((f) => f());
};
const load = () => (read ??= AsyncStorage.getItem(LINK_IDLE_KEY).catch(() => null).then((raw) => put([...new Set([...parseIdle(raw), ...ids])])));
const change = async (f: (list: readonly ID[]) => ID[]) => {
  put(f(ids));
  await load();
  put(f(ids));
  await AsyncStorage.setItem(LINK_IDLE_KEY, JSON.stringify(ids.slice(-MAX))).catch(() => {});
};
/** the link was made: it is the person's to send */
export const linkMade = (id: ID, undo?: GuardedUndo) => {
  if (undo) undos.set(id, undo);
  return change((l) => [...l.filter((x) => x !== id), id]);
};
/** «Вернуть» of the link just made (rule 5): a toast would stand under the sheet of the ways to send, so the sheet says it as it goes. Once */
const undos = new Map<ID, GuardedUndo>();
export const takeUndo = (id: ID): GuardedUndo | undefined => {
  const u = undos.get(id);
  undos.delete(id);
  return u;
};
/** the message window opened, or the link was copied */
export const linkGone = (id: ID) => change((l) => l.filter((x) => x !== id));
export const useIdleLinks = (): readonly ID[] =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      void load();
      return () => listeners.delete(f);
    },
    () => ids,
    () => NONE,
  );
