import { useRef } from "react";
import { Redirect, useLocalSearchParams, type Href } from "expo-router";
import { useStore } from "@/data/store";
import { EstimateBuilderScreen } from "@/features/estimate/EstimateBuilder";
import { estimateScreen } from "@/features/estimate/estimateScreen";

/**
 * The estimate's editor (features/estimate/EstimateBuilder): a new estimate, a template's lines, an estimate that went out by `?id=`. A draft has one screen of its
 * own (#5571): an old link to its editor goes there, with the line or the variant it names. Only as it is opened — a new estimate that has just saved
 * itself (`?id=` is set by the screen) stays where it is typed.
 */
export default function EstimateNewRoute() {
  const p = useLocalSearchParams<{ id?: string; line?: string; option?: string; noCost?: string }>();
  const { db, role } = useStore();
  const asked = useRef(p.id).current;
  const e = asked ? db.estimates.find((x) => x.id === asked) : undefined;
  const to = useRef<Href | null | undefined>(undefined);
  if (e && to.current === undefined) {
    const q = (["line", "option", "noCost"] as const).flatMap((k) => (p[k] ? [`${k}=${encodeURIComponent(p[k])}`] : [])).join("&");
    to.current = estimateScreen(e, { role, me: db.me }) === "editor" ? (`/estimate/${encodeURIComponent(e.id)}${q ? `?${q}` : ""}` as Href) : null;
  }
  return to.current ? <Redirect href={to.current} /> : <EstimateBuilderScreen />;
}
