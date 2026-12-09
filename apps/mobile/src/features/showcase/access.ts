/** Who sees the design showcase (#1093 → #3379, founder 02.12.2026: «Нет, не показывать, только разработчикам»): only the
 *  developer mode of this device (features/devModeCore.ts) — not a role, not the demo. The row in Settings and the routes
 *  themselves ask the same function; without the mode the address is «Страницы нет». */
export const canSeeShowcase = (devMode: boolean): boolean => devMode;
