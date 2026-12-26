/**
 * #4186 (DS А12 «Разрешения», З26): where a «take a photo» goes, by the camera permission's answer.
 *  - the phone, the camera allowed — the camera;
 *  - the phone, not allowed (refused, or asked and closed) — the sheet «Нужен доступ к камере» (open the settings / choose from the
 *    photos): never the library silently;
 *  - the web (no camera permission of its own; DS А12 «На вебе „Снять фото“ нет») — as before: the camera when the browser says yes,
 *    else the file picker.
 * Pure: the platform and the answer in, the way out.
 */
/**
 * #5473: what a press on «Фото» opens. The phone — the sheet «Снять фото» / «Выбрать из галереи»; a browser on an Android phone
 * too (its Chrome may offer no camera for a picker without `capture`); the other browsers (iPhone, desktop) — the file picker at
 * once, with no `capture` (the browser itself offers its camera or the photos; `capture` would open only the camera).
 */
export function photoSource(os: string, userAgent: string = globalThis.navigator?.userAgent ?? ""): "sheet" | "library" {
  if (os !== "web") return "sheet";
  return /Android/i.test(userAgent) ? "sheet" : "library";
}

export type PhotoPickRoute = "camera" | "library" | "ask";

export function photoPickRoute(os: string, perm: { granted?: boolean } | null | undefined): PhotoPickRoute {
  if (perm?.granted) return "camera";
  return os === "web" ? "library" : "ask";
}
