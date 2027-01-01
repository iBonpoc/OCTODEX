/**
 * #5582: «Компания → Лиды → Thumbtack» (/company/intake/thumbtack, DS §8.14).
 * - in the demo: the row in the lead settings, the screen says it connects in a cloud account;
 * - the director: the link is made by the server and shown; «Скопировать и открыть Thumbtack» copies it and opens Thumbtack's page;
 *   «Ждём сигнал…», after two minutes what to check, «Работает» only by the server's mark, then «К лидам»;
 * - later: «Последний лид», a long time without one, «Новая ссылка», the link before that still works / has ended, something not understood;
 * - the office sees the state without buttons, the technician has no way here; no network — a line and «Повторить».
 * The server is put in by the browser (page.route). The key here is invented.
 */
const UID = "a5582000-0000-4000-8000-000000000001";
const CO = "c5582000-0000-4000-8000-000000000001";
const SRC = "55582000-0000-4000-8000-000000000001";
const LEAD = "1e582000-0000-4000-8000-000000000001";
const KEY = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
const TOKEN = "gxk_invented-by-e2e-5582-not-a-key";
const DAY = 86_400_000;
exports.allowConsole = [/^console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/];

exports.run = async (h) => {
  const p = h.page;
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const none = async (ids, where) => {
    for (const id of ids) h.expect((await count(id)) === 0, `${where}: no ${id}`);
  };

  // the demo: the way in, and where it works
  await h.go("/company/leads");
  await seen("thumbtack-entry").click();
  await p.waitForURL(/\/company\/intake\/thumbtack$/, { timeout: 5000 });
  await seen("tt-cloud-only").waitFor({ timeout: 5000 });
  await h.shot("demo");

  // ---- a cloud account ----
  const server = { up: true, role: "owner", endpoints: [], signals: [], events: [], prev: {}, made: [], rotated: [] };
  const now = () => p.evaluate(() => Date.now());
  const iso = (ms) => new Date(ms).toISOString();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const exp = Math.floor(Date.now() / 1000) + 40 * 86400;
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5582", user };
  await h.seed(KEY, session);
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await p.context().addInitScript(() => {
    window.__opened = [];
    window.open = (url) => (window.__opened.push(String(url)), null);
  });
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (!server.up) return route.abort("internetdisconnected");
    const table = u.pathname.split("/").pop();
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/")) return json(user);
    if (table === "legal_status") return json({ ok: true });
    if (table === "intake_endpoint_create") {
      const body = req.postDataJSON();
      server.made.push(body);
      const id = `ee582000-0000-4000-8000-00000000000${server.endpoints.length + 1}`;
      server.endpoints.push({ id, kind: "webhook", source_id: body.p_source_id, enabled: true, token_hint: "-key", daily_limit: 100, rotated_at: null });
      return json({ id, token: TOKEN });
    }
    if (table === "intake_endpoint_rotate") {
      const body = req.postDataJSON();
      server.rotated.push(body);
      const e = server.endpoints.find((x) => x.id === body.p_endpoint_id);
      e.rotated_at = iso(await now());
      server.prev[e.id] = iso((await now()) + 30 * DAY);
      return json({ id: e.id, token: `${TOKEN}-2` });
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (table === "users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (table === "memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search))
      return json([{ company_id: CO, role: server.role, status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (table === "memberships") return json([{ user_id: UID, role: server.role, status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }]);
    if (table === "companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (table === "lead_sources") return json([{ id: SRC, name: "Thumbtack", kind: "marketplace", is_active: true, is_system: true, position: 1 }]);
    if (table === "intake_endpoints") {
      const id = u.searchParams.get("id")?.replace("eq.", "");
      if (id) {
        const row = { prev_valid_until: server.prev[id] ?? null };
        return json(/vnd\.pgrst\.object/.test(req.headers().accept ?? "") ? row : [row]);
      }
      return json(server.role === "office" ? [] : server.endpoints);
    }
    if (table === "intake_signals") return json([...server.signals].sort((a, b) => b.at.localeCompare(a.at)));
    if (table === "intake_events") return json(server.events);
    return json([]);
  });
  const signal = async (kind, ago = 0, more = {}) => {
    server.signals = [{ endpoint_id: server.endpoints[0].id, kind, at: iso((await now()) - ago), by_old_link: false, ...more }];
  };
  const open = () => h.go("/company/intake/thumbtack");

  // 1. nothing yet: the link is made, the steps are pictures, one button
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  h.expect(server.made.length === 1 && server.made[0].p_source_id === SRC && server.made[0].p_kind === "webhook", `one link of the source «Thumbtack» (${JSON.stringify(server.made)})`);
  await h.expectText(/Новые лиды сами появятся в GoRix/, "what it is for");
  await h.expectText(/Что сделать на странице Thumbtack/, "the steps");
  await none(["tt-working", "tt-to-leads", "tt-waiting"], "nothing has come");
  await h.shot("start");

  // the copy did not happen: no «Скопировано», the link with its own «Скопировать», Thumbtack one press away
  await p.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
    document.execCommand = () => false;
  });
  await seen("tt-go").click();
  await seen("tt-nocopy").waitFor({ timeout: 5000 });
  h.expect(!/Скопировано/.test(await h.text()), "not said when nothing was copied");
  await h.shot("no-copy");
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });

  await seen("tt-go").click();
  await h.expectText(/Скопировано/, "said after the copy");
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  const copied = await p.evaluate(() => navigator.clipboard.readText());
  h.expect(copied.endsWith(`/functions/v1/lead-intake/${TOKEN}`), "the whole link is on the clipboard");
  h.expect((await p.evaluate(() => window.__opened)).includes("https://www.thumbtack.com/pro/webhooks/create"), "Thumbtack's page is opened");
  await none(["tt-working"], "a press is not «Работает»");
  await h.shot("wait");

  // two minutes without anything
  await p.clock.fastForward("02:05");
  await seen("tt-why").waitFor({ timeout: 10000 });
  await seen("tt-late").waitFor({ timeout: 5000 });
  await h.shot("fail");

  // opened again: the same link
  await open();
  await seen("tt-link").waitFor({ timeout: 30000 });
  h.expect(server.made.length === 1 && server.rotated.length === 0, "the saved link is used, no new one");

  // opened once more, then the server's mark comes
  await p.locator('[data-testid="tt-go"], [data-testid="tt-open"]').first().click();
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await signal("other");
  await p.clock.runFor(5000);
  await seen("tt-working").waitFor({ timeout: 10000 });
  await h.expectText(/Thumbtack прислал проверку сегодня в/, "what came and when");
  await seen("tt-to-leads").waitFor({ timeout: 5000 });
  await h.shot("ok");
  h.expect((await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.tt.") && localStorage.getItem(k) !== "null").length)) === 0, "the link has left the phone");

  // 2. connected, opened later: the last lead and the rare steps
  await signal("lead", 3600_000);
  server.events = [{ id: "ev1", endpoint_id: server.endpoints[0].id, received_at: server.signals[0].at, status: "accepted", lead_id: LEAD, name: "Maria Lopez" }];
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  await h.expectText(/Maria Lopez/, "the last lead's name");
  await none(["tt-dock", "tt-steps", "tt-link"], "connected: nothing to do");
  await h.shot("connected");
  await seen("tt-show").click();
  await seen("tt-steps").waitFor({ timeout: 5000 });
  await seen("tt-open").waitFor({ timeout: 5000 });
  await none(["tt-link"], "the link is there already");
  await h.shot("steps-open");

  // one more profile: its own link
  await open();
  await seen("tt-add").click();
  await seen("tt-link").waitFor({ timeout: 10000 });
  h.expect(server.made.length === 2, `a second way in (${server.made.length})`);
  await seen("tt-go").waitFor({ timeout: 5000 });
  await h.shot("add");

  // a long time without a lead
  await signal("lead", 23 * DAY);
  server.events[0].received_at = server.signals[0].at;
  await open();
  await seen("tt-stale").waitFor({ timeout: 30000 });
  await h.expectText(/Последний лид 23 дня назад/, "the number of days");
  await h.shot("stale");
  await seen("tt-check").click();
  await seen("tt-why").waitFor({ timeout: 5000 });
  await seen("tt-open").click();
  await seen("tt-waiting").waitFor({ timeout: 5000 });
  await h.shot("check");
  await signal("other");
  await p.clock.runFor(5000);
  await seen("tt-to-leads").waitFor({ timeout: 10000 });

  // 3. «Новая ссылка»: asked first; the one before keeps working
  await signal("lead", 3600_000);
  server.events[0].received_at = server.signals[0].at;
  await open();
  await seen("tt-new").click();
  await h.expectText(/Создать новую ссылку\?/, "asked first");
  await h.shot("new-ask");
  await seen("tt-new-ask").getByRole("button", { name: "Создать", exact: true }).click();
  await seen("tt-note-renew").waitFor({ timeout: 10000 });
  h.expect(server.rotated.length === 1 && server.rotated[0].p_stop_old === false, `the old link is kept (${JSON.stringify(server.rotated)})`);
  await seen("tt-link").waitFor({ timeout: 5000 });
  await seen("tt-go").waitFor({ timeout: 5000 });
  await none(["tt-working"], "the new link has brought nothing yet");
  await h.shot("renew");

  // leads come by the link before
  await signal("lead", 0, { by_old_link: true });
  await open();
  await seen("tt-note-viaOld").waitFor({ timeout: 30000 });
  await seen("tt-link").waitFor({ timeout: 5000 });
  await h.shot("via-old");

  // the link before has ended and nothing came by the new one
  await signal("lead", 31 * DAY);
  server.prev[server.endpoints[0].id] = iso((await now()) - DAY);
  await open();
  await seen("tt-note-dead").waitFor({ timeout: 30000 });
  await seen("tt-go").waitFor({ timeout: 5000 });
  await none(["tt-working", "tt-stale"], "not «Работает»");
  await h.shot("dead");

  // something that was not understood
  delete server.prev[server.endpoints[0].id];
  await signal("unknown");
  await open();
  await seen("tt-note-unreadable").waitFor({ timeout: 30000 });
  await seen("tt-open").waitFor({ timeout: 5000 });
  await none(["tt-working"], "not understood is not «Работает»");
  await h.shot("unreadable");

  // 4. no network: a line and «Повторить»
  server.endpoints[0].rotated_at = null;
  await signal("lead", 3600_000);
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  server.up = false;
  await seen("tt-show").click();
  await seen("tt-open").click();
  await seen("tt-offline").waitFor({ timeout: 10000 });
  await h.shot("offline-line");
  server.up = true;
  await seen("tt-retry").click();
  await seen("tt-offline").waitFor({ state: "detached", timeout: 10000 });

  // 5. the office: the state, no buttons
  server.role = "office";
  await open();
  await seen("tt-working").waitFor({ timeout: 30000 });
  await h.expectText(/Подключает и меняет владелец или администратор/, "who connects");
  await none(["tt-dock", "tt-menu", "tt-link", "tt-steps", "tt-check"], "the office");
  await h.shot("office");
  server.signals = [];
  await open();
  await seen("tt-off").waitFor({ timeout: 30000 });
  await h.shot("office-off");

  // 6. the technician has no way here
  server.role = "tech";
  await open();
  await seen("tt-state").waitFor({ state: "detached", timeout: 30000 });
  await none(["tt-state", "tt-off", "tt-dock", "tt-link"], "the technician");
};
