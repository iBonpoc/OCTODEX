/**
 * e2e 5534 — #5432 «Удалить» and «Корзина» (docs/specs/38-deletion.md §6.6, DS Б4 · Б13 п.2). Every view, the director.
 * - «Удалить» is the last of «⋯», red; it goes at once, the toast has «Вернуть»; what cannot be deleted stands pale with the reason and says
 *   it by a press, with the button that does what can be done («Закрыть лид»);
 * - «Корзина» opens from «⋯» of leads and estimates and from the settings: who, when, how many days; the arrow brings it back;
 * - an estimate whose lead is deleted: «Сначала верните лид»;
 * - a task (its sheet), an expense, a catalog item, a client with nothing on him — the same.
 */
const { objMore, objMoreText } = require("../objectScreen.cjs");
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const saved = (fn, arg) =>
    p.waitForFunction(
      ([src, a]) => {
        const db = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
        return !!db && new Function("db", "a", `return (${src})(db, a)`)(db, a);
      },
      [fn.toString(), arg],
      { timeout: 6000 },
    );
  const inTrash = (id) => saved((db, x) => (db.trash ?? []).some((y) => y.objectId === x), id);
  const back = (id) => saved((db, x) => !(db.trash ?? []).some((y) => y.objectId === x), id);

  /** nothing moves and nothing is half shown: the shots are of what the person sees. A title that stays hidden fails here (К1 review: «Корзина» was
   *  missing on the shots — they were taken before the header measured it) */
  const still = async (sel) => {
    await p.waitForFunction(
      (q) => {
        const el = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().top > 0).pop();
        if (!el) return false;
        let o = 1;
        for (let x = el; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
        const b = el.getBoundingClientRect();
        const at = `${Math.round(b.top)}|${Math.round(b.left)}`;
        const same = window.__at5534 === at;
        window.__at5534 = at;
        return o > 0.99 && same && b.bottom <= window.innerHeight + 1;
      },
      sel,
      { timeout: 6000, polling: 150 },
    );
  };
  /** «⋯» open: «Удалить» is the last word of it, red — or pale with the reason; no other word is red */
  const menuShot = async (screen, item, name, red = true) => {
    await tid(`${screen}-more`).getByRole("button").first().click();
    await tid(item).waitFor({ timeout: 5000 });
    await still('[data-testid="menu-items"]');
    const seen = await tid("menu-items").evaluate((m) =>
      [...m.querySelectorAll('[role="menuitem"]')].map((e) => {
        const stroke = e.querySelector("svg [stroke]");
        const [r = 0, g = 0] = (stroke ? getComputedStyle(stroke).stroke : "").match(/\d+/g)?.map(Number) ?? [];
        return { id: e.getAttribute("data-testid"), red: r - g > 60 };
      }),
    );
    h.expect(seen[seen.length - 1].id === item, `${name}: «Удалить» is the last (${seen.map((x) => x.id)})`);
    h.expect(seen.slice(0, -1).every((x) => !x.red) && (!red || seen[seen.length - 1].red), `${name}: red is «Удалить» alone (${JSON.stringify(seen)})`);
    await h.shot(name);
    await pressEscUntilClosed(p, tid("menu-items"));
  };
  const title = async () => {
    await still('[data-testid="screen-title"]');
    h.expect(/Корзина/.test(await tid("screen-title").innerText()), "the title of the screen is seen");
  };

  await h.go("/");
  const whole = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const d = whole.db;
  const lead0 = d.leads.find((l) => l.status === "new");
  const est0 = d.estimates.find((e) => e.status === "sent" && e.doc && !e.leadId);
  // the measurement of the draft has a newer estimate (С10)
  const gutters = (doc) => ({ ...doc, options: doc.options.map((o, i) => ({ ...o, lines: o.lines.map((l, k) => (i || k ? l : { ...l, source: { module: "gutters", key: "gutter", measurementId: "meas-5534" } })) })) });
  const clean = (o) => JSON.parse(JSON.stringify(o));
  const L = "lead-5534", E = "est-5534", N = "est-5534-new", K = "cust-5534-kept", C = "cust-5534", P = "prop-5534", T = "task-5534", X = "exp-5534";
  const now = new Date(Date.now() - 3_600_000).toISOString();
  const item = d.catalog.find((x) => x.kind !== "kit");
  const LONG = "Debris haul-away with a pickup truck, one full load to the county landfill";
  await h.seed("octo.db.v5", {
    ...whole,
    db: {
      ...d,
      leads: [clean({ ...lead0, id: L, name: "Spam Lead", customerId: undefined, createdBy: d.me, createdAt: now }), ...d.leads],
      customers: [clean({ ...d.customers[0], id: C, name: "Test Twin", number: undefined, billing: undefined, people: undefined, status: "active", createdBy: d.me }),
        clean({ ...d.customers[0], id: K, name: "Kept Client", number: undefined, billing: undefined, people: undefined, status: "active", createdBy: d.me }), ...d.customers],
      properties: [clean({ ...d.properties[0], id: P, customerId: C, address: "77 Twin Ct" }), clean({ ...d.properties[0], id: `${P}-k`, customerId: K, address: "78 Twin Ct" }), ...d.properties],
      estimates: [clean({ ...est0, id: E, number: "EST-5534", title: "Wrong estimate", leadId: L, status: "draft", sentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, createdBy: d.me, doc: gutters(est0.doc) }),
        clean({ ...est0, id: N, customerId: K, propertyId: `${P}-k`, number: "EST-9999", title: "Newer estimate", status: "draft", sentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, createdBy: d.me, doc: gutters(est0.doc) }), ...d.estimates],
      tasks: [clean({ ...d.tasks[0], id: T, title: "Wrong task", subjectType: "customer", subjectId: C, doneAt: undefined, assigneeId: d.me, createdBy: d.me }), ...d.tasks],
      catalog: d.catalog.map((x) => (x.id === item.id ? { ...x, name: LONG } : x)),
      expenses: [clean({ ...d.expenses[0], id: X, vendor: "Wrong store", amountCents: 1234, memberId: d.me }), ...d.expenses],
    },
  });

  // С2 — 1) a lead with an estimate: pale, the reason under the word; the press explains and leads to «Закрыть лид»
  await h.go(`/lead/${L}`);
  await menuShot("lead-screen", "lead-act-delete", "menu-pale", false);
  const said = await objMoreText(p, "lead-screen", "lead-act-delete");
  h.expect(/Удалить[\s\S]*Есть смета/.test(said), `the pale item names the reason (${said})`);
  await objMore(p, "lead-screen", "lead-act-delete", { confirm: false });
  await h.sheet().waitFor({ timeout: 5000 });
  h.expect(/Удалить нельзя[\s\S]*Есть смета — лид можно только закрыть/.test(await h.sheet().innerText()), "С2 why, and what can be done");
  await still('[data-testid="sheet-panel"]');
  await h.shot("why-not");
  await tid("why-not-go").click();
  await h.sheet().filter({ hasText: "Причина" }).first().waitFor({ timeout: 5000 });
  // the lead opens again: its button is the main one, not a red one
  await still('[data-testid="sheet-panel"]');
  const reds = await tid("lead-close-confirm").evaluate((e) =>
    [e, ...e.querySelectorAll("*")].flatMap((x) => { const c = getComputedStyle(x); return [c.color, c.backgroundColor, c.borderTopColor, c.stroke]; })
      .filter((v) => { const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(v ?? ""); return !!m && m[4] !== "0" && m[1] - m[2] > 60; }));
  h.expect(!reds.length, `the button of the closing is not red (${reds})`);
  await h.shot("close-lead");
  await pressEscUntilClosed(p);
  h.expect((await h.db()).leads.some((l) => l.id === L), "nothing is deleted");

  // С1 — 2) its draft estimate: at once, last in «⋯», the screen closes, «Вернуть» brings it back; then for good
  const removeEst = async () => {
    await h.go(`/estimate/${E}`);
    await objMore(p, "estimate-screen", "est-act-delete", { confirm: false });
    await inTrash(E);
  };
  await h.go(`/estimate/${E}`);
  await menuShot("estimate-screen", "est-act-delete", "menu-estimate");
  await removeEst();
  h.expect((await count("tpl-confirm-yes")) === 0, "no question before a step that has «Вернуть»");
  await h.expectText(/Смета в Корзине/, "the toast");
  await still('[data-testid="toast-undo"]');
  await h.shot("toast");
  await tid("toast-undo").click();
  await back(E);
  h.expect((await h.db()).estimates.some((e) => e.id === E), "С1 «Вернуть» of the toast");
  await removeEst();

  // 3) the lead now: nothing on it — deleted
  await h.go(`/lead/${L}`);
  await menuShot("lead-screen", "lead-act-delete", "menu-lead");
  await objMore(p, "lead-screen", "lead-act-delete", { confirm: false });
  await inTrash(L);

  // С3 — 4) «Корзина» from «⋯» of the leads: both; the estimate waits for its lead
  await h.go("/leads");
  h.expect((await count(`lead-row-${L}`)) === 0, "not in the list any more");
  await objMore(p, "leads", "leads-more-trash", { confirm: false });
  await tid(`trash-row-${E}`).waitFor({ timeout: 8000 });
  const row = await tid(`trash-row-${E}`).innerText();
  h.expect(/Смета · Wrong estimate/.test(row) && /сегодня · ещё 30 дн\./.test(row), `what, when, how long (${row})`);
  h.expect(/EST-5534 · .* · \$/.test(row), `the third line: the number, the client, the sum (${row})`);
  await title();
  await h.shot("trash");
  await tid(`trash-restore-${E}`).click();
  await h.expectText(/Сначала верните лид/, "С3 the lead first");
  h.expect((await h.db()).trash.length === 2, "nothing moved");
  await tid(`trash-restore-${L}`).click();
  await back(L);
  await h.expectText(/Возвращено/, "said");
  h.expect((await p.getByText("Сначала верните лид").locator("visible=true").count()) === 0, "one toast: the new one in the place of the refusal");
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').locator("visible=true").first().click();
  await tid("lead-screen").waitFor({ timeout: 8000 });
  // С10: the estimate — its measurement has a newer one by now: said, with the way to it
  await h.go("/settings/trash");
  await tid(`trash-restore-${E}`).click();
  await back(E);
  await h.expectText(/Есть более новая смета EST-9999/, "С10 the newer estimate");
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').locator("visible=true").first().click();
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  await h.expectText(/EST-9999/, "«Открыть» leads to the newer one");
  h.expect((await h.db()).estimates.find((e) => e.id === E).leadId === L, "back whole, on its lead");

  // 5) a task — «⋯» of its sheet
  await h.go("/tasks");
  await p.getByText("Wrong task").locator("visible=true").first().click();
  await tid("task-more").waitFor({ timeout: 5000 });
  await still('[data-testid="sheet-panel"]');
  // two buttons stand in one row (founder: never one under another)
  const [save, done] = [await tid("task-save").boundingBox(), await tid("task-done").boundingBox()];
  h.expect(Math.abs(save.y - done.y) < 2 && done.x + done.width <= save.x + 1, `one row, the main one on the right (${JSON.stringify([save, done])})`);
  await h.shot("task-sheet");
  await menuShot("task", "task-act-delete", "menu-task");
  await objMore(p, "task", "task-act-delete", { confirm: false });
  await inTrash(T);
  await sheetGone(p);

  // 6) a client with nothing on him; one with documents says why
  await h.go(`/client/${C}`);
  await menuShot("client-screen", "client-act-delete", "menu-client");
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await inTrash(C);
  // С7, К1 review №2: the press on the pale word says why and gives the way — «В архив», or the invoice of a client who owes
  const calm = { id: K };
  const debtor = d.customers.find((c) => d.invoices.some((i) => i.customerId === c.id && i.paidCents < i.totalCents));
  h.expect(!!debtor, "the demo has a client who owes");
  await h.go(`/client/${debtor.id}`);
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await still('[data-testid="sheet-panel"]');
  h.expect(/Открыть счёт/.test(await tid("why-not-go").innerText()), "a debt: to the invoice");
  await pressEscUntilClosed(p);
  await h.go(`/client/${calm.id}`);
  h.expect(/Удалить[\s\S]*Есть история/.test(await objMoreText(p, "client-screen", "client-act-delete")), "a client with documents — the reason");
  await objMore(p, "client-screen", "client-act-delete", { confirm: false });
  await still('[data-testid="sheet-panel"]');
  const why = await h.sheet().innerText();
  h.expect(/Удалить нельзя[\s\S]*Есть [\s\S]*сметы[\s\S]*только в архив[\s\S]*В архив/.test(why), `what he has and what can be done (${why})`);
  await h.shot("why-not-client");
  await tid("why-not-go").click();
  await tid("client-archive-yes").click();
  await saved((db, x) => db.customers.find((c) => c.id === x)?.status === "archived", calm.id);
  // …and «Корзина» is in «⋯» of the clients too
  await h.go("/clients");
  await objMore(p, "clients", "clients-more-trash", { confirm: false });
  await tid("trash").waitFor({ timeout: 8000 });

  // 7) an expense with an unsaved edit: gone without «Сохранить изменения?»
  await h.go(`/expense/${X}`);
  await tid("expense-screen").waitFor({ timeout: 8000 });
  await tid("expense-screen").locator("input").first().fill("99");
  await objMore(p, "expense-screen", "expense-act-delete", { confirm: false });
  await inTrash(X);

  // 8) a catalog item — «⋯», no button at the bottom
  await h.go(`/catalog/${item.id}`);
  await tid("catalog-save").waitFor({ timeout: 8000 });
  await objMore(p, "catalog-item", "catalog-act-delete", { confirm: false });
  await inTrash(item.id);

  // 9) from the settings; the chips by kind; the search
  await h.go("/settings/profile");
  await tid("settings-trash").scrollIntoViewIfNeeded();
  await tid("settings-trash").getByText("Корзина").click();
  await tid(`trash-row-${T}`).waitFor({ timeout: 8000 });
  h.expect((await count(`trash-row-${X}`)) === 1 && (await count(`trash-row-${C}`)) === 1 && (await count(`trash-row-${item.id}`)) === 1, "all kinds are here");
  h.expect(/\$12\.34 · /.test(await tid(`trash-row-${X}`).innerText()), "an expense says its sum and day");
  h.expect((await tid(`trash-row-${item.id}`).innerText()).includes(LONG), "the whole name");
  const cut = await tid(`trash-row-${item.id}`).getByText(LONG).first().evaluate((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2);
  h.expect(!cut, "the name of a catalog item is not cut");
  await title();
  await h.shot("trash-kinds");
  // the task of a deleted client waits for him too
  await tid(`trash-restore-${T}`).click();
  await h.expectText(/Сначала верните клиента/, "the client first");
  await tid(`trash-restore-${C}`).click();
  await back(C);
  await h.expectText(/Возвращено/, "said");
  h.expect((await p.getByText("Сначала верните клиента").locator("visible=true").count()) === 0, "one toast");
  for (const id of [T, X, item.id]) {
    await tid(`trash-restore-${id}`).click();
    await back(id);
  }
  await p.getByText("В Корзине ничего нет").locator("visible=true").first().waitFor({ timeout: 5000 });
  const end = await h.db();
  h.expect(end.properties.some((x) => x.id === P) && end.tasks.some((x) => x.id === T) && end.catalog.some((x) => x.id === item.id), "all of it is back, the client with his address");
  await h.shot("trash-empty");

  await resend(h, tid, still);
};

/**
 * С9: a lead was typed for a client that another phone deleted meanwhile, then edited — one card keeps both; «Вернуть клиента» brings him back and sends them.
 * A refused change exists only for a signed-in person: the server is put in by the browser (page.route), as e2e 5527.
 */
async function resend(h, tid, still) {
  const p = h.page;
  const id = (a) => `${a}5534000-0000-4000-8000-000000000001`;
  const UID = id("a"), CO = id("c"), CLIENT = id("d"), LEAD = id("e");
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r5534", user };
  const at = new Date().toISOString();
  const op = { k: "lead.add", id: LEAD, name: "Dana Reed", phone: "6265550134", city: "Pasadena", sourceId: id("b"), message: "", cols: { customer_id: CLIENT } };
  const rest = [{ k: "lead.update", id: LEAD, cols: { contact_name: "Dana Reed, back yard" } }];
  await h.seed("octo.cloud.v1.rejected", [{ id: "trash-5534", owner: { userId: UID, companyId: CO }, kind: "lead.add", what: "change", href: "/settings/trash", at, error: "x", labelKey: "c5432.rej.lost.lead", reason: "customer_in_trash", again: { parent: { kind: "customer", id: CLIENT }, op, rest } }]);
  const sent = [];
  let gone = true;
  await p.route("**/*.supabase.co/**", async (route) => {
    const q = route.request();
    const u = new URL(q.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname === "/rest/v1/rpc/trash_state")
      return json({ items: gone ? [{ id: id("f"), kind: "customer", object_id: CLIENT, deleted_at: at, deleted_by: UID, title: "Kevin Brooks", phone: "6265550134" }] : [], estimate_ids: [] });
    if (u.pathname === "/rest/v1/rpc/trash_restore") {
      gone = false;
      sent.push("restore");
      return json([{ id: CLIENT, ok: true, reason: null }]);
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/leads" && q.method() !== "GET") {
      sent.push(`${q.method()} ${[q.postDataJSON()].flat()[0].contact_name}`);
      return json([{ id: LEAD }]);
    }
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships")
      return /company_id=eq\./.test(u.search)
        ? json([{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }])
        : json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    return json([]);
  });
  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5534")) return;
    localStorage.setItem("e2e5534", "1");
    localStorage.setItem(k, v);
  }, ["sb-kgiaxygsjkyiquhjbxdg-auth-token", JSON.stringify(session)]);
  await h.go("/triage");
  await tid("rejected-resend-trash-5534").waitFor({ timeout: 30000 });
  await h.shot("resend-triage");
  await h.go("/settings/profile");
  await tid("rejected-resend-trash-5534").waitFor({ timeout: 30000 });
  const text = await tid("rejected-trash-5534").innerText();
  h.expect(/Новый лид не сохран[\s\S]*Клиент в Корзине[\s\S]*Вернуть клиента/.test(text), `С9 the card (${text})`);
  await tid("rejected-trash-5534").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await still('[data-testid="rejected-trash-5534"]');
  const [back, drop] = [await tid("rejected-resend-trash-5534").boundingBox(), await tid("rejected-trash-5534").getByRole("button", { name: "Сбросить правки" }).boundingBox()];
  h.expect(Math.abs(back.y - drop.y) < 2, `its two buttons — one row (${back.y}, ${drop.y})`);
  await h.shot("resend-card");
  const edited = p.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/rest/v1/leads"), { timeout: 15000 });
  await tid("rejected-resend-trash-5534").click();
  await h.expectText(/Возвращено, изменение отправлено/, "said");
  await edited;
  h.expect(sent.join() === "restore,POST Dana Reed,PATCH Dana Reed, back yard", `the client first, then the lead and its edit (${sent})`);
  h.expect((await p.getByTestId("rejected-trash-5534").locator("visible=true").count()) === 0, "the card is gone");
}
