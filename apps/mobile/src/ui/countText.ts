/** #5644: the number inside a count circle — «99+» past 99; null (no circle) at zero, below it or without a number. Pure. */
export const countText = (n: number | undefined): string | null => (n === undefined || !(n >= 1) ? null : n > 99 ? "99+" : String(Math.floor(n)));
