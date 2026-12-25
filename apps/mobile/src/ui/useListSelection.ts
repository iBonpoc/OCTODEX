/**
 * DS Б14 «Режим выбора»: the marks of a list. Only what is shown is marked (a card that left the filter or the search loses
 * its mark), what no action applies to is not marked at all, «N» of an action is the count it applies to.
 * Leaving: «Отмена», Esc (web), leaving the screen.
 */
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useFocusEffect } from "expo-router";

export function useListSelection() {
  const [active, setActive] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const cancel = useCallback(() => {
    setActive(false);
    setIds([]);
  }, []);
  const start = useCallback(() => {
    setIds([]);
    setActive(true);
  }, []);
  const toggle = useCallback((id: string) => setIds((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id])), []);
  useFocusEffect(useCallback(() => cancel, [cancel]));
  useEffect(() => {
    if (!active || Platform.OS !== "web" || typeof document === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, cancel]);
  return { active, ids, start, cancel, toggle, setIds };
}
