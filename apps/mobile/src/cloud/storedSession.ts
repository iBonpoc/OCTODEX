/**
 * #5370: the sign-in kept on this phone, as it is stored. supabase-js answers «no session» when the access token is over (an hour) and there
 * is no network to renew it — though the sign-in is whole and is renewed later. The store is the truth: a sign-in the server refused, and a
 * sign-out, are taken out of it by supabase-js itself. Used to know WHOSE phone it is, never as a proof of rights.
 */
import type { Session } from "@supabase/supabase-js";
import { sessionStore } from "./sessionStore";

/** the stored text → the sign-in; null — none, or a broken one (pure) */
export function parseSession(raw: string | null | undefined): Session | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Session> | null;
    return typeof s?.refresh_token === "string" && s.refresh_token && typeof s.access_token === "string" && typeof s.user?.id === "string" && s.user.id ? (s as Session) : null;
  } catch {
    return null;
  }
}

/** throws when the protected store refuses the read (iOS before the first unlock) — that is not «no sign-in» */
export async function storedSession(auth: unknown): Promise<Session | null> {
  const key = (auth as { storageKey?: string }).storageKey;
  return key ? parseSession(await sessionStore.getItem(key)) : null;
}

/**
 * The sign-in was forgotten here without supabase-js's own «signed out»: the other tabs hear it on its channel, in its form
 * (auth-js 2.118 GoTrueClient: BroadcastChannel(storageKey), `{ event, session }`). A phone has no such channel and no other tabs.
 */
export function tellTabsSignedOut(auth: unknown): void {
  const key = (auth as { storageKey?: string }).storageKey;
  if (!key || typeof BroadcastChannel === "undefined") return;
  try {
    const tabs = new BroadcastChannel(key);
    tabs.postMessage({ event: "SIGNED_OUT", session: null });
    tabs.close();
  } catch {
    // not told: the next read of the companies in that tab finds the sign-in gone
  }
}

/** what a request says instead of going out while the sign-in waits to be renewed: read as «no network» (outboxRetry.classify) */
export const NOT_RENEWED = "Network request failed: the sign-in is not renewed yet";
/** what works without a sign-in: the sign-in itself and the client's page by its link */
const OPEN = /\/auth\/v1\/|\/rest\/v1\/rpc\/portal_/;

/**
 * #5370: with the token over and not renewed supabase-js sends the request with the app's public key — the server sees a stranger: a write is
 * refused («no rights» — five refusals drop the change), a read of the companies answers «none» (which wipes their copies here). Such a
 * request does not go out: it fails as «no network», the change waits in the queue and goes by itself once the sign-in is renewed.
 */
export function guardedFetch(publicKey: string, stored: () => Promise<Session | null>, send: typeof fetch = (i, o) => fetch(i, o)): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!OPEN.test(url)) {
      const bearer = new Headers(init?.headers).get("Authorization");
      const stranger = !bearer || bearer === `Bearer ${publicKey}`;
      if (stranger && (await stored().then(Boolean, () => true))) throw new TypeError(NOT_RENEWED);
    }
    return send(input, init);
  };
}
