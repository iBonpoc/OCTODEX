// «Удалить аккаунт» — the Deno entry of the edge function (7а-2a, S22; docs/specs/19 §6.7). The logic is in handler.ts.
// Deployed by .github/workflows/release.yml after the migrations; verify_jwt = true (supabase/config.toml).
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { CLEARED_METADATA, handleDelete } from "./handler.ts";
import { appleSecrets } from "../_shared/apple.ts";
import { drainStorageQueue } from "../erase-storage/handler.ts";
import { storageDeps } from "../erase-storage/deps.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req: Request) => {
  const res = await handleDelete(
    { method: req.method, header: (n) => req.headers.get(n), text: () => req.text() },
    {
      userOf: async (jwt) => (await admin.auth.getUser(jwt)).data.user?.id ?? null,
      deleteAsUser: async (jwt, confirm, closeCompanies) => {
        // the person's own client: the RPC runs with THEIR rights and auth.uid()
        const asUser = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
        const { data, error } = await asUser.rpc("delete_account", { p_confirm: confirm, p_close_companies: closeCompanies });
        return { data, error: error ? { message: error.message, code: error.code, details: error.details } : null };
      },
      closeSignIn: async (uid) => {
        // the sign-up name lives in user_metadata; the soft delete does not clear it (security-check №6)
        const upd = await admin.auth.admin.updateUserById(uid, { user_metadata: { ...CLEARED_METADATA } });
        if (upd.error) return { error: { message: upd.error.message } };
        const { error } = await admin.auth.admin.deleteUser(uid, true);
        return { error: error ? { message: error.message } : null };
      },
      // in the background: the answer to the person never waits for Storage (EdgeRuntime keeps the worker until it ends)
      eraseStorage: async () => {
        const job = drainStorageQueue(storageDeps(admin)).catch(() => {});
        (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(job);
      },
      // #3395 step 2a: the Apple token (service role; the token never leaves this process)
      apple: {
        secrets: (clientId) => appleSecrets((n) => Deno.env.get(n), clientId),
        tokenOf: async (uid) => {
          const { data, error } = await admin.rpc("apple_token_get", { p_user: uid });
          if (error) throw new Error("apple_token_get");
          const row = (data as { client_id: string; refresh_token: string }[] | null)?.[0];
          return row ? { clientId: row.client_id, refreshToken: row.refresh_token } : null;
        },
        drop: async (uid, failedCode) => {
          const { error } = await admin.rpc("apple_token_drop", { p_user: uid, p_failed_code: failedCode ?? null });
          if (error) throw new Error("apple_token_drop");
        },
        fail: async (uid, code) => {
          const { error } = await admin.rpc("apple_revoke_failed", { p_user: uid, p_code: code });
          if (error) throw new Error("apple_revoke_failed");
        },
        fetch: (url, init) => fetch(url, init),
      },
      log: (m) => console.warn(m),
    },
  );
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
});
