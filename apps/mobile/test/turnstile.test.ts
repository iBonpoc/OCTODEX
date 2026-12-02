import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerGate, TURNSTILE_SITE_KEY, TURNSTILE_TEST_KEY, TURNSTILE_WAIT_MS, turnstileKey, turnstileLanguage } from "../src/features/turnstile";

// #3313: where the request page shows Cloudflare Turnstile — only where its key works; elsewhere the form sends without it
describe("turnstileKey", () => {
  const web = { web: true, preview: false };
  it("С1: the key's own hosts get the real key", () => {
    expect(turnstileKey({ ...web, host: "gorix.expo.app" })).toBe(TURNSTILE_SITE_KEY);
    expect(turnstileKey({ ...web, host: "GORIX.EXPO.APP" })).toBe(TURNSTILE_SITE_KEY);
  });
  it("С2: a PR preview, a local build, a look-alike host — no widget (Cloudflare would refuse the host)", () => {
    // gorix.app: the key has it, the server does not take requests from it yet (#3347) — no widget there until both do
    for (const host of ["gorix.app", "gorix--pr3313.expo.app", "localhost", "127.0.0.1", "gorix.expo.app.evil.com", "octodex.expo.app", "", undefined]) {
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

// the answer and the sends waiting for it: «Send» never hangs, never sends a spent answer, never loses a widget's work
describe("AnswerGate", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("С5: a send waits for a widget still solving and gets its answer", async () => {
    const g = new AnswerGate("loading");
    const p = g.take();
    expect(g.waiting).toBe(true);
    g.answer("tok-1");
    await expect(p).resolves.toBe("tok-1");
    expect(g.waiting).toBe(false);
    await expect(g.take()).resolves.toBe("tok-1"); // answered: no wait
  });
  it("С6: a widget that never answers — the send goes after the wait without an answer (held for a person), nothing left waiting", async () => {
    const g = new AnswerGate("loading");
    const p = g.take();
    vi.advanceTimersByTime(TURNSTILE_WAIT_MS - 1);
    expect(g.waiting).toBe(true);
    vi.advanceTimersByTime(1);
    await expect(p).resolves.toBeUndefined();
    expect(g.waiting).toBe(false);
  });
  it("С7: a widget that fails releases the waiting send at once; later sends do not wait", async () => {
    const g = new AnswerGate("loading");
    const p = g.take();
    g.fail();
    await expect(p).resolves.toBeUndefined();
    await expect(g.take()).resolves.toBeUndefined();
    expect(g.waiting).toBe(false);
  });
  it("С8: an expired answer is not sent; the send waits for the fresh one", async () => {
    const g = new AnswerGate("loading");
    g.answer("old");
    g.expire();
    const p = g.take();
    g.answer("fresh");
    await expect(p).resolves.toBe("fresh");
  });
  it("С9: after a failed send the answer is spent and the widget reset — but a widget still solving is left alone", () => {
    const g = new AnswerGate("loading");
    expect(g.spend()).toBe(false); // still solving: keep its work
    g.answer("tok");
    expect(g.spend()).toBe(true);
    expect(g.token).toBeUndefined();
    expect(g.state).toBe("loading");
    g.fail();
    expect(g.spend()).toBe(false); // a failed widget is not reset by us (Cloudflare retries itself)
  });
  it("С10: the page goes away (or a new theme/language redraws the widget) — a waiting send goes now, no timer left", async () => {
    const g = new AnswerGate("loading");
    const p = g.take();
    g.off();
    await expect(p).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    const h = new AnswerGate("loading");
    h.answer("a");
    h.begin(); // redrawn: the old answer is gone
    expect(h.token).toBeUndefined();
  });
  it("tells the page when to redraw (the wait line appears and goes)", async () => {
    let n = 0;
    const g = new AnswerGate("loading", () => n++);
    const p = g.take();
    expect(n).toBe(1);
    g.answer("t");
    await p;
    expect(n).toBeGreaterThanOrEqual(3); // state + the wait ended
  });
});
