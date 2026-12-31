/** What a move did, in a line for the toast with «Вернуть» (#5521): «D3 сдвинут на 2′», «Gutter №4: 12′ → 15′ · №5: 8′ → 10′». Nothing moved — "". Pure. */
import type { DictKey } from "@/i18n";
import { findCorners, runLengthIn, type Drawing } from "../geometry";
import type { Stroke } from "../canvas/edit";
import { fmtLen, type LenFormat } from "../canvas/format";
import { partNos } from "../canvas/partNo";

export function movedText(t: (key: DictKey, p?: Record<string, string | number>) => string, g: Stroke, before: Drawing, after: Drawing, fmt: LenFormat): string {
  if (g.kind === "line") return "";
  const nos = partNos(after);
  if (g.kind === "ds") {
    const [a, b] = [before, after].map((d) => d.downspouts.find((s) => s.id === g.id));
    if (!a || !b) return "";
    const name = b.outletOnly ? `O${nos.outlet.get(b.id)}` : `D${nos.ds.get(b.id)}`;
    if (a.runId !== b.runId) return t("mod.gutters.draw.moved.dsTo", { name, n: nos.run.get(b.runId) ?? "" });
    const by = Math.round(Math.abs(a.atIn - b.atIn));
    return by ? t("mod.gutters.draw.moved.ds", { name, len: fmtLen(by, fmt) }) : "";
  }
  // whose length the move changed: the gutter pulled, the two of a corner, the neighbours a whole gutter took along
  const was = new Map(before.runs.map((r) => [r.id, fmtLen(runLengthIn(r), fmt)]));
  const longer = after.runs.flatMap((r) => { const now = fmtLen(runLengthIn(r), fmt), w = was.get(r.id); return w !== undefined && w !== now ? [t("mod.gutters.draw.moved.len", { n: nos.run.get(r.id) ?? "", was: w, now })] : []; });
  if (longer.length) return `Gutter ${longer.join(" · ")}`;
  const id = g.kind === "corner" ? findCorners(before).find((c) => c.id === g.cornerId)?.runs[0]?.id : g.kind === "joint" ? undefined : g.id;
  const n = id === undefined ? undefined : nos.run.get(id);
  const moved = before.runs.some((r) => { const x = after.runs.find((y) => y.id === r.id); return !!x && (x.a.join() !== r.a.join() || x.b.join() !== r.b.join()); });
  return moved ? (n === undefined ? t("mod.gutters.draw.moved.corner") : t("mod.gutters.draw.moved.run", { n })) : "";
}
