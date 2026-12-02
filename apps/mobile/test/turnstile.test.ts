import { describe, expect, it } from "vitest";
import { TURNSTILE_SITE_KEY, TURNSTILE_TEST_KEY, turnstileKey, turnstileLanguage } from "../src/features/turnstile";

// #3313: where the request page shows Cloudflare Turnstile — only where its key works; elsewhere the form sends without it
describe("turnstileKey", () => {
  const web = { web: true, preview: false };
  it("С1: the key's own hosts get the real key", () => {
    expect(turnstileKey({ ...web, host: "gorix.expo.app" })).toBe(TURNSTILE_SITE_KEY);
    expect(turnstileKey({ ...web, host: "gorix.app" })).toBe(TURNSTILE_SITE_KEY);
    expect(turnstileKey({ ...web, host: "GORIX.EXPO.APP" })).toBe(TURNSTILE_SITE_KEY);
  });
  it("С2: a PR preview, a local build, a look-alike host — no widget (Cloudflare would refuse the host)", () => {
    for (const host of ["gorix--pr3313.expo.app", "localhost", "127.0.0.1", "gorix.expo.app.evil.com", "octodex.expo.app", "", undefined]) {
      expect(turnstileKey({ ...web, host }), String(host)).toBeNull();
    }
  });
  it("С3: the contractor's preview of the page and the native app — no widget, even on the key's host", () => {
    expect(turnstileKey({ web: true, preview: true, host: "gorix.expo.app" })).toBeNull();
    expect(turnstileKey({ web: false, preview: false, host: "gorix.expo.app" })).toBeNull();
  });
  it("С4: the browser runs use Cloudflare's always-pass test key, never the real one; preview still wins", () => {
    expect(turnstileKey({ ...web, host: "localhost", forced: true })).toBe(TURNSTILE_TEST_KEY);
    expect(turnstileKey({ web: true, preview: true, host: "localhost", forced: true })).toBeNull();
  });
});

describe("turnstileLanguage", () => {
  it("the widget speaks the form's language", () => {
    expect(turnstileLanguage("es")).toBe("es");
    expect(turnstileLanguage("ru")).toBe("ru");
    expect(turnstileLanguage("en")).toBe("en");
    expect(turnstileLanguage("fr")).toBe("en");
  });
});
