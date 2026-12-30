/** #5314: «Не выбрано: профиль, цвет» in words. Pure (`t` — the reader's language). */
import type { Choices } from "./settings";
import type { DictKey } from "@/i18n";
import { anyOpen, openInSize, type OpenChoices } from "./canvas/undecided";
import { shownQtyUnit } from "@/features/estimateDoc";
import { sizeText } from "./sizeText";

type Tr = (key: DictKey, p?: Record<string, string | number>) => string;
const word = (t: Tr, s: string) => t(`mod.gutters.open.w.${s}` as DictKey);
/** a flat list of open words, each said once. The gutter's `profile` and the downspout's `kind` are one word («вид»): together each says
 *  whose it is, so two questions never read as one (#5538) */
export function openWords(t: Tr, keys: readonly string[]): string {
  const own = [...new Set(keys)];
  const both = own.includes("profile") && own.includes("kind");
  return [...new Set(own.map((x) => word(t, both && (x === "profile" || x === "kind") ? `${x}Of` : x)))].join(", ");
}
/** whose and what: «gutter — профиль, цвет · downspout — вид»; the same on both is said once: «цвет» */
export const openList = (t: Tr, o: OpenChoices): string =>
  o.run.join() === o.ds.join() ? o.run.map((x) => word(t, x)).join(", ") : [o.run.length ? `gutter — ${o.run.map((x) => word(t, x)).join(", ")}` : "", o.ds.length ? `downspout — ${o.ds.map((x) => word(t, x)).join(", ")}` : ""].filter(Boolean).join(" · ");
/** after «Сохранить»: the truth in one line — everything chosen (null: the caller's own word), or what is chosen and what is left */
export function chosenText(t: Tr, x: { chosen: OpenChoices; left: OpenChoices }): string | null {
  if (!anyOpen(x.left)) return null;
  const words = [...new Set([...x.chosen.run, ...x.chosen.ds])];
  const what = openList(t, words.length === 1 ? { run: x.chosen.run.length ? x.chosen.run : x.chosen.ds as never, ds: x.chosen.ds.length ? x.chosen.ds : x.chosen.run as never } : x.chosen);
  return t(words.length === 1 ? "mod.gutters.open.left1" : "mod.gutters.open.leftN", { what: what.charAt(0).toLocaleUpperCase() + what.slice(1), left: openList(t, x.left) });
}
/** the estimate counted again took quantities typed by hand from the drawing: what it was and what it is; none — the caller's own word */
export function recountedText(t: Tr, r: readonly { was: string; now: string; unit: string }[] | undefined): string | null {
  // two variants of one estimate say it once
  const xs = [...new Map((r ?? []).map((x) => [JSON.stringify(x), x])).values()];
  if (!xs.length) return null;
  const q = (v: string) => shownQtyUnit(v, xs[0]!.unit);
  return xs.length === 1 ? t("mod.gutters.open.qty1", { was: q(xs[0]!.was), now: q(xs[0]!.now) }) : t("mod.gutters.open.qtyN", { n: xs.length });
}
/** #5377 п.1, #5478: the draft brought up to the drawing BY ITSELF (nobody pressed «Обновить смету») says nothing — it came after
 *  every change of the drawing and covered it. Said as ever: a new estimate, the job's one (`joined`), hand quantities that gave way. */
export const quietAutoUpdate = (r: { updated: boolean; joined?: true; recounted?: readonly unknown[] }): boolean => r.updated && !r.joined && !r.recounted?.length;
/** one line over the canvas, whole on 390 beside «Выбрать»: the one word, else how many questions */
export function openShort(t: Tr, o: OpenChoices): string {
  const keys = [...new Set([...o.run, ...o.ds])];
  return t("mod.gutters.open.title", { what: keys.length > 1 ? String(o.run.length + o.ds.length) : openWords(t, keys) });
}

/** «Материал: Aluminum — из настроек»; the gutter's and the downspout's apart when they differ */
export function materialText(t: (k: DictKey, p?: Record<string, string | number>) => string, ch: Choices): string {
  const name = (m: string) => t(`mod.gutters.attr.m.${m}` as DictKey);
  const what = ch.run.material === ch.ds.material ? name(ch.run.material) : `gutter ${name(ch.run.material)}, downspout ${name(ch.ds.material)}`;
  return t("mod.gutters.open.material", { what });
}
/** a gutter's kind in a document, from the counted drawing (`openForCount`): «5″ · K-Style»; the profile open — «не выбрано: профиль»; the size alone — «K-Style · не выбрано: размер» */
export function gutterWord(t: Tr, size: string, profile: string): string {
  const open = openInSize(size);
  if (!open.length) return `${sizeText(size)} · ${profile}`;
  const say = t("mod.gutters.open.title", { what: open.map((x) => word(t, x)).join(", ") });
  return open.includes("profile") ? say : `${profile} · ${say.toLowerCase()}`;
}
