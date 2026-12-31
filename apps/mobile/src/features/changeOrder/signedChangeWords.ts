/** #5522: what a person is told about a change of the signed work before the client is asked, and the question on leaving it. Pure: test/signedChangeWords5522.test.ts */
import type { DictKey } from "@/i18n";
import type { ConfirmAsk } from "@/ui/confirmLayout";
import type { ChangeOrderLine } from "@/data/types";
import type { boughtAlready, SignedChangeDoc, SignedCheck, SignedLeft } from "./signedChange";

type Say = (key: DictKey, p?: Record<string, string | number>) => string;
export type Bought = ReturnType<typeof boughtAlready>[number];
export interface SignedNote { id: string; tone: "warn" | "info"; text: string; /** it is put right in the price list */ prices?: true }

/** the document's own lines (the discount, what is kept) stand in it in the client's language (rule 7) — the sheet is the person's: his words. A part — its name */
export function madeLineText(t: Say, l: ChangeOrderLine): string {
  const role = l.made?.role;
  if (role === "part" || !role) return `${l.name} × ${l.quantity}${l.unit && l.unit !== "ea" ? `\u00a0${l.unit}` : ""}`;
  const name = role === "keep" ? t(l.unitPriceCents < 0 ? "chg.signed.keepBack" : "chg.signed.keep") : t("chg.signed.discount", { pct: /([\d.,]+)\s*%/.exec(l.name)?.[1] ?? "" });
  return l.taxable ? name : t("chg.signed.untaxed", { name });
}

/** «Downspout 10 ft, Elbow A 3»: the first word of the item's name says enough, unless two of them begin with it */
export const boughtText = (list: readonly Bought[]): string => {
  const first = (name: string) => name.split(/\s·\s/)[0]!;
  return list.map((b) => `${list.filter((x) => first(x.name) === first(b.name)).length > 1 ? b.name : first(b.name)} ${b.qty}${b.unit && b.unit !== "ea" ? `\u00a0${b.unit}` : ""}`).join(", ");
};

const CHECKS: Record<SignedCheck, SignedNote["tone"]> = { no_price: "warn", how_it_went: "warn", by_hand: "warn", recounted: "warn", today: "info" };
const LEFT: Record<SignedLeft["why"], SignedNote["tone"]> = { unit: "warn", no_line: "info", not_taken: "info" };

/** one line of words for each thing to look at, with the parts it is about: what stops first, then what to check, then what is only told */
export function signedNotes(t: Say, doc: Pick<SignedChangeDoc, "lines" | "checks" | "left">, drifted: boolean): SignedNote[] {
  const nameOf = new Map(doc.lines.map((l) => [l.id, l.name])), list = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].join(", ");
  const notes: SignedNote[] = [];
  const put = (id: string, tone: SignedNote["tone"], names: string) => { if (names) notes.push({ id, tone, text: t(`chg.sig.${id}` as DictKey, { list: names }), ...(id === "no_price" ? { prices: true as const } : {}) }); };
  for (const [why, tone] of Object.entries(CHECKS) as [SignedCheck, SignedNote["tone"]][]) put(why, tone, list(doc.checks.filter((c) => c.why === why).map((c) => nameOf.get(c.lineId))));
  if (drifted) notes.push({ id: "drifted", tone: "warn", text: t("chg.sig.drifted") });
  for (const [why, tone] of Object.entries(LEFT) as [SignedLeft["why"], SignedNote["tone"]][]) put(why, tone, list(doc.left.filter((x) => x.why === why).map((x) => x.name)));
  return [...notes.filter((n) => n.tone === "warn"), ...notes.filter((n) => n.tone === "info")];
}

/** «‹» with a change the client has not agreed to: nothing is lost in silence. The way back is the «✕» (DS Б3) */
export const leaveAsk = (t: Say, what: string): ConfirmAsk => ({
  title: t("chg.sig.leave.title"),
  text: t("chg.sig.leave.text", { what }),
  close: t("sheet.keepEditing"),
  testID: "chg-leave",
  actions: [
    { key: "drop", label: t("chg.sig.leave.drop"), tone: "danger", testID: "chg-leave-drop" },
    { key: "keep", label: t("chg.sig.leave.keep"), tone: "primary", testID: "chg-leave-keep" },
  ],
});
