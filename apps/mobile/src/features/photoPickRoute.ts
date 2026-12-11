/**
 * #4186 (DS А12 «Разрешения», З26): where a «take a photo» goes, by the camera permission's answer.
 *  - the phone, the camera allowed — the camera;
 *  - the phone, not allowed (refused, or asked and closed) — the sheet «Нужен доступ к камере» (open the settings / choose from the
 *    photos): never the library silently;
 *  - the web (no camera permission of its own; DS А12 «На вебе „Снять фото“ нет») — as before: the camera when the browser says yes,
 *    else the file picker.
 * Pure: the platform and the answer in, the way out.
 */
export type PhotoPickRoute = "camera" | "library" | "ask";

export function photoPickRoute(os: string, perm: { granted?: boolean } | null | undefined): PhotoPickRoute {
  if (perm?.granted) return "camera";
  return os === "web" ? "library" : "ask";
}
