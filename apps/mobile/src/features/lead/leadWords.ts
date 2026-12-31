/**
 * #5091: «что нужно клиенту» — one place for every reader. A lead may hold it in three fields: `message` (the words, what is
 * written now), and from before `service` («Своими словами») and `serviceItemId` (a service of the catalog). Order: message →
 * service → the item's name, without repeats. Nothing is rewritten until the office changes the text itself. Pure, no React.
 */
import type { CatalogItem, Lead } from "@/data/types";

type Asked = Pick<Lead, "message" | "service" | "serviceItemId">;

const parts = (l: Partial<Asked>, catalog: readonly Pick<CatalogItem, "id" | "name">[] = []): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const item = l.serviceItemId ? catalog.find((x) => x.id === l.serviceItemId)?.name : undefined;
  for (const raw of [l.message, l.service, item]) {
    const s = (raw ?? "").trim();
    const key = s.toLowerCase().replace(/\s+/g, " ");
    if (!s || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
};

/** all of it, each on its line — the card and the field of the window */
export const leadWords = (l: Partial<Asked>, catalog?: readonly Pick<CatalogItem, "id" | "name">[]): string => parts(l, catalog).join("\n");

/** the scope of the visit booked from the lead: the same words as one line of the scope, none — empty */
export const leadScope = (l: Partial<Asked>, catalog?: readonly Pick<CatalogItem, "id" | "name">[]): string[] => {
  const w = leadWords(l, catalog);
  return w ? [w] : [];
};

/** one line for a row: the first of them */
export const leadWordsShort = (l: Partial<Asked>, catalog?: readonly Pick<CatalogItem, "id" | "name">[]): string => (parts(l, catalog)[0] ?? "").replace(/\s+/g, " ");

/**
 * What the window writes about the words: nothing while the text is as it was shown; a changed text goes to `message`, and the old
 * `service` / `serviceItemId` are cleared (they are in that text already) — «Вернуть» brings all three back.
 */
export function leadWordsPatch(shown: string, typed: string): { message: string; service: undefined; serviceItemId: undefined } | Record<string, never> {
  return typed.trim() === shown.trim() ? {} : { message: typed.trim(), service: undefined, serviceItemId: undefined };
}
