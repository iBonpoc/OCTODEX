/** #5172: the search and the place of a list that a tab press takes off (rules — ./keptPlace.ts). `path` is the list's own address. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useStore } from "@/data/store";
import { isPlace, keepPlace, placeFor, shownPlace, usedPress } from "./keptPlace";

export function useKeptPlace(path: string) {
  const { db } = useStore();
  // another company or another person — another list
  const owner = `${db.company?.id ?? ""}:${db.me}`;
  const [start] = useState(() => placeFor(owner, path));
  const [q, setText] = useState(start.q);
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    shownPlace(owner, path);
  }, [owner, path]);
  // a tab that only went back down to this list (no new screen) has used its press
  const front = useRef(true);
  useFocusEffect(
    useCallback(() => {
      front.current = true;
      usedPress(path);
      return () => void (front.current = false);
    }, [path]),
  );
  const setQ = useCallback(
    (v: string) => {
      setText(v);
      keepPlace(owner, path, { q: v });
    },
    [owner, path],
  );
  const onY = useCallback((y: number) => void (isPlace(y, front.current) && keepPlace(owner, path, { y })), [owner, path]);
  return { q, setQ, place: { y: start.y, onY } };
}
