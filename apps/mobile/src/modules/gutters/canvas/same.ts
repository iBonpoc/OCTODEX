/**
 * «Сделать одинаковыми» (#4508, founder 16.12: «…объединить, сделать одинаковыми»): every gutter put up (or every downspout pipe put up)
 * of another kind takes the picked one — through the same rules as a change by hand in the panel (`setRunAttrs` / `setDsAttrs`: the
 * size fitted to the profile, the hanger of the family, the elbows of the shape), so the estimate counts it as if the person did it.
 * One drawing back — one step of «Назад» and the toast's «Вернуть» (rule 5). Pure.
 */
import { dsVariant, runVariant } from "./checks";
import { setDsAttrs, setRunAttrs } from "./edit";
import type { Choices } from "../settings";
import type { Drawing } from "../geometry";

/** the gutters: every one put up that is not of `key` («profile:size») becomes it */
export function sameGutters(d: Drawing, key: string, ch?: Choices): Drawing {
  const [profile, size] = key.split(":");
  if (!profile || !size) return d;
  let out = d;
  for (const r of d.runs) {
    if (r.attrs.install === false || runVariant(r) === key) continue;
    // the profile first (its size and hanger are fitted to it), then the size of the picked kind
    out = setRunAttrs(out, r.id, { profile: profile as never }, ch);
    out = setRunAttrs(out, r.id, { size }, ch);
  }
  return out;
}

/** the downspouts: every pipe put up on a gutter put up that is not of `key` («shape:style:size») becomes it */
export function sameDownspouts(d: Drawing, key: string, ch?: Choices): Drawing {
  const [shape, dsStyle, size] = key.split(":");
  if (!shape || !dsStyle || !size) return d;
  const live = new Set(d.runs.filter((r) => r.attrs.install !== false).map((r) => r.id));
  let out = d;
  for (const x of d.downspouts) {
    // #495 а PR-2: a rain chain is no pipe — «сделать одинаковыми» leaves it and the pipe stored under it (П49 С6)
    if (x.outletOnly || x.chain || x.install === false || !live.has(x.runId) || dsVariant(x) === key) continue;
    out = setDsAttrs(out, x.id, { shape: shape as never, dsStyle: dsStyle as never }, ch);
    out = setDsAttrs(out, x.id, { size }, ch);
  }
  return out;
}
