import { Platform } from "react-native";
import { supabase } from "./client";

/**
 * «Продолжить с Apple» / «Продолжить с Google» (#1822, docs/specs/52-sign-in.md §15, вариант Б).
 * Apple — the native sheet on iPhone/iPad (Face ID): expo-apple-authentication → signInWithIdToken with a nonce.
 * Google — the system browser window (ASWebAuthenticationSession / Custom Tabs) with PKCE: one way for iOS, Android and
 * the site, no Google native library and no weakened nonce check.
 * Apple on the site and Android needs Apple's web secret (#3396) — until then there is no Apple button there.
 * An answer: null — signed in; "cancel" — the person closed the sheet or the window (silence, not an error);
 * "redirect" — the site left for Google (it comes back to /auth/callback); anything else — the error's text.
 * The native modules and the Supabase calls come in as `deps` (the tests pass fakes; the app — the real ones, loaded on
 * the tap: expo-apple-authentication / expo-web-browser exist only in a build that has them).
 */

export type SocialResult = null | "cancel" | "redirect" | string;

/** the path Google comes back to: the app's scheme on a phone, the site's own page on the web */
export const CALLBACK_PATH = "auth/callback";
export const NATIVE_CALLBACK = `gorix://${CALLBACK_PATH}`;

/** a PR preview of the site (gorix--<id>.expo.app): not in Supabase's return list — Google would land on the main site */
const PREVIEW_HOST = /^gorix--[a-z0-9-]+\.expo\.app$/i;

/** which buttons the screen shows (С1): each only where it can work — Apple's native sheet, the system window for Google (`hasGoogleWindow`); the site —
 *  Google everywhere but a PR preview */
export function socialButtons(o: { os: string; appleAvailable: boolean; googleWindow: boolean; host?: string | null }): { apple: boolean; google: boolean } {
  return { apple: o.os === "ios" && o.appleAvailable, google: o.os === "web" ? !PREVIEW_HOST.test(o.host ?? "") : o.googleWindow };
}

/**
 * #5455: this phone's build has the system window. An update over the air reaches a build made before expo-web-browser was added (TestFlight of
 * 25.11), and `require` of a package whose native module is missing CLOSES the app: Metro reports it as fatal, no catch sees it. So ask first.
 */
export const hasGoogleWindow = (has: (name: string) => unknown = (name) => (require("expo") as typeof import("expo")).requireOptionalNativeModule(name)): boolean => {
  try {
    return !!has("ExpoWebBrowser");
  } catch {
    return false;
  }
};

type Bytes = (n: number) => Uint8Array;
type Sha256 = (s: string) => Promise<string>;
const realCrypto = () => {
  const Crypto = require("expo-crypto") as typeof import("expo-crypto");
  return {
    bytes: ((n) => Crypto.getRandomBytes(n)) as Bytes,
    sha256: ((s) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s)) as Sha256,
  };
};

/** a random nonce for Apple (С2): Apple gets its sha256 (in the token), Supabase gets the raw one and checks the pair */
export async function appleNonce(c: { bytes: Bytes; sha256: Sha256 } = realCrypto()): Promise<{ raw: string; hashed: string }> {
  const raw = Array.from(c.bytes(32), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed: await c.sha256(raw) };
}

/** what came back to the callback (С3): a PKCE code, an error, or nothing (closed) */
export function parseCallback(url: string | null | undefined): { code: string } | { error: string } | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  // the error may come in the query or after # (the provider's or Supabase's own)
  const hash = new URLSearchParams(u.hash.startsWith("#") ? u.hash.slice(1) : u.hash);
  const get = (k: string) => u.searchParams.get(k) ?? hash.get(k);
  // «Cancel» on Google's own page comes back as access_denied: the person said no — silence, as a closed window
  if (get("error") === "access_denied") return null;
  const error = get("error_description") ?? get("error");
  if (error) return { error: error.slice(0, 200) };
  const code = get("code");
  return code ? { code } : null;
}

/** Apple's name comes only on the first sign-in (С4): the words that came, or null — never an empty name over a kept one */
export function appleName(n: { givenName?: string | null; familyName?: string | null } | null | undefined): string | null {
  const s = [n?.givenName, n?.familyName].map((x) => (x ?? "").trim()).filter(Boolean).join(" ");
  return s ? s.slice(0, 120) : null;
}

/** a refusal of Apple / Google → the words of the app (rule 7): blocked and no network as for the code, the rest — one line */
export type SocialErrKey = "auth.err.blocked" | "auth.err.network" | "c1822.err.off" | "c1822.err.failed";
export function socialError(message: string): SocialErrKey {
  const m = message.toLowerCase();
  if (m.includes("banned")) return "auth.err.blocked";
  if (m.includes("failed to fetch") || m.includes("network") || m.includes("fetch failed") || m.includes("load failed")) return "auth.err.network";
  // the provider is switched off in the project: not the person's fault
  if (m.includes("not enabled") || m.includes("unsupported provider")) return "c1822.err.off";
  return "c1822.err.failed";
}

const isCancel = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code ?? "";
  return code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED";
};

export interface AppleDeps {
  nonce: () => Promise<{ raw: string; hashed: string }>;
  /** Apple's sheet: the hashed nonce in, the token and (first time only) the name out */
  sheet: (hashedNonce: string) => Promise<{ identityToken: string | null; authorizationCode?: string | null; fullName?: { givenName?: string | null; familyName?: string | null } | null }>;
  /** Supabase: the token with the RAW nonce → a session; the user's id and kept name */
  signIn: (token: string, rawNonce: string) => Promise<{ error: string | null; userId?: string; keptName?: string | null; email?: string | null }>;
  /** the name to the profile (public.users) — only when the profile has none of its own */
  saveName: (userId: string, name: string, email: string | null) => Promise<void>;
  /** #3395 (spec 52 §15.9 п.1): the one-time code to the server, which keeps Apple's refresh token for the revoke on deletion */
  sendCode: (code: string) => Promise<unknown>;
}

const realApple = (): AppleDeps => {
  const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
  return {
    nonce: () => appleNonce(),
    sheet: (hashed) =>
      Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL], nonce: hashed }),
    signIn: async (token, raw) => {
      const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token, nonce: raw });
      return { error: error?.message ?? null, userId: data.user?.id, keptName: data.user?.user_metadata?.full_name ?? null, email: data.user?.email ?? null };
    },
    saveName: async (userId, name, email) => {
      // the profile row is made by the server at the first sign-in with the email as its name (core.sql tg_handle_new_auth_user):
      // a name the person gave is never overwritten — only an empty one or the address itself
      const { data } = await supabase.from("users").select("full_name").eq("id", userId).maybeSingle();
      const now = ((data as { full_name?: string | null } | null)?.full_name ?? "").trim();
      if (now && now.toLowerCase() !== (email ?? "").toLowerCase()) return;
      await supabase.from("users").update({ full_name: name }).eq("id", userId);
      await supabase.auth.updateUser({ data: { full_name: name } });
    },
    sendCode: (code) => supabase.functions.invoke("apple-token", { body: { code } }),
  };
};

export async function signInApple(d: AppleDeps = realApple()): Promise<SocialResult> {
  const { raw, hashed } = await d.nonce();
  let cred: Awaited<ReturnType<AppleDeps["sheet"]>>;
  try {
    cred = await d.sheet(hashed);
  } catch (e) {
    if (isCancel(e)) return "cancel";
    return (e as Error)?.message || "apple";
  }
  if (!cred.identityToken) return "apple: no token";
  const r = await d.signIn(cred.identityToken, raw);
  if (r.error) return r.error;
  // fire and forget: a failure never breaks the sign-in (the next Apple sign-in brings a new code — С1)
  if (cred.authorizationCode) void Promise.resolve().then(() => d.sendCode(cred.authorizationCode!)).catch(() => {});
  const name = appleName(cred.fullName);
  // the first sign-in only, never over a name the account has (a failure here does not undo the sign-in)
  if (name && r.userId && !r.keptName) await d.saveName(r.userId, name, r.email ?? null).catch(() => {});
  return null;
}

export interface GoogleDeps {
  web: boolean;
  origin: string;
  /** Supabase: the authorize address (the PKCE verifier is kept by the client); on the web it also leaves the page */
  start: (redirectTo: string, skipRedirect: boolean) => Promise<{ url?: string; error: string | null }>;
  /** the system window: the address it came back with, or null when closed */
  window: (url: string, returnTo: string) => Promise<string | null>;
  exchange: (code: string) => Promise<string | null>;
}

const exchangeCode = async (code: string) => (await supabase.auth.exchangeCodeForSession(code)).error?.message ?? null;

const realGoogle = (): GoogleDeps => ({
  web: Platform.OS === "web",
  origin: Platform.OS === "web" && typeof location !== "undefined" ? location.origin : "",
  start: async (redirectTo, skipBrowserRedirect) => {
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect } });
    return { url: data?.url ?? undefined, error: error?.message ?? null };
  },
  window: async (url, returnTo) => {
    if (!hasGoogleWindow()) throw new Error("google: no system window in this build");
    const WebBrowser = require("expo-web-browser") as typeof import("expo-web-browser");
    const r = await WebBrowser.openAuthSessionAsync(url, returnTo);
    return r.type === "success" ? r.url : null;
  },
  exchange: exchangeCode,
});

export async function signInGoogle(d: GoogleDeps = realGoogle()): Promise<SocialResult> {
  if (d.web) {
    // the site leaves for Google and comes back to /auth/callback?code=… (the client exchanges it: detectSessionInUrl)
    const r = await d.start(`${d.origin}/${CALLBACK_PATH}`, false);
    return r.error ?? "redirect";
  }
  const r = await d.start(NATIVE_CALLBACK, true);
  if (r.error || !r.url) return r.error ?? "google";
  const back = await d.window(r.url, NATIVE_CALLBACK);
  if (!back) return "cancel";
  return finishCallback(back, d.exchange);
}

// one code is exchanged once: on Android the window AND the app's own link may both get gorix://auth/callback?code=…
const exchanged = new Set<string>();

/** the code of the callback → a session (PKCE: the verifier is in this app's storage); a code taken already — silence */
export async function finishCallback(url: string, exchange: GoogleDeps["exchange"] = exchangeCode): Promise<SocialResult> {
  const p = parseCallback(url);
  if (!p) return "cancel";
  if ("error" in p) return p.error;
  if (exchanged.has(p.code)) return "cancel";
  exchanged.add(p.code);
  return (await exchange(p.code)) ?? null;
}
