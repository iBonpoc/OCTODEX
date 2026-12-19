import { component, type ThemeColors } from "@octo/design-tokens";

/**
 * The yellow fill's dark edge `accEdge` (#4661, founder 18.12, «Дизайн-аудит GoRix» п.5: «тёмная кромка у жёлтой кнопки всегда»):
 * in both themes, `component.hairline` 1 — on the sun the light theme's yellow button otherwise melts into its card (1,37:1); under
 * the system's «Повышение контраста» (#2935 п.2) it widens to `component.selectedBorder` 2. Was (#2363 F36): only under that setting.
 */
export function accEdgeFrame(c: Pick<ThemeColors, "accEdge">, highContrast: boolean): { borderWidth: number; borderColor: string } {
  const on = c.accEdge !== "transparent";
  return { borderWidth: on ? (highContrast ? component.selectedBorder : component.hairline) : 0, borderColor: on ? c.accEdge : "transparent" };
}
