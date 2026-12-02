import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * Cloudflare Turnstile on the request page /f/<token> (#3313; founder 01.12.2026 «Защита от спама. Да»). Managed mode: most
 * people see Cloudflare's «Success» line without a tap, a few get one checkbox. The token goes with the request as
 * `captcha`; the server checks it (supabase/functions/lead-intake verifyCaptcha: hostname + action «lead»). A missing or
 * failed answer never drops a request: the database holds it for a person (held / no_captcha) — so the page never blocks
 * a homeowner on the widget.
 *
 * The widget lives only where its site key works: the hostnames of the key (gorix.expo.app, gorix.app). A PR preview
 * (gorix--<id>.expo.app), a local build, the contractor's preview of the page and the native app show no widget.
 */

/** public by design (it is in every page's HTML); the secret is TURNSTILE_SECRET of the edge function */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGb31CBfr185vmJ4";
/** the hostnames the key is set up for in Cloudflare (founder, 02.12.2026) */
export const TURNSTILE_HOSTS: readonly string[] = ["gorix.expo.app", "gorix.app"];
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
 * Renders the widget into `slot` (a View: on the web its node is a div) and keeps its answer.
 * `take()` — the answer for a send: waits up to TURNSTILE_WAIT_MS while the widget is still solving, then gives what there is
 * (undefined → the request goes without one and waits for a person). `spent()` — after a send that failed: an answer is good
 * once, the widget gets a fresh one for the retry.
 */
export function useTurnstile(slot: RefObject<unknown>, o: { siteKey: string | null; theme: "light" | "dark"; lang: string }) {
  const [state, setState] = useState<TurnstileState>(o.siteKey ? "loading" : "off");
  const token = useRef<string | undefined>(undefined);
  const stateRef = useRef<TurnstileState>(state);
  const waiters = useRef<((t: string | undefined) => void)[]>([]);
  const widget = useRef<string | undefined>(undefined);
  const set = (s: TurnstileState) => {
    stateRef.current = s;
    setState(s);
  };
  const settle = (t: string | undefined) => {
    token.current = t;
    const w = waiters.current;
    waiters.current = [];
    w.forEach((f) => f(t));
  };

  useEffect(() => {
    if (!o.siteKey || typeof document === "undefined") return void set("off"); // native has no document
    let gone = false;
    set("loading");
    token.current = undefined;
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
          callback: (v: string) => {
            set("ready");
            settle(v);
          },
          "expired-callback": () => {
            token.current = undefined; // Cloudflare fetches a fresh one by itself (refresh-expired: auto)
            set("loading");
          },
          "error-callback": () => {
            set("error");
            settle(undefined);
          },
        });
      })
      .catch(() => {
        if (gone) return;
        set("error"); // the script did not load (blocked, offline): the page still sends, held for a person
        settle(undefined);
      });
    return () => {
      gone = true;
      const id = widget.current;
      widget.current = undefined;
      if (id) api()?.remove(id);
    };
  }, [o.siteKey, o.theme, o.lang, slot]);

  const take = useCallback((): Promise<string | undefined> => {
    if (token.current || stateRef.current === "off" || stateRef.current === "error") return Promise.resolve(token.current);
    return new Promise((resolve) => {
      const done = (t: string | undefined) => {
        clearTimeout(timer);
        resolve(t);
      };
      const timer = setTimeout(() => {
        waiters.current = waiters.current.filter((f) => f !== done);
        resolve(token.current);
      }, TURNSTILE_WAIT_MS);
      waiters.current.push(done);
    });
  }, []);

  const spent = useCallback(() => {
    token.current = undefined;
    if (widget.current && stateRef.current !== "error") {
      set("loading");
      api()?.reset(widget.current);
    }
  }, []);

  return { state, take, spent };
}
