/**
 * #5370 (rule 6): a signed-in person without the server's answer never lands in the demo.
 * 1) signed in, no network, this phone has not opened a company yet: «Нет связи» with «Повторить» and «Выйти» in one row — not the demo, not
 *    «create a company»; the client's page /p/ stays open; the network is back — «Повторить» opens the company;
 * 2) the app opened again without the network: the company from its copy; a change made there waits in the queue of that company;
 * 3) the server answers 503: the same company; the server is back — the change goes by itself;
 * 4) the sign-in's token is over and there is no network: still signed in, the change waits, nothing goes out as a stranger's and nothing is
 *    refused; the token renewed — it goes;
 * 5) «Выйти» without the network: the company, its list and the sign-in leave the phone; the queue stays.
 * 6) two tabs: that «Выйти» closes the company in the other tab too.
 * 7) signed in in the open app while the server is silent: the app is covered, then «Нет связи».
 * The server is put in by the browser (page.route), as 5171: the pages themselves come from the test's own site.
 */
const UID = "a5370000-0000-4000-8000-000000000001";
const CO = "c5370000-0000-4000-8000-000000000001";
const CU = "d5370000-0000-4000-8000-000000000001";
const KEY = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
const LIST = `octo.company.list.v1.${UID}`;
const COPY = `octo.cloud.v1.${CO}.${UID}`;
exports.allowConsole = [/^console: Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/, /^console: Failed to load resource: the server responded with a status of 503 /];

exports.run = async (h) => {
  const p = h.page;
  /** "up" | "off" (no network) | "down" (503) | "silent" (never answers) */
  let server = "off";
  const sent = [];
  const strangers = [];
  let last = "Lopez";
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const session = (seconds) => {
    const exp = Math.floor(Date.now() / 1000) + seconds;
    const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
    return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5370", user };
  };
  const rows = (table) =>
    ({
      memberships: [{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }],
      customers: [{ id: CU, company_id: CO, display_name: `Maria ${last}`, first_name: "Maria", last_name: last, status: "active", created_at: "2026-11-02T00:00:00Z" }],
    })[table] ?? [];
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    const auth = u.pathname.startsWith("/auth/v1/");
    if (!auth && !/\/rpc\/portal_/.test(u.pathname) && req.method() !== "OPTIONS" && !/^Bearer .+\..+\.sig$/.test(req.headers().authorization ?? "")) strangers.push(`${req.method()} ${u.pathname}`);
    if (server === "off") return route.abort("internetdisconnected");
    if (server === "silent") return; // left hanging
    if (server === "down") return route.fulfill({ status: 503, contentType: "application/json", body: '{"message":"Service Unavailable"}' });
    if (u.pathname === "/auth/v1/token") return json(session(3600));
    if (u.pathname.startsWith("/auth/v1/user")) return json(session(3600).user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname === "/rest/v1/rpc/update_customer_checked") {
      sent.push(req.postData() ?? "");
      last = /Lopez-\w+/.exec(req.postData() ?? "")?.[0] ?? last;
      return json(null);
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search))
      return json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    return json(rows(u.pathname.split("/").pop()));
  });
  const seen = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).count();
  const kept = (k) => p.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), k);
  /** as h.seed (a page where the app does not run) — with page.route on, Playwright itself drops a bare /favicon.ico */
  const quiet = () => p.goto(new URL("/favicon.ico?quiet", p.url()).href);
  /** another tab without the app writes it; `say` — and tells the open app as supabase-js does */
  const write = async (k, v, say) => {
    const side = await p.context().newPage();
    await side.addInitScript(([key, x, event]) => {
      localStorage.setItem(key, JSON.stringify(x));
      if (!event) return;
      const tabs = new BroadcastChannel(key);
      tabs.postMessage({ event, session: x });
      tabs.close();
    }, [k, v, say ?? null]);
    await side.goto(new URL("/favicon.ico?quiet", p.url()).href);
    await side.close();
  };
  const seed = async (k, v) => (await quiet(), await write(k, v));
  const queue = async () => (await kept("octo.outbox.v1")) ?? [];
  const mine = async (n, what) => {
    const q = await queue();
    h.expect(q.length === n && q.every((o) => o.owner?.companyId === CO && o.owner?.userId === UID && !o.tries), `${what}: ${JSON.stringify(q.map((o) => [o.op?.k, o.owner, o.tries]))}`);
  };
  const gone = (what) =>
    p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").length, null, { timeout: 30000 }).catch(() => {
      throw new Error(`the queue never went: ${what}`);
    });
  const notDemo = async (where) => h.expect(!/Демо|David Kim/.test(await h.text()) && !(await p.evaluate(() => (localStorage.getItem("octo.db.v5") || "").includes("Lopez-"))), `${where}: not the demo, and nothing of the person's in it`);
  /** the client's last name changed in the form: one change in the queue */
  const rename = async (name) => {
    await h.go(`/client/edit?id=${CU}`);
    const field = p.getByPlaceholder("Фамилия", { exact: true }).last();
    await field.waitFor({ timeout: 30000 });
    await field.fill(name);
    await p.getByRole("button", { name: "Сохранить", exact: true }).last().click();
    await p.waitForFunction((n) => (localStorage.getItem("octo.outbox.v1") || "").includes(n), name, { timeout: 8000 });
  };

  // 1. nothing known here, no network
  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5370")) return;
    localStorage.setItem("e2e5370", "1");
    localStorage.setItem(k, v);
  }, [KEY, JSON.stringify(session(3600))]);
  await h.go("/");
  await seen("no-connection").waitFor({ timeout: 30000 });
  await h.expectText(/Нет связи/, "the title");
  h.expect((await count("no-connection-unsent")) === 0, "nothing waits — nothing said of it");
  await notDemo("no network, no company known");
  const [a, b] = [await seen("no-connection-sign-out").boundingBox(), await seen("no-connection-retry").boundingBox()];
  h.expect(Math.abs(a.y - b.y) < 2 && a.x < b.x, `«Выйти» and «Повторить» in one row (${JSON.stringify([a, b])})`);
  h.expect(Math.abs(a.width - b.width) < 2, `…two halves on any width (${JSON.stringify([a, b])})`);
  await h.shot("no-connection");
  await h.go("/auth/company");
  await seen("no-connection").waitFor({ timeout: 30000 });
  h.expect((await count("company-fields")) === 0, "not «create a company»");
  // back from Google: not «Входим…» for ever
  await h.go("/auth/callback");
  await seen("no-connection").waitFor({ timeout: 30000 });
  // the client's page needs no company: it says its own words
  await h.go("/p/tok5370");
  await p.getByText(/Проверьте интернет и обновите|Check the internet and reload/).first().waitFor({ timeout: 40000 });
  h.expect((await count("no-connection")) === 0, "the client's page is not closed by «Нет связи»");
  await h.go("/clients");
  await seen("no-connection").waitFor({ timeout: 30000 });
  server = "up";
  await seen("no-connection-retry").getByRole("button").click();
  await h.expectText(/Maria Lopez/, "«Повторить» opens the company");
  h.expect((await kept(LIST))?.[0]?.companyId === CO, "the list is kept on the phone");
  await p.waitForFunction((k) => (localStorage.getItem(k) || "").includes("Maria Lopez"), COPY, { timeout: 8000 });

  // 2. opened again without the network: the company, and the change waits in its queue
  server = "off";
  await h.go("/clients");
  await p.getByText(/Maria Lopez/).locator("visible=true").first().waitFor({ timeout: 15000 });
  await notDemo("opened again without the network");
  h.expect((await count("no-connection")) === 0, "the company, not «Нет связи»");
  await h.shot("company-offline");
  await rename("Lopez-Kim");
  await mine(1, "the change waits, the company's");
  h.expect(sent.length === 0, "nothing sent without the network");

  // 3. the server answers 503: the same company; it is back — the change goes
  server = "down";
  await h.go("/clients");
  await p.getByText(/Maria Lopez-Kim/).locator("visible=true").first().waitFor({ timeout: 15000 });
  await notDemo("503");
  await mine(1, "503 is not a refusal");
  server = "up";
  await gone("after 503");
  h.expect(sent.length === 1 && /Lopez-Kim/.test(sent[0]), `the change reached the server once (${sent.length})`);

  // 4. the token is over, no network: signed in all the same
  server = "off";
  strangers.length = 0;
  await seed(KEY, session(-600));
  await rename("Lopez-Ray");
  await notDemo("the token is over");
  await mine(1, "the token is over: the change waits, no try spent");
  h.expect(!((await kept("octo.cloud.v1.rejected")) ?? []).length, "nothing is refused");
  h.expect(strangers.length === 0, `nothing goes out without the person's token (${strangers.join(", ")})`);
  server = "up";
  await h.go("/clients");
  await gone("after the token was renewed");
  h.expect(sent.length === 2 && /Lopez-Ray/.test(sent[1]), `the second change reached the server (${sent.length})`);
  h.expect(strangers.length === 0, `still nothing without the person's token (${strangers.join(", ")})`);

  // 5. «Выйти» without the network, the token over: from «Нет связи» with a change waiting
  server = "off";
  await rename("Lopez-Lee");
  await seed(KEY, session(-600));
  await p.evaluate(([l, c]) => (localStorage.removeItem(l), localStorage.removeItem(c)), [LIST, COPY]);
  await h.go("/");
  await seen("no-connection-unsent").waitFor({ timeout: 30000 });
  await h.expectText(/Не отправлено: 1/, "what waits is named");
  await h.shot("no-connection-unsent");
  await seen("no-connection-sign-out").getByRole("button").click();
  await p.waitForFunction((k) => !localStorage.getItem(k), KEY, { timeout: 15000 });
  await seen("today").waitFor({ timeout: 15000 });
  h.expect((await count("no-connection")) === 0, "signed out: nobody is locked in");
  const q = await queue();
  h.expect(q.length === 1 && q[0].owner?.userId === UID, `the queue stays for the person (${JSON.stringify(q.map((o) => o.owner))})`);
  // …and from an open company: its copy and the list go
  server = "up";
  await seed(KEY, session(3600));
  await h.go("/clients");
  await h.expectText(/Maria/, "signed in again");
  await gone("signed in again");
  await p.waitForFunction(([l, c]) => localStorage.getItem(l) && localStorage.getItem(c), [LIST, COPY], { timeout: 8000 });
  // two tabs, the token over: «Выйти» in one closes the company in the other too
  server = "off";
  await seed(KEY, session(-600));
  const tab = await p.context().newPage();
  await tab.route("**/*.supabase.co/**", (r) => r.abort("internetdisconnected"));
  await tab.goto(new URL("/clients", p.url()).href);
  await tab.getByText(/Maria/).locator("visible=true").first().waitFor({ timeout: 40000 });
  await h.go("/settings/profile");
  await seen("account-sign-out").click();
  await p.waitForFunction(([k, l, c]) => ![k, l, c].some((x) => localStorage.getItem(x)), [KEY, LIST, COPY], { timeout: 15000 }).catch(async () => {
    throw new Error(`the sign-out left on the phone: ${await p.evaluate((ks) => ks.filter((x) => localStorage.getItem(x)).join(", "), [KEY, LIST, COPY])}`);
  });
  await tab.getByText(/Maria Lopez/).first().waitFor({ state: "detached", timeout: 15000 });
  await tab.close();
  // both tabs have finished their wipes: nobody wrote the copy back
  await p.waitForFunction(() => !localStorage.getItem("octo.signoutWipe.v1"), null, { timeout: 15000 });
  h.expect((await kept(COPY)) === null && (await kept(LIST)) === null, "the other tab wrote nothing back");

  // 7. a sign-in in the open app with a silent server: covered, then «Нет связи» — never the demo
  server = "silent";
  await write(KEY, session(3600), "SIGNED_IN");
  await seen("company-wait").waitFor({ timeout: 5000 });
  await notDemo("waiting for a silent server");
  await seen("no-connection").waitFor({ timeout: 20000 });
  await notDemo("a silent server");
  server = "up";
  await seen("no-connection-retry").getByRole("button").click();
  await p.waitForFunction((k) => (localStorage.getItem(k) || "").includes("Maria"), COPY, { timeout: 40000 });
};
