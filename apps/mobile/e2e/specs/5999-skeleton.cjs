/**
 * #5132 (DS §13 «Скелетон»): a skeleton only while there is nothing to show.
 * 1) a signed-in phone that has not read the company yet: «Клиенты» and «Главная» show the skeleton — not «пусто», not zero tiles;
 * 2) the company read — the content; 3) the phone has the copy — no skeleton while the server is read again;
 * 4) the client's page /p/ while the server answers. The server is put in by the browser (page.route, no network), the answers of
 * the company's read are held until the spec lets them go.
 */
const UID = "a5132000-0000-4000-8000-000000000001";
const CO = "c5132000-0000-4000-8000-000000000001";
exports.run = async (h) => {
  const p = h.page;
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  const gate = () => {
    let release = () => {};
    const wait = new Promise((r) => (release = r));
    return { wait, release };
  };
  let company = gate();
  let portal = gate();
  await p.route("**/*.supabase.co/**", async (route) => {
    const u = new URL(route.request().url());
    const q = u.search;
    if (u.pathname.startsWith("/auth/v1/user")) return json(route, { id: UID, email: "sam@e2e.test", aud: "authenticated", role: "authenticated" });
    if (u.pathname === "/rest/v1/rpc/legal_status") return json(route, { ok: true });
    if (u.pathname.startsWith("/rest/v1/rpc/portal_")) {
      await portal.wait;
      return json(route, null);
    }
    if (u.pathname === "/rest/v1/users") return json(route, { deleted_at: null, full_name: "Sam Carter", locale: "en" });
    if (u.pathname === "/rest/v1/memberships" && /user_id=eq\./.test(q) && !/company_id=eq\./.test(q))
      return json(route, [{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    // the company's own read: held
    if (/company_id=eq\./.test(q) || u.pathname === "/rest/v1/companies") {
      await company.wait;
      if (u.pathname === "/rest/v1/companies") return json(route, [{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
      if (u.pathname === "/rest/v1/memberships") return json(route, [{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test" } }]);
      if (u.pathname === "/rest/v1/customers") return json(route, [{ id: "d5132000-0000-4000-8000-000000000001", company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }]);
      return json(route, []);
    }
    return json(route, []);
  });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`;
  await p.context().addInitScript(
    ({ jwt, exp, UID }) => {
      if (localStorage.getItem("sb-kgiaxygsjkyiquhjbxdg-auth-token")) return;
      localStorage.setItem(
        "sb-kgiaxygsjkyiquhjbxdg-auth-token",
        JSON.stringify({ access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5132", user: { id: UID, email: "sam@e2e.test", aud: "authenticated" } }),
      );
    },
    { jwt, exp, UID },
  );
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const gone = (id) => p.waitForFunction((x) => ![...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id, { timeout: 8000 });

  // 1. nothing on the phone yet
  await h.go("/clients");
  await seen("clients-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("clients-empty")) === 0, "not «пусто» while the company is on its way");
  h.expect((await seen("clients-skeleton").getAttribute("aria-label")) === "Загрузка…", "a screen reader hears «Загрузка…»");
  await h.shot("clients");
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("today-tiles")) === 0 && (await count("company-setup")) === 0, "«Главная»: no zero tiles and no «настройте компанию» before the read");
  await h.shot("home");

  // 2. the company read
  company.release();
  await seen("today-attention").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "the company's client");
  h.expect((await count("clients-skeleton")) === 0, "no skeleton with data");

  // 3. the copy is on the phone: the server read again, held — the data at once, no skeleton
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("octo.cloud") && localStorage.getItem(k).includes("Maria Lopez")), null, { timeout: 8000 });
  company = gate();
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "the phone's copy at once");
  h.expect((await count("clients-skeleton")) === 0, "data on the device is never covered");
  company.release();

  // 4. a page from the server
  await h.go("/p/tok_e2e5132_waiting_0123456789");
  await seen("portal-skeleton").waitFor({ timeout: 8000 });
  await h.shot("portal");
  portal.release();
  await seen("portal-retry").waitFor({ timeout: 8000 });
  await gone("portal-skeleton");
};
