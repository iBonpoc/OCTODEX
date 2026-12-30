/**
 * e2e 5527 — #5505 п.3: two refused changes of estimates wait; a card of «Главная» leads to «Разобрать» with that very one on top.
 * С9. ДАНО две отклонённые правки КОГДА на «Главной» жмут вторую карточку ТОГДА на «Разобрать» сверху она и с кнопкой выбора; «Все 2» — очередь как обычно.
 * A refused change exists only for a signed-in person: the server is put in by the browser (page.route), as e2e 53701.
 */
const UID = "a5527000-0000-4000-8000-000000000001";
const CO = "c5527000-0000-4000-8000-000000000001";
const CU = "d5527000-0000-4000-8000-000000000001";
const AUTH = "sb-kgiaxygsjkyiquhjbxdg-auth-token";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5527", user };
  const PROPERTY = "e5527000-0000-4000-8000-000000000001";
  const card = (id, at) => ({ id, owner: { userId: UID, companyId: CO }, kind: "estimate.save", what: "estimate", href: `/estimate/${id}`, at, reason: "estimate_changed_meanwhile", estimateEdit: { title: id, customerId: CU, propertyId: PROPERTY, doc: { options: [] } } });
  const at = new Date().toISOString();
  // before the routes are on: with them Playwright drops a bare /favicon.ico (e2e 53701)
  await h.seed("octo.cloud.v1.rejected", [card("rej-first", at), card("rej-second", at)]);
  await p.route("**/*.supabase.co/**", async (route) => {
    const u = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships")
      return /company_id=eq\./.test(u.search)
        ? json([{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }])
        : json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (u.pathname === "/rest/v1/customers") return json([{ id: CU, company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }]);
    return json([]);
  });
  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5527")) return;
    localStorage.setItem("e2e5527", "1");
    localStorage.setItem(k, v);
  }, [AUTH, JSON.stringify(session)]);
  await h.go("/today");
  const second = p.getByTestId("today-queue-card").locator("visible=true").nth(1);
  await second.waitFor({ timeout: 30000 });
  await second.getByTestId("today-queue-card-open").click({ position: { x: 20, y: 12 } });
  await tid("triage-top-rej-rej-second").waitFor({ timeout: 8000 });
  await tid("rejected-choose-rej-second").waitFor({ timeout: 8000 });
  await h.shot("asked-on-top");
  await p.goBack();
  await tid("home-attention-all").click();
  await tid("triage-top-rej-rej-first").waitFor({ timeout: 8000 });
};
