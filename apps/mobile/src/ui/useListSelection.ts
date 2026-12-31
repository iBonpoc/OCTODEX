/**
 * DS Б14 «Режим выбора»: the marks of a list. `can` — the ids shown now that an action applies to: a card that left the filter or the
 * search, or cannot take the action any more, loses its mark. Leaving: «Отмена», Android «Назад», Esc (web), leaving the screen.
 * Web keys: Cmd/Ctrl + A — all, Delete — `onDelete`; not while a field is typed in.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import { allMarked, keepShown, toggleMark } from "./listSelection";

export function useListSelection() {
  const [active, setActive] = useState(false);
  const [ids, setIds] = useState<readonly string[]>([]);
  const cancel = useCallback(() => {
    setActive(false);
    setIds([]);
  }, []);
  const start = useCallback(() => {
    setIds([]);
    setActive(true);
  }, []);
  const toggle = useCallback((id: string) => setIds((x) => toggleMark(x, id)), []);
  useFocusEffect(useCallback(() => cancel, [cancel]));
  return { active, ids, start, cancel, toggle, setIds };
}
export type ListSelection = ReturnType<typeof useListSelection>;

/** the marks over the list as it is shown now */
export function useMarks({ active, ids, setIds, cancel }: ListSelection, can: readonly string[], onDelete: () => void) {
  const marked = keepShown(ids, can);
  const all = allMarked(ids, can);
  const onAll = () => setIds(all ? [] : can);
  useEffect(() => {
    if (marked !== ids) setIds(marked);
  });
  const now = useRef({ onDelete, onAll, n: marked.length, all });
  now.current = { onDelete, onAll, n: marked.length, all };
  useEffect(() => {
    if (!active) return undefined;
    if (Platform.OS !== "web") {
      const back = BackHandler.addEventListener("hardwareBackPress", () => (cancel(), true));
      return () => back.remove();
    }
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null;
      // a dialog over the list has its own keys
      if (e.defaultPrevented || document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return;
      if (e.key === "Escape") return cancel();
      if (at && /^(INPUT|TEXTAREA)$/.test(at.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        if (!now.current.all) now.current.onAll();
      } else if ((e.key === "Delete" || e.key === "Backspace") && now.current.n) now.current.onDelete();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, cancel]);
  return { marked, all, onAll };
}
