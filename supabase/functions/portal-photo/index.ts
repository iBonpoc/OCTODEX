// portal-photo — the Deno entry of the edge function (#5555 PR 4, docs/specs/46-doc-photos.md §5.2). The logic is in handler.ts.
// Deployed by .github/workflows/release.yml after the migrations; verify_jwt = false (supabase/config.toml): the client has no
// account — the /p/ token is the key, checked in public.portal_photo_open. No secret of its own.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { handlePhoto, readUpTo, type Opened } from "./handler.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req: Request) => {
  const res = await handlePhoto(
    { method: req.method, header: (n) => req.headers.get(n), text: () => req.text() },
    {
      open: async (token, page) => {
        const { data, error } = await admin.rpc("portal_photo_open", { p_token: token, p_page: page });
        if (error) throw new Error(`db ${error.code ?? ""}`);
        return data as Opened | null;
      },
      read: async (path, max) => {
        const { data, error } = await admin.storage.from("files").download(path).asStream();
        return error || !data ? null : await readUpTo(data, max);
      },
      log: (m) => console.warn(m),
    },
  );
  return new Response(res.body, { status: res.status, headers: res.headers });
});
