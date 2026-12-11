/** #4186 (DS А12 «Разрешения», З26): no camera on the phone — the sheet, never the library silently. */
import { describe, expect, it } from "vitest";
import { photoPickRoute } from "../src/features/photoPickRoute";

describe("photoPickRoute — where «take a photo» goes (#4186)", () => {
  it("the camera allowed — the camera (phone and web)", () => {
    for (const os of ["ios", "android", "web"]) expect(photoPickRoute(os, { granted: true })).toBe("camera");
  });
  it("the phone, the camera refused or the answer lost — the sheet «Нужен доступ к камере», not the library", () => {
    for (const os of ["ios", "android"]) {
      expect(photoPickRoute(os, { granted: false })).toBe("ask");
      expect(photoPickRoute(os, null)).toBe("ask");
      expect(photoPickRoute(os, undefined)).toBe("ask");
    }
  });
  it("the web without the camera — the file picker, as before (no «Снять фото» on the web, DS А12)", () => {
    expect(photoPickRoute("web", { granted: false })).toBe("library");
    expect(photoPickRoute("web", null)).toBe("library");
  });
});
