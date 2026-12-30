/** #5505 п.5: this estimate is on the screen — another device's change comes in seconds, not with the next read of the whole company */
import { useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { useStore } from "@/data/store";

export function useWatchEstimate(id: string | undefined): void {
  const { watchEstimate } = useStore();
  useFocusEffect(useCallback(() => (id ? watchEstimate(id) : undefined), [id, watchEstimate]));
}
