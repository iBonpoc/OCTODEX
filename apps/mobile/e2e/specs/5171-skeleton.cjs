/**
 * #5132 (DS §13 «Скелетон»): a skeleton only while there is nothing to show.
 * 1) a signed-in phone that has not read the company yet: «Клиенты» and «Главная» show the skeleton — not «пусто», not zero tiles;
 * 2) the company read — the content; 3) the phone has the copy — no skeleton while the server is read again;
 * 4) the client's page /p/ while the server answers; 5) the office's day with a visit: the top grows down, the rows are as high as
 * the skeleton's; 6) the technician's «Главная» has its own shape. In the first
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
  // the company's records; the specs' clock stands at noon of the company's day
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 2 * 3600e3).toISOString();
  const end = new Date(Date.now() + 4 * 3600e3).toISOString();
  const CU = "d5132000-0000-4000-8000-000000000001";
  const PR = "d5132000-0000-4000-8000-000000000002";
  const JOB = "d5132000-0000-4000-8000-000000000003";
  const VISIT = "d5132000-0000-4000-8000-000000000004";
  const EST = "d5132000-0000-4000-8000-000000000005";
  const VER = "d5132000-0000-4000-8000-000000000006";
  let withVisit = false;
  const rows = (table) =>
    ({
      memberships: [{ user_id: UID, role, status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test" } }],
      customers: [{ id: CU, company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }],
      properties: [{ id: PR, company_id: CO, customer_id: CU, address_line1: "12 Oak St", address_city: "Pasadena" }],
      // money of an ordinary day without anything to act on: an estimate sent today and a payment of today
      estimates: [{ id: EST, company_id: CO, customer_id: CU, property_id: PR, title: "Gutters", status: "sent", current_version_id: VER, sent_version_id: VER }],
      estimate_versions: [{ id: VER, estimate_id: EST, totals: { total: 250000 }, sent_at: now }],
      payments: [{ id: "d5132000-0000-4000-8000-000000000007", company_id: CO, customer_id: CU, amount_cents: 40000, method: "cash", status: "succeeded", received_at: now, received_by: UID }],
      jobs: withVisit ? [{ id: JOB, company_id: CO, customer_id: CU, property_id: PR, title: "Gutter install", status: "scheduled", created_at: now }] : [],
      visits: withVisit ? [{ id: VISIT, company_id: CO, job_id: JOB, property_id: PR, status: "scheduled", starts_at: later, ends_at: end, created_at: now }] : [],
      visit_assignees: withVisit ? [{ visit_id: VISIT, user_id: UID, created_at: now }] : [],
    })[table] ?? [];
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
      return json(route, rows(u.pathname.split("/").pop()));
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
  const desktop = h.layout.width >= 1280;
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("today-money")) === 0 && (await count("today-setup")) === 0, "«Главная»: no money and no «Настройка» before the read");
  const box = async (id) => await seen(id).boundingBox();
  const same = (was, is, what, keys = ["x", "y", "width", "height"]) =>
    h.expect(keys.every((k) => Math.abs(was[k] - is[k]) <= 2), `${what}: skeleton ${JSON.stringify(was)}, loaded ${JSON.stringify(is)}`);
  /** where the blocks stand: «Дальше»'s height and the way from its top to the block under it */
  const places = async (nextId, underId) => {
    const [n, u] = [await box(nextId), await box(underId)];
    return { h: n.height, x: n.x, y: n.y, w: n.width, step: u.y - n.y };
  };
  const noJump = (was, is, screen) => same(was, is, `«${screen}»: no jump`, ["h", "x", "y", "w", "step"]);
  // the shape of what comes (#5124): «Дальше», «Сегодня у бригад», «Деньги»; the desktop — «Деньги» left, the crews right
  const [crews, money] = [await box("today-skeleton-crews"), await box("today-skeleton-money")];
  h.expect((await count("today-skeleton-visit")) === 3 && (await count("today-skeleton-money-row")) === 3, "three visits, three rows of money");
  if (desktop) {
    h.expect((await count("today-skeleton-next")) === 0 && crews.x > money.x + money.width && Math.abs(crews.y - money.y) <= 2, "the desktop: two columns, no «Дальше»");
  } else {
    const next = await box("today-skeleton-next");
    h.expect(next.y < crews.y && crews.y < money.y, "«Дальше», «Сегодня у бригад», «Деньги» in this order");
  }
  await h.shot("home");
  const moneyRow = await box("today-skeleton-money-row");
  const officeWas = desktop ? undefined : await places("today-skeleton-next", "today-skeleton-crews");

  // 2. the company read: a day with no visits
  company.release();
  await seen("today-money").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  if (desktop) {
    same(money, await box("today-money"), "«Деньги» stands where it stood", ["x", "y", "width"]);
    same(crews, await box("today-crews"), "the crews' column stands where it stood", ["x", "y", "width"]);
  } else {
    noJump(officeWas, await places("today-next", "today-money"), "Главная");
    same(crews, await box("today-money"), "the block under «Дальше»", ["x", "width"]);
  }
  same(moneyRow, await box("money-estimates"), "a row of «Деньги»", ["height", "width"]);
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

  // 5. the office's day with a visit: the top is taller and grows down only; the rows are the skeleton's
  withVisit = true;
  company = gate();
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud")).forEach((k) => localStorage.removeItem(k)));
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  const [vCrews, vRow] = [await box("today-skeleton-crews"), await box("today-skeleton-visit")];
  const top = await box(desktop ? "today-skeleton-money" : "today-skeleton-next");
  company.release();
  await seen("crew-row").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  const real = await box("today-next");
  h.expect(real.height > top.height || desktop, `the day with a visit: «Дальше» is taller (${real.height})`);
  same(top, real, "the top starts where it stood", ["x", "y", "width"]);
  same(vRow, await box("crew-row"), "a row of «Сегодня у бригад»", ["width", "height"]);
  if (desktop) same(vCrews, await box("today-crews"), "the crews' column", ["x", "y", "width"]);

  // 6. a technician's new phone: his «Главная» — «Дальше», the tasks, two tiles
  role = "tech";
  withVisit = false;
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

  // 7. the technician's day with a visit: the tiles are drawn (a zero tile is not) — as wide and high as the skeleton's
  withVisit = true;
  company = gate();
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud")).forEach((k) => localStorage.removeItem(k)));
  await h.go("/visits");
  await seen("visits-skeleton").waitFor({ timeout: 8000 });
  const [wNext, wTile] = [await box("visits-skeleton-next"), await box("visits-skeleton-tile")];
  company.release();
  await seen("tile-visits").waitFor({ timeout: 8000 });
  await gone("visits-skeleton");
  same(wNext, await box("visits-next"), "«Дальше» of «Мой день» starts where it stood", ["x", "y", "width"]);
  const realTile = await box("tile-visits");
  same(wTile, realTile, "a tile of «Мой день»", ["width"]);
  // its height follows its words (112 bare, more with «Закрыто N»): the skeleton is never the taller one
  h.expect(realTile.height >= wTile.height - 2, `a tile of «Мой день» is not lower than the skeleton's (${wTile.height} / ${realTile.height})`);
};
