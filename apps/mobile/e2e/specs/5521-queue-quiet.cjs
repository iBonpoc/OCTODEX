/**
 * #5509 (founder 26.12: «зачем мне вот эти паузы?… И зачем это показывать пользователю?»): the usual sending says nothing.
 * 1) the network is there, the server answers: a change is made, waits its «Вернуть» window and goes — no line over the tabs, no chip, no
 *    icon on «Главная» at any moment of it;
 * 2) no network: the line (the chip on a wide screen) with what waits; on the phone a tap opens the list; the network is back — gone.
 * 3) the server is silent on a change: quiet for 30 s, then «Ждёт отправки · 1» by itself; it answers — the line is gone;
 *    in the quiet time «Ещё» says «Сохранено на телефоне», not «всё сохранено»;
 * 4) a stroke of the measuring canvas: on the server in seconds, without the «Вернуть» window, and nothing said.
 * The server is put in by the browser (page.route), as 53701.
 */
const UID = "a5521000-0000-4000-8000-000000000001";
const CO = "c5521000-0000-4000-8000-000000000001";
const CU = "d5521000-0000-4000-8000-000000000001";
const KEY = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
const { settle } = require("../settle.cjs");
const { closeSheet } = require("../sheet.cjs");
const { skipLength } = require("../gutters.cjs");
exports.allowConsole = [/^console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/];

exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width === 390;
  /** "up" | "off" (no network) | "slow" (a change is not answered until `answer`) */
  let server = "up";
  let answer = () => {};
  const sent = [];
  /** the tables of the measuring canvas, and when the first stroke came */
  const drawn = {};
  let strokeAt = null;
  let last = "Lopez";
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5521", user };
  const rows = {
    memberships: () => [{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }],
    company_modules: () => [{ module_key: "gutters", enabled: true, trial_ends_at: "2099-01-01T00:00:00Z", paid_until: null, settings: {}, row_version: 1 }],
    customers: () => [{ id: CU, company_id: CO, display_name: `Maria ${last}`, first_name: "Maria", last_name: last, status: "active", created_at: "2026-11-02T00:00:00Z" }],
  };
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (server === "off") return route.abort("internetdisconnected");
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname === "/rest/v1/rpc/update_customer_checked" && req.method() === "POST") {
      if (server === "slow") await new Promise((r) => (answer = r));
      last = /Lopez-\w+/.exec(req.postData() ?? "")?.[0] ?? last;
      sent.push(last);
      return json(null);
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search))
      return json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    const table = u.pathname.split("/").pop();
    if (/^gutter_measurement/.test(table)) {
      if (req.method() === "POST") {
        const row = [].concat(JSON.parse(req.postData() || "[]"));
        drawn[table] = [...(drawn[table] ?? []).filter((x) => !row.some((y) => y.id === x.id)), ...row];
        if (table === "gutter_measurement_elements") strokeAt ??= Date.now();
        return route.fulfill({ status: 201, body: "" });
      }
      return json(drawn[table] ?? []);
    }
    return json(rows[u.pathname.split("/").pop()]?.() ?? []);
  });
  const SAYS = '[data-testid="queue-line"], [data-testid="sync-badge"], [data-testid="home-sync"], [data-testid="home-queue"]';
  const inApp = async (path) => {
    await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await p.waitForFunction((to) => location.pathname === to, path, { timeout: 5000 });
  };
  /** from now on: everything that says «waits» or «no network», the moment it is on the screen */
  const watch = () => p.evaluate((sel) => {
    window.__said = [];
    const look = () => { for (const e of document.querySelectorAll(sel)) if (e.getBoundingClientRect().width > 0) window.__said.push(e.getAttribute("aria-label") || e.getAttribute("data-testid")); };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true });
    look();
  }, SAYS);
  const said = () => p.evaluate(() => [...new Set(window.__said)]);
  const inQueue = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").length);
  const emptied = (what) => p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").length, null, { timeout: 30000 }).catch(() => { throw new Error(`the queue never went: ${what}`); });
  const rename = async (name) => {
    await h.go(`/client/edit?id=${CU}`);
    const field = p.getByPlaceholder("Фамилия", { exact: true }).last();
    await field.waitFor({ timeout: 30000 });
    await watch();
    await field.fill(name);
    await p.getByRole("button", { name: "Сохранить", exact: true }).last().click();
    await p.waitForFunction((n) => (localStorage.getItem("octo.outbox.v1") || "").includes(n), name, { timeout: 8000 });
  };
  /** the line over the tabs on the phone, the chip in the header on a wide screen */
  const line = p.getByTestId(phone ? "queue-line" : "sync-badge").locator("visible=true").first();
  const words = async () => (await line.getAttribute("aria-label")) || "";
  const none = (what) => p.waitForFunction((sel) => ![...document.querySelectorAll(sel)].some((e) => e.getBoundingClientRect().width > 0), SAYS, { timeout: 15000 }).catch(() => { throw new Error(`still said: ${what}`); });

  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5521")) return;
    localStorage.setItem("e2e5521", "1");
    localStorage.setItem(k, v);
  }, [KEY, JSON.stringify(session)]);
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "the company is open");

  // 1. online: made, waiting, sent — nothing said
  await rename("Lopez-Kim");
  h.expect((await inQueue()) === 1, "the change waits its «Вернуть» window");
  await inApp("/today");
  await p.getByTestId("today").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("sending-online");
  await inApp("/clients");
  await emptied("online");
  h.expect(sent.join() === "Lopez-Kim", `the server has it (${sent.join()})`);
  h.expect((await said()).length === 0, `online the sending is not said (${(await said()).join(" | ")})`);

  // 2. no network: said, with the list; back — gone
  server = "off";
  await rename("Lopez-Lee");
  await inApp("/clients");
  await line.waitFor({ timeout: 20000 });
  await p.waitForFunction((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => /(Нет|Без) сети.*1/.test(e.getAttribute("aria-label") || "")), phone ? "queue-line" : "sync-badge", { timeout: 15000 });
  await h.shot("offline");
  if (phone) {
    await line.click();
    await p.locator('[data-testid^="queue-item-"]:visible').first().waitFor({ timeout: 5000 });
    h.expect((await p.locator('[data-testid^="queue-item-"]:visible').count()) === 1, "the list names what waits");
    await settle(p);
    await h.shot("offline-list");
    await closeSheet(p);
  }
  server = "up";
  await p.evaluate(() => dispatchEvent(new Event("online")));
  await emptied("the network is back");
  await none("the network is back");
  h.expect(sent.at(-1) === "Lopez-Lee", `the server has it (${sent.join()})`);

  // 4. the canvas (before 3: that one moves the clock)
  await h.go("/module/gutters/draw");
  await watch();
  const at = (id) => p.getByTestId(id).locator("visible=true").first();
  await at("draw-ask").waitFor({ timeout: 20000 });
  await at("draw-ask-later").click();
  await at("draw-ask-start").getByRole("button").click();
  await at("draw-ask").waitFor({ state: "hidden", timeout: 10000 });
  const b = await at("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  const t0 = Date.now();
  await skipLength(p);
  await emptied("the stroke");
  for (let i = 0; i < 100 && !strokeAt; i++) await p.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  // the canvas saves after 1 s, the queue's step is 1.5 s; with the window of 6 s it was 7 s and more
  h.expect(strokeAt && strokeAt - t0 < 6500, `the stroke is on the server at once (${strokeAt ? strokeAt - t0 : "never"} ms)`);
  await settle(p);
  h.expect((await said()).length === 0, `drawing says nothing about sending (${(await said()).join(" | ")})`);
  await h.shot("canvas");

  // 3. the server is silent on it: 30 s of quiet, then said by itself (last: a page loaded after `fastForward` gets a clock hours ahead)
  server = "slow";
  await rename("Lopez-Ray");
  await inApp("/more");
  await p.getByTestId("more-sync-ok").locator("visible=true").getByText("Сохранено на телефоне", { exact: true }).waitFor({ timeout: 8000 });
  await h.shot("more-quiet");
  await inApp("/clients");
  await p.clock.fastForward(20_000);
  await settle(p);
  h.expect((await said()).length === 0, `20 s — still quiet (${(await said()).join(" | ")})`);
  await p.clock.fastForward(12_000);
  await line.waitFor({ timeout: 5000 });
  h.expect(/1/.test(await words()) && !/Нет сети|Без сети/.test(await words()), `waits too long — said, not «no network» (${await words()})`);
  await h.shot("waits-long");
  server = "up";
  answer();
  await emptied("the server answered");
  await none("the server answered");
};
