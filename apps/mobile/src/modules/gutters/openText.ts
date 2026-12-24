/** #5314: «Не выбрано: профиль, цвет» in words. Pure (`t` — the reader's language). */
import type { DictKey } from "@/i18n";
import type { OpenChoices } from "./canvas/undecided";

type Tr = (key: DictKey, p?: Record<string, string | number>) => string;
const word = (t: Tr, s: string) => t(`mod.gutters.open.w.${s}` as DictKey);
/** whose and what: «gutter — профиль, цвет · downspout — вид»; the same on both is said once: «цвет» */
export const openList = (t: Tr, o: OpenChoices): string =>
  o.run.join() === o.ds.join() ? o.run.map((x) => word(t, x)).join(", ") : [o.run.length ? `gutter — ${o.run.map((x) => word(t, x)).join(", ")}` : "", o.ds.length ? `downspout — ${o.ds.map((x) => word(t, x)).join(", ")}` : ""].filter(Boolean).join(" · ");
/** one line over the canvas, whole on 390 beside «Выбрать»: the one word, else how many questions */
export function openShort(t: Tr, o: OpenChoices): string {
  const words = [...new Set([...o.run, ...o.ds].map((x) => word(t, x)))];
  return t("mod.gutters.open.title", { what: words.length > 1 ? String(o.run.length + o.ds.length) : words.join(", ") });
}
