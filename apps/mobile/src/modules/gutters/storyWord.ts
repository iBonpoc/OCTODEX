import type { DictKey } from "@/i18n";

/** #5457 (the founder 25.12: «Что значит ST1?»): the storey in words — «1st story», «2nd story»…; 4 is «4 and up» */
export const storyWord = (t: (key: DictKey) => string, n: number | string): string => t(`mod.gutters.storyN.${Math.min(4, Math.max(1, Number(n) || 1))}` as DictKey);
