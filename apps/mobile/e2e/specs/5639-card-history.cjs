/**
 * e2e 5639 — «История» of a client and a job from the server (docs/specs/96-history-files.md §6.2; public.card_history). Every view.
 * 1) the lines by days: what, who and when, «was → is», the sum with cents; «›» only where there is somewhere to go; the pinned note on top;
 * 2) more than 50: «Показать ещё» reads on from the last line; «Только заметки» and back;
 * 3) a note written here stands at once; 4) the server fails — what the phone knows, «История загрузилась не вся» and «Повторить»; 5) a server before the
 * feed (PGRST202) — the phone's own history, nothing said of it; 6) the job — the same feed.
 * The server is put in by the browser (page.route), as 5171 and 53701.
 */
const UID = "a5639000-0000-4000-8000-000000000001";
const CO = "c5639000-0000-4000-8000-000000000001";
const ID = (n) => `d5639000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CU = ID(1), PR = ID(2), JOB = ID(3), EST = ID(4), VER = ID(5), VISIT = ID(6), INV = ID(7), NOTE = ID(8), PAY = ID(9);
exports.allowConsole = [/^console: Failed to load resource: the server responded with a status of (404|500) /];

exports.run = async (h) => {
  const p = h.page;
  const now = Date.now();
  const ago = (hours) => new Date(now - hours * 3600e3).toISOString();
  /** "ok" | "old" (no such function) | "bad" (500) | "empty" (no such record there yet) */
  let feed = "ok";
  const asked = [];
  const ev = (id, hours, event, et, eid, o = {}) => ({ id, at: ago(hours), event, et, eid, number: null, actor_type: "user", actor_id: UID, cents: null, data: {}, ...o });
  const E = { number: "EST-0006" };
  const note = { ...ev(`note:${NOTE}`, 200, "note", "customer", CU, { data: { body: "Собака во дворе, звонить заранее", private: false } }) };
  const top = [
    ev("hist:1", 0.5, "viewed", "estimate", EST, { ...E, actor_type: "customer", actor_id: null }),
    ev("st:2", 1, "sent", "estimate", EST, { ...E, cents: 77236 }),
    ev("hist:3", 1.3, "changed", "estimate", EST, { ...E, data: { from: ago(1.5), changes: { title: { o: "Carpet and railing", n: "Carpet, railing, bulb, haul-away" }, total_cents: { o: 69800, n: 77236 }, items: { o: 3, n: 4 }, content: {} } } }),
    ev("fi:4", 26, "files", "job", JOB, { number: "JOB-0003", data: { photos: 2, documents: 1 } }),
    ev("st:5", 27, "paid", "payment", PAY, { number: "RCT-0102", cents: 34200, data: { method: "check" } }),
    ev("st:6", 28, "sent", "invoice", INV, { number: "INV-0105", cents: 34200 }),
    ev("st:7", 29, "created", "visit", VISIT, { data: { starts_at: ago(-20), people: [UID] } }),
    ev("st:8", 50, "created", "job", JOB, { number: "JOB-0003" }),
    ev("ap:9", 51, "approved", "estimate", EST, { ...E, actor_type: "customer", actor_id: null, cents: 342000, data: { name: "Maria Lopez", channel: "portal" } }),
    ev("hist:10", 75, "changed", "customer", CU, { number: "CLT-0003", data: { changes: { display_name: { o: "Maria Lopes", n: "Maria Lopez" } } } }),
    ev("ac:11", 76, "call", "customer", CU, { number: "CLT-0003", data: { direction: "out", body: "Договорились на утро" } }),
  ];
  const tail = Array.from({ length: 50 }, (_, i) => ev(`ac:t${String(i).padStart(2, "0")}`, 220 + i * 5, "sms", "customer", CU, { number: "CLT-0003", data: { direction: "out", body: `Сообщение ${i + 1}` } }));
  const end = ev("cu:end", 900, "created", "customer", CU, { number: "CLT-0003" });
  const all = [...top, ...tail, end];
  const answer = (b) => {
    if (b.p_notes) return { items: [], more: false, pinned: [note], total: 1 };
    const from = b.p_before_id ? all.findIndex((e) => e.id === b.p_before_id) + 1 : 0;
    return { items: all.slice(from, from + 50), more: all.length > from + 50, pinned: from ? [] : [note], total: from ? null : all.length + 1 };
  };
  const rows = (table) =>
    ({
      memberships: [{ user_id: UID, role: "owner", status: "active", users: { full_name: "Alex Petrov", email: "alex@e2e.test", locale: "ru" } }],
      customers: [{ id: CU, company_id: CO, number: "CLT-0003", display_name: "Maria Lopez", first_name: "Maria", last_name: "Lopez", status: "active", created_at: ago(900), created_by: UID }],
      properties: [{ id: PR, company_id: CO, customer_id: CU, address_line1: "12 Oak St", address_city: "Pasadena", created_at: ago(900), created_by: UID }],
      estimates: [{ id: EST, company_id: CO, customer_id: CU, property_id: PR, number: "EST-0006", title: "Carpet, railing, bulb, haul-away", status: "sent", current_version_id: VER, sent_version_id: VER, created_at: ago(60) }],
      estimate_versions: [{ id: VER, estimate_id: EST, totals: { total: 77236 }, sent_at: ago(1) }],
      jobs: [{ id: JOB, company_id: CO, customer_id: CU, property_id: PR, number: "JOB-0003", title: "Carpet install", status: "scheduled", created_at: ago(50) }],
      visits: [{ id: VISIT, company_id: CO, job_id: JOB, property_id: PR, status: "scheduled", starts_at: ago(-20), ends_at: ago(-22), created_at: ago(29) }],
      visit_assignees: [{ visit_id: VISIT, user_id: UID, created_at: ago(29) }],
      invoices: [{ id: INV, company_id: CO, customer_id: CU, job_id: JOB, number: "INV-0105", kind: "deposit", status: "sent", total_cents: 34200, paid_cents: 34200, sent_at: ago(28), created_at: ago(28) }],
      payments: [{ id: PAY, company_id: CO, customer_id: CU, invoice_id: INV, receipt_number: "RCT-0102", amount_cents: 34200, method: "check", status: "succeeded", received_at: ago(27), received_by: UID }],
      notes: [{ id: NOTE, company_id: CO, subject_type: "customer", subject_id: CU, body: note.data.body, visibility: "team", pinned: true, created_by: UID, created_at: note.at }],
    })[table] ?? [];
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname.startsWith("/auth/v1/user")) return json({ id: UID, email: "alex@e2e.test", aud: "authenticated", role: "authenticated" });
    if (u.pathname === "/rest/v1/rpc/card_history" && req.method() === "POST") {
      const b = JSON.parse(req.postData() || "{}");
      asked.push(b);
      if (feed === "old") return json({ code: "PGRST202", message: "no function" }, 404);
      if (feed === "empty") return json({ items: [], pinned: [], more: false, total: 0 });
      if (feed === "bad") return json({ message: "boom" }, 500);
      return json(answer(b));
    }
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Alex Petrov", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search))
      return json([{ company_id: CO, role: "owner", status: "active", created_at: ago(2000), companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    return json(rows(u.pathname.split("/").pop()));
  });
  const exp = Math.floor(now / 1000) + 36000;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 36000, expires_at: exp, refresh_token: "r5639", user: { id: UID, email: "alex@e2e.test", aud: "authenticated" } };
  await p.context().addInitScript((v) => localStorage.setItem("sb-kgiaxygsjkyiquhjbxdg-auth-token", v), JSON.stringify(session));

  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const line = (id) => tid(`card-event-${id}`).innerText();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  // 1. the client
  await h.go(`/client/${CU}?tab=log`);
  await tid("card-event-st:2").waitFor({ timeout: 30000 });
  await h.shot("client");
  h.expect(/Клиент открыл EST-0006/.test(await line("hist:1")), `opened: ${await line("hist:1")}`);
  const sent = await line("st:2");
  h.expect(/EST-0006 отправлена/.test(sent) && /\$772\.36/.test(sent) && /Alex Petrov · \d+:\d\d\s[AP]M/.test(sent), `sent, by whom, when, how much: ${sent}`);
  const changed = await line("hist:3");
  h.expect(/Название: Carpet and railing → Carpet, railing, bulb, haul-away/.test(changed) && /Итого: \$698\.00 → \$772\.36/.test(changed) && /Позиций: 3 → 4/.test(changed), `was → is: ${changed}`);
  h.expect(/Имя изменено[\s\S]*Maria Lopes → Maria Lopez/.test(await line("hist:10")), "one field of the client is the title");
  h.expect(/JOB-0003: добавлено 3 файла[\s\S]*2 фото, 1 документ/.test(await line("fi:4")), `files: ${await line("fi:4")}`);
  const box = async (id) => (await tid(id).boundingBox()).y;
  h.expect((await box("note-composer")) < (await box("client-files-row")) && (await box("client-files-row")) < (await box(`card-event-note:${NOTE}`)) && (await box(`card-event-note:${NOTE}`)) < (await box("card-event-hist:1")), "the field, the files, the pinned note, the events");
  h.expect((await tid("card-event-hist:10").evaluate((e) => e.getAttribute("role"))) !== "button", "the client's own event leads nowhere");
  h.expect((await count("client-h-filter")) === 0 && (await tid("client-feed").locator('[role="radio"]').count()) === 0, "no filters");
  h.expect(!/h5639|undefined|null/.test(await h.text()), "words only");
  // the number on the tab is the feed's (62 events and the pinned note), not of what the phone knows itself
  const tab = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  h.expect((await tab("client-screen-sections-log")) === `История ${all.length + 1}`, `the tab's number: ${await tab("client-screen-sections-log")}`);

  // 2. more, and the notes only
  h.expect((await count("card-event-cu:end")) === 0, "the first 50 only");
  await tid("card-feed-more").click();
  await tid("card-event-cu:end").waitFor({ timeout: 8000 });
  h.expect(asked.some((b) => b.p_before_id === all[49].id && b.p_before === all[49].at), "the next page goes from the last line");
  h.expect((await count("card-feed-more")) === 0, "nothing more — no button");
  await tid("card-feed-notes").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="card-event-st:2"]'), null, { timeout: 8000 });
  await tid(`card-event-note:${NOTE}`).waitFor({ timeout: 8000 });
  h.expect(/Все события/.test(await tid("card-feed-notes").innerText()), "the same button goes back");
  await tid("card-feed-notes").click();
  await tid("card-event-st:2").waitFor({ timeout: 8000 });

  // 3. a note of mine at once
  await p.getByPlaceholder("Заметка: собака во дворе, где парковаться…").locator("visible=true").fill("Ключ у соседа");
  await tid("note-add").click();
  await tid("client-feed").filter({ hasText: "Ключ у соседа" }).waitFor({ timeout: 3000 });

  // 4. no answer: a line leads to the estimate; «История» opened anew with a server that fails — the phone's own and the quiet words
  feed = "bad";
  await h.go(`/client/${CU}?tab=log`);
  await tid("card-feed-failed").waitFor({ timeout: 30000 });
  h.expect(/Смета отправлена/.test(await tid("client-feed").innerText()), "what the phone knows");
  h.expect((await count("card-feed-lost")) === 0, "the network is there — not said otherwise");
  feed = "ok";
  await tid("card-feed-again").click();
  await tid("card-event-st:2").waitFor({ timeout: 8000 });

  // 5. a server before the feed
  feed = "old";
  await h.go(`/client/${CU}?tab=log`);
  await tid("client-feed").filter({ hasText: "Смета отправлена" }).waitFor({ timeout: 30000 });
  h.expect((await count("card-feed-failed")) === 0, "nothing is said of it");

  // 5a. a client the server does not have yet (the queue has not gone): an empty answer is not «nothing happened»
  feed = "empty";
  await h.go(`/client/${CU}?tab=log`);
  await tid("client-feed").filter({ hasText: "Смета отправлена" }).waitFor({ timeout: 30000 });

  // 6. the job
  feed = "ok";
  await h.go(`/job/${JOB}?tab=history`);
  await tid("card-event-st:8").waitFor({ timeout: 30000 });
  h.expect(/Работа создана/.test(await line("st:8")), `the job's own event is said by its word: ${await line("st:8")}`);
  h.expect(asked.some((b) => b.p_type === "job" && b.p_id === JOB), "asked for the job");
  h.expect((await count("job-history-filter")) === 0, "no filter");
  await h.shot("job");
};
