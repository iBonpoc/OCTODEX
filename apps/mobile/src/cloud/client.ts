import "react-native-url-polyfill/auto";
import { sessionStore } from "./sessionStore";
import { guardedFetch, storedSession } from "./storedSession";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Platform } from "react-native";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config/backend";

/** One Supabase client for the whole app. The session is kept in the phone's protected store (sessionStore.ts, #1634);
 *  the web — localStorage. */
export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // #5370: a signed-in person's request never goes out as a stranger's while the sign-in waits to be renewed
  global: { fetch: guardedFetch(SUPABASE_PUBLISHABLE_KEY, () => storedSession(supabase.auth)) },
  auth: {
    storage: sessionStore,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
    // #1822: «Продолжить с Google» comes back with a one-time code, exchanged by this app only (the verifier is in its
    // storage) — never tokens in the address. Nothing else here goes through a link (sign-in is a code, spec 52)
    flowType: "pkce",
  },
});
