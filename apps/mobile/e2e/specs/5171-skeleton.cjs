/**
 * #5132 (DS §13 «Скелетон»): a skeleton only while there is nothing to show.
 * 1) a signed-in phone that has not read the company yet: «Клиенты» and «Главная» show the skeleton — not «пусто», not zero tiles;
 * 2) the company read — the content; 3) the phone has the copy — no skeleton while the server is read again;
 * 4) the client's page /p/ while the server answers; 5) the technician's «Главная» has its own shape. In the first
 * `spinnerDelayMs` (300) of a waiting screen there is no skeleton. The server is put in by the browser (page.route, no network), the answers of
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
  let role = "owner";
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
      return json(route, [{ company_id: CO, role, status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    // the company's own read: held
    if (/company_id=eq\./.test(q) || u.pathname === "/rest/v1/companies") {
      await company.wait;
      if (u.pathname === "/rest/v1/companies") return json(route, [{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
      if (u.pathname === "/rest/v1/memberships") return json(route, [{ user_id: UID, role, status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test" } }]);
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
  // when each element first stood on the page (the page's own clock): the delay is read from it, not from the runner's
  await p.context().addInitScript(() => {
    const first = (window.__first = {});
    new MutationObserver(() => {
      for (const e of document.querySelectorAll("[data-testid]")) first[e.getAttribute("data-testid")] ??= performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-testid"] });
  });
  /** the screen stood without the skeleton for most of the delay: the 300 ms start at the screen's first render, before it
   *  reaches the page, so the page sees less of them (a skeleton at once would give ~0) */
  const delayed = async (screen, skeleton) => {
    const gap = await p.evaluate(([a, b]) => window.__first[b] - window.__first[a], [screen, skeleton]);
    h.expect(gap >= 150, `no skeleton for the first 300 ms of «${screen}» (it came after ${Math.round(gap)} ms)`);
  };
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const gone = (id) => p.waitForFunction((x) => ![...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id, { timeout: 8000 });

  // 1. nothing on the phone yet
  await h.go("/clients");
  await seen("clients-skeleton").waitFor({ timeout: 8000 });
  await delayed("clients", "clients-skeleton");
  h.expect((await count("clients-empty")) === 0, "not «пусто» while the company is on its way");
  h.expect((await seen("clients-skeleton").getAttribute("aria-label")) === "Загрузка…", "a screen reader hears «Загрузка…»");
  await h.shot("clients");
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("today-tiles")) === 0 && (await count("company-setup")) === 0, "«Главная»: no zero tiles and no «настройте компанию» before the read");
  // the shape of what comes: «Дальше», then the four low tiles, then the day — as high as the real ones
  const box = async (id) => await seen(id).boundingBox();
  const [next, action, day, tile] = [await box("today-skeleton-next"), await box("today-skeleton-action"), await box("today-skeleton-day"), await box("today-skeleton-tile")];
  h.expect(next.y < action.y && action.y < day.y, "«Дальше», «Требует действия», «Сегодня у бригад» in this order");
  h.expect((await count("today-skeleton-tile")) === 4 && Math.abs(tile.height - 100) <= 2, `four low tiles (${tile.height})`);
  await h.shot("home");
  /** where the blocks stand: «Дальше»'s height and the way from its top to the block under it */
  const places = async (nextId, underId) => {
    const [n, u] = [await box(nextId), await box(underId)];
    return { h: n.height, y: n.y, step: u.y - n.y };
  };
  /** the screen does not jump: «Дальше» is as high as the real one of a day with no visits, the block under it stands where it stood */
  const noJump = (was, is, screen) =>
    h.expect(Math.abs(was.h - is.h) <= 2 && Math.abs(was.y - is.y) <= 2 && Math.abs(was.step - is.step) <= 2, `«${screen}»: no jump (skeleton ${JSON.stringify(was)}, loaded ${JSON.stringify(is)})`);
  const officeWas = await places("today-skeleton-next", "today-skeleton-action");

  // 2. the company read: a day with no visits
  company.release();
  await seen("today-attention").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  noJump(officeWas, await places("today-next", "today-attention"), "Главная");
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
  await delayed("portal-waiting", "portal-skeleton");
  h.expect((await seen("portal-skeleton").getAttribute("aria-label")) === "Loading…", "the client hears «Loading…», not «the estimate»");
  await h.shot("portal");
  portal.release();
  await seen("portal-retry").waitFor({ timeout: 8000 });
  await gone("portal-skeleton");

  // 5. a technician's new phone: his «Главная» — «Дальше», the tasks, two tiles
  role = "tech";
  company = gate();
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud")).forEach((k) => localStorage.removeItem(k)));
  await h.go("/visits");
  await seen("visits-skeleton").waitFor({ timeout: 8000 });
  const [tNext, tasks, tTile] = [await box("visits-skeleton-next"), await box("visits-skeleton-tasks"), await box("visits-skeleton-tile")];
  h.expect(tNext.y < tasks.y && tasks.y < tTile.y && (await count("visits-skeleton-tile")) === 2, "«Дальше», the tasks, two tiles");
  await h.shot("visits");
  const techWas = await places("visits-skeleton-next", "visits-skeleton-tasks");
  company.release();
  await gone("visits-skeleton");
  noJump(techWas, await places("visits-next", "visits-attention"), "Мой день");
};
