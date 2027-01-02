import type { DepositSetting, Discount } from "@octo/estimating-engine";

/**
 * The totals' rows «Скидка / Налог / Депозит» in one line each (DS §8.7а): the word · «%» «$» · the value · the sum, without a sheet. What
 * the value is counted in now, and what a press on the other way writes.
 */
export type TotalsMode = "pct" | "off" | "fixed";

export const discountMode = (d: Discount): TotalsMode => (!d ? "off" : d.kind === "pct" ? "pct" : "fixed");
export const depositMode = (d: DepositSetting): TotalsMode => (d.kind === "none" ? "off" : d.kind);

/** #5571: an empty field is «none» — a discount or a deposit of 0 is none, whichever way it was counted in */
export const zeroDiscount = (d: NonNullable<Discount>): boolean => (d.kind === "pct" ? Number(d.value) === 0 : d.cents === 0);
export const noZeroDiscount = (d: Discount): Discount => (d && zeroDiscount(d) ? null : d);
export const zeroDeposit = (d: DepositSetting): boolean => (d.kind === "none" ? true : d.kind === "pct" ? d.bps === 0 : d.cents === 0);
export const noZeroDeposit = (d: DepositSetting): DepositSetting => (zeroDeposit(d) ? { kind: "none" } : d);

/** what a row had in «%» and in «$» while the editor is open: «Выкл.» and back brings the typed value back (CRM review of #2454) */
export type ModeMemo<T> = Partial<Record<"pct" | "fixed", T>>;

/** what to remember of a value before the switch moves off it */
export function remember<T extends { kind: string } | null>(memo: ModeMemo<NonNullable<T>>, now: T): ModeMemo<NonNullable<T>> {
  if (!now || (now.kind !== "pct" && now.kind !== "fixed")) return memo;
  return { ...memo, [now.kind]: now };
}

/** emptied by hand: what was there is not to come back with a press of a square — a discount nobody typed again would change the client's sum */
export function forget<T extends { kind: string }>(memo: ModeMemo<T>, kind: "pct" | "fixed"): ModeMemo<T> {
  const { [kind]: _gone, ...rest } = memo;
  return rest as ModeMemo<T>;
}

/** a discount switched to % or $: what it had there before in this editor, else empty (the person types it; a number of our own would change
 *  the client's sum by itself) */
export function discountFor(mode: TotalsMode, now: Discount, memo: ModeMemo<NonNullable<Discount>> = {}): Discount {
  if (mode === discountMode(now)) return now;
  return mode === "off" ? null : noZeroDiscount(memo[mode] ?? null);
}

/** a deposit switched to % or $: what it had before, else empty — the same way (a new estimate brings the company's own) */
export function depositFor(mode: TotalsMode, now: DepositSetting, memo: ModeMemo<DepositSetting> = {}): DepositSetting {
  if (mode === depositMode(now)) return now;
  return mode === "off" ? { kind: "none" } : noZeroDeposit(memo[mode] ?? { kind: "none" });
}

/** what the rows offer: the tax — «%» alone (a tax as a sum is the engine's, #2404); none of them is an empty field */
export const TAX_MODES: readonly TotalsMode[] = ["pct"];
export const MONEY_MODES: readonly TotalsMode[] = ["pct", "fixed"];

/** the rows of the totals that take a typed value */
export type TotalsRow = "discount" | "tax" | "deposit";

/**
 * #2455: while a totals field is typed in, the phone's keyboard is up and the pinned bar with «Итого» is hidden (DS §8.9) — the new
 * total must stay in sight. iOS carries it in the keyboard's own bar (`"bar"`: InputAccessoryView, always right above the keys);
 * elsewhere it is a line under the row being typed in (`"note"`). `null` — nothing to add (not typing here, or no keyboard: the
 * pinned bar shows the total itself). Pure; unit-tested in test/totalsTyping.test.ts.
 */
export function totalWhileTyping(o: { typing: TotalsRow | null; row: TotalsRow; keyboard: boolean; os: string }): "bar" | "note" | null {
  if (!o.keyboard || o.typing !== o.row) return null;
  return o.os === "ios" ? "bar" : "note";
}
