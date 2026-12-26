/** «Другое фото» over walls traced from the one before (#3557, crm-review): one question — they go with it or stay — and the way back of both. Pure. */
import type { ConfirmAsk } from "@/ui/confirmLayout";
import type { DictKey } from "@/i18n";
import { restoreRemoved } from "../canvas/edit";
import type { Drawing } from "../geometry";

export const askWalls = (t: (k: DictKey) => string): ConfirmAsk => ({
  title: t("mod.gutters.plan.walls"),
  testID: "plan-walls-ask",
  actions: [
    { key: "drop", label: t("mod.gutters.plan.wallsDrop"), tone: "danger", testID: "plan-walls-drop" },
    { key: "keep", label: t("mod.gutters.plan.wallsKeep"), testID: "plan-walls-keep" },
  ],
});

/** the drawing without these gutters and their downspouts; `back` — they are put into the drawing as it is then (what was drawn since stays) */
export function dropWalls(d: Drawing, ids: ReadonlySet<string>): { left: Drawing; back: (now: Drawing) => Drawing } {
  return {
    left: { ...d, runs: d.runs.filter((r) => !ids.has(r.id)), downspouts: d.downspouts.filter((s) => !ids.has(s.runId)) },
    back: (now) => d.runs.filter((r) => ids.has(r.id)).reduce((x, r) => restoreRemoved(x, d, r.id), now),
  };
}
