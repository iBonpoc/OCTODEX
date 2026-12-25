/** #5314: «Не выбрано: профиль, цвет» in words. Pure (`t` — the reader's language). */
import type { Choices } from "./settings";
import type { DictKey } from "@/i18n";
import { openInSize, type OpenChoices } from "./canvas/undecided";
import { sizeText } from "./sizeText";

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

/** «Материал: Aluminum — из настроек»; the gutter's and the downspout's apart when they differ */
export function materialText(t: (k: DictKey, p?: Record<string, string | number>) => string, ch: Choices): string {
  const name = (m: string) => t(`mod.gutters.attr.m.${m}` as DictKey);
  const what = ch.run.material === ch.ds.material ? name(ch.run.material) : `gutter ${name(ch.run.material)}, downspout ${name(ch.ds.material)}`;
  return t("mod.gutters.open.material", { what });
}
/** a gutter's kind in a document, from the counted drawing (`openForCount`): «5″ K-Style»; the profile open — «не выбрано: профиль»; the size alone — «K-Style · не выбрано: размер» */
export function gutterWord(t: Tr, size: string, profile: string): string {
  const open = openInSize(size);
  if (!open.length) return `${sizeText(size)} ${profile}`;
  const say = t("mod.gutters.open.title", { what: open.map((x) => word(t, x)).join(", ") });
  return open.includes("profile") ? say : `${profile} · ${say.toLowerCase()}`;
}
