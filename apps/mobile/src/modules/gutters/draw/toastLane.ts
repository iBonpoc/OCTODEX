/**
 * Where a toast stands on the canvas (#3895; #3830 п.10, design-reviewer + crm-reviewer 09.12): in the row of the summary chips, which step
 * aside while it is on. The lane above the screen's bottom is the bottom column's height less the chips' block and the gap under it — the
 * toast lands right over the toolbar, where the chips were; never below the screen's bottom.
 */
export function toastLane(columnH: number, chipsH: number, gap: number): number {
  return chipsH > 0 ? Math.max(0, columnH - chipsH - gap) : columnH;
}
