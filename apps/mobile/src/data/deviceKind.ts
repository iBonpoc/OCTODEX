/** #5505: where the app runs — «в браузере» or «в приложении». Kept in a saved estimate (`doc.savedOn`), so another device can say it. */
export type DeviceKind = "web" | "app";
export const deviceKind = (): DeviceKind => (typeof document !== "undefined" ? "web" : "app");
