/**
 * #5132 (DS §13 «Скелетон»): a skeleton only while there is nothing to show.
 * 1) a signed-in phone that has not read the company yet: «Клиенты» and «Главная» show the skeleton — not «пусто», not zero tiles;
 * 2) the read hangs — after `actionTimeoutMs` the error block with «Повторить», never an endless skeleton; the read fails — the
 * same block at once, never an empty «Главная»; 3) the company read — the content dissolves in; 4) the phone has the copy — no
 * skeleton while the server is read again; 5) the client's page /p/ while the server answers; 6) the office's and the technician's
 * day with a visit: the top grows down only. The skeleton is a low «Дальше» and one block; a screen reader hears it once. In the first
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
  // the company's read gets no connection (as a phone that lost the network mid-way)
  let failing = false;
  // …or the server answers «500»
  let broken = false;
  let reads = 0;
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
      if (u.pathname === "/rest/v1/customers") reads += 1;
      if (failing) return route.abort("internetdisconnected");
      if (broken) return route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"boom"}' });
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
  // what a screen reader is told: every text that lands in a live region
  await p.context().addInitScript(() => {
    const said = (window.__said = []);
    new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes) {
          const el = n.nodeType === 1 ? n : n.parentElement;
          if (el?.closest("[aria-live]") && n.textContent) said.push(n.textContent);
        }
    }).observe(document, { subtree: true, childList: true });
  });
  const saidTimes = (words) => p.evaluate((w) => window.__said.filter((x) => x === w).length, words);
  const forget = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud")).forEach((k) => localStorage.removeItem(k)));
  /** the opacity the block is seen with, frame by frame from now (its own and its parents') */
  const watchFade = (id) =>
    p.evaluate((id) => {
      const seen = (window.__fade = []);
      const frame = () => {
        const e = document.querySelector(`[data-testid="${id}"]`);
        if (e) {
          let o = 1;
          for (let n = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
          seen.push(o);
        }
        if (seen.length < 40) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, id);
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
  h.expect((await saidTimes("Загрузка…")) === 1, `«Загрузка…» is announced once (${await saidTimes("Загрузка…")})`);
  await h.shot("clients");
  const desktop = h.layout.width >= 1280;

  // 2a. the read hangs: not a skeleton for ever — after `actionTimeoutMs` (10 s) the error and «Повторить»
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("today-money")) === 0 && (await count("today-setup")) === 0, "«Главная»: no money and no «Настройка» before the read");
  await seen("today-load-failed").waitFor({ timeout: 20000 });
  const waited = await p.evaluate(() => window.__first["today-load-failed"] - window.__first["today"]);
  h.expect(waited >= 9000, `the error comes after actionTimeoutMs, not at once (${Math.round(waited)} ms)`);
  h.expect((await count("today-skeleton")) === 0 && (await count("today-money")) === 0 && (await count("today-next")) === 0, "the error stands in the content's place");
  await h.expectText(/Повторите чуть позже/, "what to do");
  await h.shot("home-hung");
  const before = reads;
  await seen("today-load-failed-retry").getByRole("button").click();
  for (let i = 0; i < 60 && reads === before; i++) await p.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  h.expect(reads > before, "«Повторить» reads the company again");
  company.release();
  await seen("today-money").waitFor({ timeout: 8000 });
  await gone("today-load-failed");

  // 2b. the read fails: the same block, never an empty «Главная», «пусто» in a list or in the client's card
  await forget();
  failing = true;
  await h.go("/today");
  await seen("company-waiting-retry").waitFor({ timeout: 20000 });
  h.expect((await count("today-money")) === 0 && (await count("today-next")) === 0 && (await count("today-crews")) === 0, "no network: no «Главная» with «no visits»");
  h.expect((await count("today-load-failed")) === 0 && (await count("today-skeleton")) === 0, "one block, not two");
  await h.shot("home-offline");
  failing = false;
  broken = true;
  await forget();
  await h.go("/today");
  await seen("today-load-failed").waitFor({ timeout: 20000 });
  h.expect((await count("today-money")) === 0 && (await count("company-waiting")) === 0, "the server's error: the error block, not «no network»");
  broken = false;
  failing = true;
  await h.go("/clients");
  await seen("clients-load-failed").waitFor({ timeout: 20000 });
  h.expect((await count("clients-empty")) === 0, "a failed read: the list does not say «пусто»");
  await h.shot("clients-failed");
  await h.go(`/client/${CU}`);
  await seen("client-load-failed").waitFor({ timeout: 20000 });
  failing = false;
  await seen("client-load-failed-retry").getByRole("button").click();
  await h.expectText(/Maria Lopez/, "«Повторить» brings the client's card");
  await gone("client-load-failed");

  // 3. the shape of what comes: a low «Дальше» and one block; the data dissolves in
  await forget();
  company = gate();
  await h.go(`/client/${CU}`);
  await seen("client-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("client-load-failed")) === 0, "the client's card: the skeleton while the company is read");
  company.release();
  await h.expectText(/Maria Lopez/, "the client's card");
  await gone("client-skeleton");
  await forget();
  company = gate();
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  const box = async (id) => await seen(id).boundingBox();
  const same = (was, is, what, keys = ["x", "y", "width", "height"]) =>
    h.expect(keys.every((k) => Math.abs(was[k] - is[k]) <= 2), `${what}: skeleton ${JSON.stringify(was)}, loaded ${JSON.stringify(is)}`);
  /** where the blocks stand: «Дальше»'s height and the way from its top to the block under it */
  const places = async (nextId, underId) => {
    const [n, u] = [await box(nextId), await box(underId)];
    return { h: n.height, x: n.x, y: n.y, w: n.width, step: u.y - n.y };
  };
  const noJump = (was, is, screen) => same(was, is, `«${screen}»: no jump`, ["h", "x", "y", "w", "step"]);
  h.expect((await count("today-skeleton-next")) === 1 && (await count("today-skeleton-block")) === 1 && (await count("today-skeleton-row")) === 1, "«Дальше» and one block of one record");
  const [next, block] = [await box("today-skeleton-next"), await box("today-skeleton-block")];
  h.expect(next.y < block.y && Math.abs(next.x - block.x) <= 2, "the block stands under «Дальше»");
  await h.shot("home");
  const officeWas = await places("today-skeleton-next", "today-skeleton-block");
  await watchFade("today-money");
  company.release();
  await seen("today-money").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  await p.waitForFunction(() => window.__fade.length >= 40);
  const fade = await p.evaluate(() => window.__fade);
  h.expect(Math.min(...fade) < 0.9 && fade[fade.length - 1] > 0.99, `the content dissolves in (${Math.min(...fade)} → ${fade[fade.length - 1]})`);
  if (desktop) same(block, await box("today-money"), "«Деньги» keeps its column", ["x", "width"]);
  else {
    noJump(officeWas, await places("today-next", "today-money"), "Главная");
    same(block, await box("today-money"), "the block under «Дальше»", ["x", "width"]);
  }
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "the company's client");
  h.expect((await count("clients-skeleton")) === 0, "no skeleton with data");

  // 4. the copy is on the phone: the server read again, held — the data at once, no skeleton, no error
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("octo.cloud") && localStorage.getItem(k).includes("Maria Lopez")), null, { timeout: 8000 });
  company = gate();
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "the phone's copy at once");
  h.expect((await count("clients-skeleton")) === 0, "data on the device is never covered");
  company.release();

  // 5. a page from the server
  await h.go("/p/tok_e2e5132_waiting_0123456789");
  await seen("portal-skeleton").waitFor({ timeout: 8000 });
  await delayed("portal-waiting", "portal-skeleton");
  h.expect((await seen("portal-skeleton").getAttribute("aria-label")) === "Loading…", "the client hears «Loading…», not «the estimate»");
  h.expect((await saidTimes("Loading…")) === 1, "announced once, in the client's language");
  await h.shot("portal");
  portal.release();
  await seen("portal-retry").waitFor({ timeout: 8000 });
  await gone("portal-skeleton");

  // 6. the office's day with a visit: the top is taller and grows down only; «Дальше» is in the skeleton on every width
  withVisit = true;
  company = gate();
  await forget();
  await h.go("/today");
  await seen("today-skeleton").waitFor({ timeout: 8000 });
  const top = await box("today-skeleton-next");
  const vBlock = await box("today-skeleton-block");
  company.release();
  await seen("crew-row").waitFor({ timeout: 8000 });
  await gone("today-skeleton");
  const real = await box("today-next");
  h.expect(real.height >= top.height, `the day with a visit: «Дальше» is not lower (${top.height} / ${real.height})`);
  same(top, real, "the top starts where it stood", ["x", "y", "width"]);
  const under = await box(desktop ? "today-money" : "today-crews");
  h.expect(under.y >= vBlock.y - 2, `the block under «Дальше» only moves down (${vBlock.y} / ${under.y})`);

  // 7. a technician's new phone: the same shape
  role = "tech";
  withVisit = false;
  company = gate();
  await forget();
  await h.go("/visits");
  await seen("visits-skeleton").waitFor({ timeout: 8000 });
  h.expect((await count("visits-skeleton-next")) === 1 && (await count("visits-skeleton-block")) === 1 && (await count("visits-skeleton-row")) === 1, "«Дальше» and one block");
  await h.shot("visits");
  const techWas = await places("visits-skeleton-next", "visits-skeleton-block");
  company.release();
  await gone("visits-skeleton");
  noJump(techWas, await places("visits-next", "visits-attention"), "Мой день");

  // 8. the technician's day with a visit: the top starts where it stood
  withVisit = true;
  company = gate();
  await forget();
  await h.go("/visits");
  await seen("visits-skeleton").waitFor({ timeout: 8000 });
  const [wNext, wBlock] = [await box("visits-skeleton-next"), await box("visits-skeleton-block")];
  company.release();
  await seen("tile-visits").waitFor({ timeout: 8000 });
  await gone("visits-skeleton");
  same(wNext, await box("visits-next"), "«Дальше» of «Мой день» starts where it stood", ["x", "y", "width"]);
  h.expect((await box("visits-attention")).y >= wBlock.y - 2, "the block under «Дальше» only moves down");
};
// the reads the spec cuts off on purpose
exports.allowConsole = [/^console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/, /^console: Failed to load resource: the server responded with a status of 500 /];
