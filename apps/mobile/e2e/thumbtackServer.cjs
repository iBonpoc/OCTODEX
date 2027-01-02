/** #5582: the fake server of the Thumbtack specs. The keys here are invented. */
const UID = "a5582000-0000-4000-8000-000000000001";
const CO = "c5582000-0000-4000-8000-000000000001";
const SRC = "55582000-0000-4000-8000-000000000001";
const KEY = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
const TOKEN = "gxk_invented-by-e2e-5582-not-a-key";
const DAY = 86_400_000;

exports.UID = UID;
exports.CO = CO;
exports.SRC = SRC;
exports.TOKEN = TOKEN;
/**
 * Playwright stamps every step of the page's clock with Date.now() and counts from the stamps when a page is opened again; the clock itself was
 * installed by the real Date (run.cjs installClock). A step stamped by the specs' moved Date threw the next page hours away, by the real hour of the run.
 */
const realStamps = (clock) => {
  for (const k of ["fastForward", "runFor"]) {
    const step = clock[k].bind(clock);
    clock[k] = async (...a) => {
      const moved = global.Date;
      const base = Object.getPrototypeOf(moved);
      if (base === Function.prototype) return step(...a);
      global.Date = base;
      try { return await step(...a); } finally { global.Date = moved; }
    };
  }
};
exports.cloud = async (h) => {
  const p = h.page;
  realStamps(p.clock);
  const server = { up: true, role: "owner", endpoints: [], signals: [], events: [], prev: {}, made: [], rotated: [], set: [], refuse: "", /** «Новая ссылка» is refused with these words */ refuseNew: "", /** «Проверить» (#5663): what was asked, and how the function answers: "" by the row, "busy", "gone", "cut"; `hold` — a promise it waits for */ checks: [], check: "", hold: null };
  const hint = (token) => token.slice(-4);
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
    if (u.pathname.endsWith("/functions/v1/lead-intake/check")) {
      const { id } = req.postDataJSON();
      server.checks.push({ id, auth: req.headers().authorization ?? "" });
      if (server.hold) await server.hold;
      if (server.check === "cut") return route.abort("internetdisconnected");
      const e = server.check === "gone" ? undefined : server.endpoints.find((x) => x.id === id);
      const say = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      return server.check === "busy" ? say(503, { ok: false, code: "busy" }) : e ? say(200, { ok: true, state: e.enabled ? "ready" : "off" }) : say(404, { ok: false, code: "not_found" });
    }
    if (table === "intake_endpoint_create") {
      const body = req.postDataJSON();
      server.made.push(body);
      if (server.refuse) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: server.refuse, code: "P0001" }) });
      const id = `ee582000-0000-4000-8000-00000000000${server.endpoints.length + 1}`;
      server.endpoints.push({ id, kind: "webhook", source_id: body.p_source_id, enabled: true, token_hint: hint(TOKEN), sms_consent_enabled: false, made_for: body.p_made_for ?? null, daily_limit: 100, rotated_at: null, created_at: iso(await now()) });
      return json({ id, token: TOKEN });
    }
    if (table === "intake_endpoint_rotate") {
      const body = req.postDataJSON();
      if (server.refuseNew) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: server.refuseNew, code: "P0001" }) });
      server.rotated.push(body);
      const e = server.endpoints.find((x) => x.id === body.p_endpoint_id);
      e.rotated_at = iso(await now());
      if (body.p_stop_old === false) server.prev[e.id] = iso((await now()) + 30 * DAY);
      else delete server.prev[e.id];
      const token = `${TOKEN}-${server.rotated.length + 1}`;
      e.token_hint = hint(token);
      return json({ id: e.id, token });
    }
    if (table === "intake_endpoint_set") {
      const body = req.postDataJSON();
      server.set.push(body);
      const e = server.endpoints.find((x) => x.id === body.p_endpoint_id);
      if (body.p_enabled !== null && body.p_enabled !== undefined) e.enabled = body.p_enabled;
      return json(null);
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
  /** the person comes back from Thumbtack: the tab is shown again, or (`focus`) two windows stood side by side */
  const back = (how = "tab") => p.evaluate((k) => void (k === "tab" ? document.dispatchEvent(new Event("visibilitychange")) : window.dispatchEvent(new Event("focus"))), how);

  return { server, now, iso, signal, open, back };
};
