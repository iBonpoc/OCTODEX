import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import { supabase } from "./client";

/**
 * «Продолжить с Apple» / «Продолжить с Google» (#1822, docs/specs/52-sign-in.md §15, вариант Б).
 * Apple — the native sheet on iPhone/iPad (Face ID): expo-apple-authentication → signInWithIdToken with a nonce.
 * Google — the system browser window (ASWebAuthenticationSession / Custom Tabs) with PKCE: one way for iOS, Android and
 * the site, no Google native library and no weakened nonce check.
 * Apple on the site and Android needs Apple's web secret (#3396) — until then there is no Apple button there.
 * An answer: null — signed in; "cancel" — the person closed the sheet or the window (silence, not an error);
 * "redirect" — the site left for Google (it comes back to /auth/callback); anything else — the error's text.
 */

export type SocialResult = null | "cancel" | "redirect" | string;

/** the path Google comes back to: the app's scheme on a phone, the site's own page on the web */
export const CALLBACK_PATH = "auth/callback";
export const NATIVE_CALLBACK = `gorix://${CALLBACK_PATH}`;

/** which buttons the screen shows (С1): Apple only where its native sheet is; Google everywhere */
export function socialButtons(o: { os: string; appleAvailable: boolean }): { apple: boolean; google: boolean } {
  return { apple: o.os === "ios" && o.appleAvailable, google: true };
}

/** a random nonce for Apple (С2): Apple gets its sha256 (in the token), Supabase gets the raw one and checks the pair */
export async function appleNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = Crypto.getRandomBytes(32);
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  return { raw, hashed };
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
  // the provider is switched off in the project, or this address may not come back (a PR preview): not the person's fault
  if (m.includes("not enabled") || m.includes("unsupported provider") || m.includes("redirect")) return "c1822.err.off";
  return "c1822.err.failed";
}

const isCancel = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code ?? "";
  return code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED";
};

export async function signInApple(): Promise<SocialResult> {
  // required lazily: the module exists only in a build that has it (not on the web)
  const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");
  const { raw, hashed } = await appleNonce();
  let cred: import("expo-apple-authentication").AppleAuthenticationCredential;
  try {
    cred = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (e) {
    if (isCancel(e)) return "cancel";
    return (e as Error)?.message || "apple";
  }
  if (!cred.identityToken) return "apple: no token";
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: cred.identityToken, nonce: raw });
  if (error) return error.message;
  const name = appleName(cred.fullName);
  // the first sign-in only, and never over a name the person has (an account linked by the same email keeps its own)
  if (name && !data.user?.user_metadata?.full_name) await supabase.auth.updateUser({ data: { full_name: name } }).catch(() => {});
  return null;
}

export async function signInGoogle(): Promise<SocialResult> {
  if (Platform.OS === "web") {
    // the site leaves for Google and comes back to /auth/callback?code=… (the client exchanges it: detectSessionInUrl)
    const origin = typeof location !== "undefined" ? location.origin : "";
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/${CALLBACK_PATH}` } });
    return error ? error.message : "redirect";
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: NATIVE_CALLBACK, skipBrowserRedirect: true },
  });
  if (error || !data?.url) return error?.message ?? "google";
  const WebBrowser = require("expo-web-browser") as typeof import("expo-web-browser");
  const r = await WebBrowser.openAuthSessionAsync(data.url, NATIVE_CALLBACK);
  if (r.type !== "success") return "cancel";
  return finishCallback(r.url);
}

/** the code of the callback → a session (PKCE: the verifier is in this app's storage) */
export async function finishCallback(url: string): Promise<SocialResult> {
  const p = parseCallback(url);
  if (!p) return "cancel";
  if ("error" in p) return p.error;
  const { error } = await supabase.auth.exchangeCodeForSession(p.code);
  return error ? error.message : null;
}
