// «apple-token» — the Deno entry (#3395, docs/specs/52-sign-in.md §15.9). The logic is in handler.ts.
// Deployed by .github/workflows/release.yml; verify_jwt = true (supabase/config.toml).
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { handleAppleToken } from "./handler.ts";
import { appleSecrets } from "../_shared/apple.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req: Request) => {
  const res = await handleAppleToken(
    { method: req.method, header: (n) => req.headers.get(n), text: () => req.text() },
    {
      userOf: async (jwt) => (await admin.auth.getUser(jwt)).data.user?.id ?? null,
      appleSubsOf: async (uid) => {
        const { data, error } = await admin.auth.admin.getUserById(uid);
        if (error) throw new Error("user");
        // provider_id is the Apple sub: supabase-js 2.x gives it as identity.id (identity_id is the uuid), identity_data.sub too
        return (data.user?.identities ?? [])
          .filter((i) => i.provider === "apple")
          .flatMap((i) => [i.id, (i.identity_data as { sub?: unknown } | undefined)?.sub])
          .filter((x): x is string => typeof x === "string" && x.length > 0);
      },
      tryNow: async (uid) => {
        const { data, error } = await admin.rpc("apple_token_try", { p_user: uid });
        if (error) throw new Error("try");
        return data === true;
      },
      save: async (uid, clientId, token) => {
        const { error } = await admin.rpc("apple_token_save", { p_user: uid, p_client_id: clientId, p_token: token });
        if (error) throw new Error("save");
      },
      secrets: appleSecrets((n) => Deno.env.get(n)),
      fetch: (url, init) => fetch(url, init),
      log: (m) => console.warn(m),
    },
  );
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
});
