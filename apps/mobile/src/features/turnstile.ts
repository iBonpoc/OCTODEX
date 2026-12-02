import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * Cloudflare Turnstile on the request page /f/<token> (#3313; founder 01.12.2026 «Защита от спама. Да»). Managed mode: most
 * people see Cloudflare's «Success» line without a tap, a few get one checkbox. The token goes with the request as
 * `captcha`; the server checks it (supabase/functions/lead-intake verifyCaptcha: hostname + action «lead»). A missing or
 * failed answer never drops a request: the database holds it for a person (held / no_captcha) — so the page never blocks
 * a homeowner on the widget.
 *
 * The widget lives only where its site key works and the server takes requests: gorix.expo.app (gorix.app — #3347). A PR preview
 * (gorix--<id>.expo.app), a local build, the contractor's preview of the page and the native app show no widget.
 */

/** public by design (it is in every page's HTML); the secret is TURNSTILE_SECRET of the edge function */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGb31CBfr185vmJ4";
/** the hostnames the key is set up for in Cloudflare (founder, 02.12.2026) that the server also takes requests from */
// gorix.app is in the key too, but the server takes requests only from gorix.expo.app for now (SITE_ORIGIN): it joins here
// together with the server when the site moves there (#3347) — never the widget alone (its answer would be refused)
export const TURNSTILE_HOSTS: readonly string[] = ["gorix.expo.app"];
/** Cloudflare's test key that always passes, on any host — only for the browser runs (e2e), never shipped as the key */
export const TURNSTILE_TEST_KEY = "1x00000000000000000000AA";
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** the server checks this name (handler.ts: v.action === "lead") */
export const TURNSTILE_ACTION = "lead";
/** how long «Send» waits for a widget that is still solving, then sends without (held for a person) */
export const TURNSTILE_WAIT_MS = 8000;

/** the site key for this page, or null — no widget (another host, the contractor's preview, native) */
export function turnstileKey(o: { web: boolean; host: string | undefined; preview: boolean; forced?: boolean }): string | null {
  if (!o.web || o.preview) return null;
  if (o.forced) return TURNSTILE_TEST_KEY;
  const h = (o.host ?? "").toLowerCase();
  return TURNSTILE_HOSTS.includes(h) ? TURNSTILE_SITE_KEY : null;
}

/** the widget's own language codes for the client's languages (Turnstile takes «en», «es», «ru») */
export function turnstileLanguage(lang: string): "en" | "es" | "ru" {
  return lang === "es" || lang === "ru" ? lang : "en";
}

type Api = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string | undefined;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
const api = (): Api | undefined => (globalThis as { turnstile?: Api }).turnstile;

let loading: Promise<void> | null = null;
/** loads Cloudflare's script once per page; a failed load may be tried again */
function loadScript(): Promise<void> {
  if (api()) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT;
    s.async = true;
    s.onload = () => (api() ? resolve() : reject(new Error("no turnstile")));
    s.onerror = () => reject(new Error("turnstile script"));
    document.head.appendChild(s);
  }).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

export type TurnstileState = "off" | "loading" | "ready" | "error";

/**
 * The widget's answer and the sends waiting for it — plain, no React, no DOM (test/turnstile.test.ts).
 * An answer is good once: after a send it is spent; the widget is reset only when it had answered (a widget still solving
 * keeps its work). A send waits at most `waitMs`, then goes with what there is (undefined → held for a person).
 */
export class AnswerGate {
  state: TurnstileState;
  token: string | undefined;
  private waiters = new Set<{ resolve: (t: string | undefined) => void; timer: ReturnType<typeof setTimeout> }>();
  constructor(state: TurnstileState, private onChange: () => void = () => {}, private waitMs = TURNSTILE_WAIT_MS) {
    this.state = state;
  }
  /** a send is waiting for the widget (the page says so under it) */
  get waiting(): boolean {
    return this.waiters.size > 0;
  }
  private set(s: TurnstileState) {
    this.state = s;
    this.onChange();
  }
  private flush(t: string | undefined) {
    const w = [...this.waiters];
    this.waiters.clear();
    for (const x of w) {
      clearTimeout(x.timer);
      x.resolve(t);
    }
    if (w.length) this.onChange();
  }
  /** a widget is being drawn (first time, or again for a new theme or language: its old answer is gone) */
  begin() {
    this.token = undefined;
    this.set("loading");
  }
  answer(t: string) {
    this.token = t;
    this.set("ready");
    this.flush(t);
  }
  /** the answer ran out; Cloudflare fetches a fresh one by itself (refresh-expired: auto) */
  expire() {
    this.token = undefined;
    this.set("loading");
  }
  /** the widget or its script failed: nobody waits for it any more */
  fail() {
    this.token = undefined;
    this.set("error");
    this.flush(undefined);
  }
  /** no widget (another host, preview, native) or the page left it: waiting sends go with what there is */
  off() {
    this.set("off");
    this.flush(this.token);
  }
  take(): Promise<string | undefined> {
    if (this.token || this.state === "off" || this.state === "error") return Promise.resolve(this.token);
    return new Promise((resolve) => {
      const w = {
        resolve,
        timer: setTimeout(() => {
          this.waiters.delete(w);
          this.onChange();
          resolve(this.token);
        }, this.waitMs),
      };
      this.waiters.add(w);
      this.onChange();
    });
  }
  /** after a send that failed: true — reset the widget for a fresh answer (only when it had answered) */
  spend(): boolean {
    if (this.state !== "ready") return false;
    this.token = undefined;
    this.set("loading");
    return true;
  }
}

/**
 * Renders the widget into `slot` (a View: on the web its node is a div) and keeps its answer.
 * `take()` — the answer for a send (see AnswerGate); `spent()` — after a send that failed; `waiting` — a send waits for it.
 */
export function useTurnstile(slot: RefObject<unknown>, o: { siteKey: string | null; theme: "light" | "dark"; lang: string }) {
  const [, bump] = useState(0);
  const gate = useRef<AnswerGate | null>(null);
  if (!gate.current) gate.current = new AnswerGate(o.siteKey ? "loading" : "off", () => bump((n) => n + 1));
  const g = gate.current;
  const widget = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!o.siteKey || typeof document === "undefined") return void g.off(); // native has no document
    let gone = false;
    g.begin();
    loadScript()
      .then(() => {
        const el = slot.current as unknown as HTMLElement | null;
        const t = api();
        if (gone || !el || !t) return;
        widget.current = t.render(el, {
          sitekey: o.siteKey,
          action: TURNSTILE_ACTION,
          theme: o.theme,
          language: turnstileLanguage(o.lang),
          size: "flexible",
          callback: (v: string) => g.answer(v),
          "expired-callback": () => g.expire(),
          "error-callback": () => g.fail(),
        });
      })
      .catch(() => {
        if (!gone) g.fail(); // the script did not load (blocked, offline): the page still sends, held for a person
      });
    return () => {
      gone = true;
      const id = widget.current;
      widget.current = undefined;
      if (id) api()?.remove(id);
    };
  }, [o.siteKey, o.theme, o.lang, slot, g]);
  // the page goes away: a send still waiting goes now with what there is, no timer left behind
  useEffect(() => () => g.off(), [g]);

  const take = useCallback(() => g.take(), [g]);
  const spent = useCallback(() => {
    if (g.spend() && widget.current) api()?.reset(widget.current);
  }, [g]);
  return { state: g.state, waiting: g.waiting, take, spent };
}
