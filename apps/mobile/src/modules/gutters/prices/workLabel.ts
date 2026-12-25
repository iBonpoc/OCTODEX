/** «Монтаж gutter · 1 этаж»: a work by its attributes, never «st 1» (#5428); a part — its item's own name. */
import type { CatalogItem } from "@/data/types";
import type { DictKey } from "@/i18n";

export function workLabel(it: Pick<CatalogItem, "kind" | "attributes">, t: (key: DictKey, p?: Record<string, string | number>) => string): string | undefined {
  const work = it.attributes?.work;
  if (it.kind !== "labor" || !work) return undefined;
  const story = it.attributes?.story;
  return [t(`mod.gutters.pr.w.${work}` as DictKey), ...(story ? [t("mod.gutters.attr.storyMenu", { n: story })] : [])].join(" · ");
}
