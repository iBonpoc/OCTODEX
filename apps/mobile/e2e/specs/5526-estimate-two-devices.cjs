/**
 * e2e 5526 — #5505 п.1 и п.5: one person, two devices, one estimate (founder 26.12: «под своим же логином… почему он мне это говорит?»).
 * С1. ДАНО два устройства, правки руками на обоих КОГДА второе отправляет свою ТОГДА карточка говорит «Вы изменили смету в браузере», окно —
 *     время, обе суммы, строку, что отличается, и две кнопки в ряд; «Оставить» — на сервере ничего не меняется; «Взять с этого устройства»
 *     — правка на сервере, поверх увиденной версии.
 * С2. ДАНО второе устройство с той же самой правкой КОГДА отправляет ТОГДА карточки нет.
 * С3. ДАНО запись сметы чертежом (руками ничего не вписано) КОГДА сервер уже другой ТОГДА карточки нет, на сервере правка первого, а замер
 *     на сервере снова «не в смете» — «Обновить смету» видно на обоих устройствах.
 * С6. ДАНО смета открыта в редакторе КОГДА её сохранило другое устройство ТОГДА без правок — новая версия на месте, раскрытая строка открыта;
 *     с правками — строка «Вы изменили смету в …», а «Готово» открывает то же окно сравнения: «✕» оставляет правки, «Взять» — их на сервере.
 * С4. ДАНО смету отправили, пока правка ждала ТОГДА «Смету отправили клиенту», «Взять» нет — копия.
 * С5. ДАНО открытая смета и правка на другом устройстве ТОГДА новая сумма видна за ~10 с; КОГДА вкладка возвращается ТОГДА сразу; скрытая — не спрашивает.
 * С7. ДАНО отправленная смета, «Взять» и под вопросом об убытке пришла ещё одна версия КОГДА «Сохранить» ТОГДА сервер отказывает, та версия цела, правки — карточкой.
 * С8. ДАНО «Отправить» с правками КОГДА сервер отказал сохранению ТОГДА способов отправки нет, ссылка не делается, а кнопка ведёт в сравнение.
 * С9. ДАНО курсор стоит в поле, правок нет КОГДА пришла версия ТОГДА тихая строка; вышел из поля — версия на месте.
 * С10 (стык с #5517). ДАНО раскрыта строка downspout из замера, 9 шт. КОГДА с другого устройства встала версия с 8 и строку закрывают ТОГДА окна про elbow
 *     нет (число меняли не здесь); КОГДА здесь вписали 7 — окно есть.
 * #5571: a draft's screen is its editor, without «Готово» — what «Готово» asked there, «Отправить» asks (С6); «Готово» stays for a sent one (С7).
 * The server is put in by the browser (page.route) and shared by both contexts: it counts row_version and refuses an old base, as the real one.
 */
const { settle } = require("../settle.cjs");
const id = (a) => `${a}5526000-0000-4000-8000-000000000001`;
const UID = id("a"), CO = id("c"), CU = id("d"), PR = id("e"), EST = id("f"), VER = id("b"), LINE = id("1"), OPT = id("2"), DRAW = id("3");
const AUTH = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
exports.allowConsole = [/Failed to load resource/];

/** the demo's measurement with nine downspouts and the estimate made of it: the lines as the app writes them */
async function nineDownspouts(browser, installClock, BASE) {
  const KEY = "octo.db.v5";
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
  await installClock(ctx);
  try {
    await ctx.addInitScript(() => localStorage.setItem("octo.e2e.moduleDemo.v1", "on"));
    const page = await ctx.newPage();
    const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    await page.goto(BASE + "/today");
    await page.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY, { timeout: 15000 });
    const st = await state(), g = st.db.moduleData.gutters, mid = g.measurements[0].id;
    const ds = g.elements.find((x) => x.measurementId === mid && x.kind === "downspout");
    g.elements = g.elements.filter((x) => !(x.measurementId === mid && x.kind === "downspout"));
    for (let i = 0; i < 9; i++) g.elements.push({ ...ds, id: `e2e-ds-${i}`, geom: { ...ds.geom, atIn: 12 + i * 24 }, attrs: { ...ds.attrs, dsStyle: "corrugated" } });
    // written from a page without the app (h.seed is of the spec's own page)
    const put = `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(st)).replace(/</g, "\\u003c")})`;
    await ctx.route(`${BASE}/e2e-seed`, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<script>${put}</script>` }));
    await page.goto(`${BASE}/e2e-seed`);
    await page.goto(`${BASE}/module/gutters/view?m=${encodeURIComponent(mid)}`);
    await page.getByTestId("view-action-make").locator("visible=true").first().click({ timeout: 15000 });
    await page.waitForURL(/\/estimate\/(new\?id=|(?!new)[^/?]+)/, { timeout: 15000 });
    const at = new URL(page.url());
    const eid = at.searchParams.get("id") ?? at.pathname.split("/").pop();
    await page.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.id === i), [KEY, eid], { timeout: 8000 });
    const after = (await state()).db, made = after.estimates.find((e) => e.id === eid);
    return {
      settings: after.company?.modules?.gutters?.settings ?? {},
      total: made.totalCents,
      doc: JSON.parse(JSON.stringify(made.doc).split(mid).join(DRAW)),
      elements: g.elements.filter((x) => x.measurementId === mid).map((x) => ({ id: x.id, measurement_id: DRAW, kind: x.kind, geom: x.geom, attrs: x.attrs, confidence: x.confidence ?? null })),
    };
  } finally {
    await ctx.close();
  }
}

exports.run = async (h, { browser, layout, BASE, installClock }) => {
  const p = h.page;
  const tid = (x) => p.getByTestId(x).locator("visible=true").first();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  // the page lives at noon in Los Angeles, hours from the real time: a sign-in of one hour is over there already, and the app renews it without end
  const exp = Math.floor(Date.now() / 1000) + 2 * 86400;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 2 * 86400, expires_at: exp, refresh_token: "r5526", user };
  const doc = (qty) => ({
    options: [{ id: OPT, name: "Good", lines: [{ id: LINE, name: "Labor 5526", group: "labor", quantity: String(qty), unit: "hr", unitPriceCents: 900 }] }],
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: false },
    savedAt: new Date().toISOString(),
  });
  const db = { status: "draft", title: "Work 5526", row: 1, doc: doc(80), total: 72000, at: new Date().toISOString(), sentAt: null };
  let asked = 0;
  let bump = 0, links = 0;
  const drawing = { status: "ready", saves: 0, elements: [], settings: {} };
  const serve = (ctx) => ctx.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const one = /vnd\.pgrst\.object/.test(req.headers().accept ?? "");
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const rows = (list) => json(one ? list[0] ?? null : list);
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname === "/rest/v1/rpc/save_estimate_version") {
      const a = JSON.parse(req.postData());
      // another device is first at this very moment
      if (bump) Object.assign(db, { row: db.row + 1, doc: doc(bump), total: bump * 900, at: new Date().toISOString() });
      bump = 0;
      if (a.p_base_row_version !== db.row) return json({ code: "40001", message: "the estimate was changed", hint: "row_version_conflict", details: null }, 409);
      Object.assign(db, { row: db.row + 1, doc: a.p_version.calc_inputs, total: a.p_version.totals.total, title: a.p_title, at: new Date().toISOString() });
      return json(db.row);
    }
    if (u.pathname === "/rest/v1/rpc/publish_estimate_link_to") return links++, json("k".repeat(48));
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return rows([{ deleted_at: null, full_name: "Sam Carter", locale: "ru" }]);
    if (u.pathname === "/rest/v1/memberships")
      return /company_id=eq\./.test(u.search)
        ? rows([{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }])
        : rows([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return rows([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (u.pathname === "/rest/v1/company_modules") return rows([{ module_key: "gutters", enabled: true, trial_ends_at: "2099-01-01T00:00:00Z", paid_until: null, settings: drawing.settings, row_version: 1 }]);
    if (u.pathname === "/rest/v1/gutter_measurement_elements") return rows(drawing.elements);
    if (u.pathname === "/rest/v1/gutter_measurements") {
      if (req.method() === "POST") Object.assign(drawing, { status: [JSON.parse(req.postData())].flat()[0].status, saves: drawing.saves + 1 });
      return rows([{ id: DRAW, property_id: PR, lead_id: null, label: null, status: drawing.status, accuracy: "tape", updated_at: "2026-11-02T00:00:00Z" }]);
    }
    if (u.pathname === "/rest/v1/customers") return rows([{ id: CU, company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }]);
    if (u.pathname === "/rest/v1/properties") return rows([{ id: PR, company_id: CO, customer_id: CU, address_line1: "12 Oak St", address_city: "Pasadena", address_state: "CA", created_at: "2026-11-02T00:00:00Z" }]);
    if (u.pathname === "/rest/v1/estimates" && req.method() === "GET") return rows([{ id: EST, company_id: CO, customer_id: CU, property_id: PR, title: db.title, status: db.status, current_version_id: VER, sent_version_id: db.sentAt ? VER : null, created_by: UID, created_at: "2026-11-03T00:00:00Z", updated_at: db.at }]);
    if (u.pathname === "/rest/v1/estimate_versions" && req.method() === "GET") {
      if (u.searchParams.get("select") === "row_version") asked++;
      return rows([{ id: VER, estimate_id: EST, version_no: 1, row_version: db.row, updated_by: UID, updated_at: db.at, saved_at: db.doc.savedAt, calc_inputs: db.doc, totals: { total: db.total, deposit: 0 }, sent_at: db.sentAt, locked_at: null, tax_enabled: false }]);
    }
    return rows([]);
  });
  // a page of the same site without the app, to put the queue in from (with routes on, Playwright drops the bare /favicon.ico — e2e 53701)
  const BLANK = `${BASE}/e2e-blank`;
  let queue = "[]";
  const blank = (ctx) => ctx.route(BLANK, (route) => route.fulfill({ status: 200, contentType: "text/html", body: `<script>localStorage.setItem("octo.outbox.v1", ${JSON.stringify(queue)})</script>` }));
  const signed = (ctx) => ctx.addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5526")) return;
    localStorage.setItem("e2e5526", "1");
    localStorage.setItem(k, v);
  }, [AUTH, JSON.stringify(session)]);
  let n = 0;
  /** an edit made on a device over the version `base`, waiting in its queue; the page is loaded with it */
  const edit = async (page, qty, base, flag = {}) => {
    const q = `q-5526-${++n}`;
    const d = doc(qty);
    const item = { id: q, owner: { userId: UID, companyId: CO }, at: new Date(Date.now() - 60_000).toISOString(), tries: 0,
      op: { k: "estimate.save", id: EST, versionId: id("9"), base: { versionId: VER, rowVersion: base }, customerId: CU, propertyId: PR, title: "Work 5526", doc: d, costs: {}, totalCents: qty * 900, depositCents: 0, marginPct: null, ...flag } }; // i18n-old: ok — a field of the op, not a label
    queue = JSON.stringify([item]);
    await page.goto(BLANK);
    return q;
  };
  const emptied = (page) => page.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").length, null, { timeout: 30000 });
  const refusedCards = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").length);

  // the first device: a context of its own, really sending its edits
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
  await installClock(ctx);
  try {
    await signed(ctx); await signed(p.context());
    const a = await ctx.newPage();
    await serve(ctx); await serve(p.context());
    await blank(ctx); await blank(p.context());
    const first = async (qty) => {
      const was = db.row;
      await edit(a, qty, was);
      await a.goto(BASE + "/today");
      await emptied(a);
      h.expect(db.row === was + 1 && db.doc.options[0].lines[0].quantity === String(qty), `the first device's edit is on the server (${db.row})`);
    };

    // С5: the estimate is open here, the first device changes it
    await h.go(`/estimate/${EST}`);
    const sum = (s) => p.waitForFunction((x) => document.body.innerText.includes(x), s, { timeout: 40000 });
    await sum("$720.00");
    const seen = async (qty, s) => { await first(qty); const t = Date.now(); await sum(s); return Date.now() - t; };
    const open = await seen(90, "$810.00");
    console.log(`  5526 the estimate is on the screen: ${open} ms`);
    h.expect(open < 13_000, `seen in ~10 s (${open} ms)`);
    const show = (v) => p.evaluate((x) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => x }); document.dispatchEvent(new Event("visibilitychange")); }, v);
    await show("hidden");
    await first(91);
    const quiet = asked;
    await p.clock.fastForward(12_000); // more than one question's step
    await settle(p);
    h.expect(asked === quiet, `a hidden tab asks nothing (${asked - quiet})`);
    const t1 = Date.now();
    await show("visible");
    await sum("$819.00");
    console.log(`  5526 back in the tab: ${Date.now() - t1} ms`);
    h.expect(Date.now() - t1 < 4000, `back — at once (${Date.now() - t1} ms)`);

    // С1: both edited by hand
    let base = db.row;
    await first(100);
    let q = await edit(p, 84, base);
    await h.go("/triage");
    await tid(`rejected-choose-${q}`).waitFor({ timeout: 30000 });
    await h.expectText(/Вы изменили смету в браузере, а здесь остались другие правки/, "С1 the card says who");
    h.expect((await p.getByTestId("triage-reject-dismiss").locator("visible=true").count()) === 0, "С1 one way in, not three buttons");
    await settle(p);
    await h.shot("card");
    await tid(`rejected-choose-${q}`).click();
    await tid("estimate-conflict").waitFor({ timeout: 8000 });
    await settle(p);
    const said = (await h.sheet().innerText()).replace(/\s+/g, " ");
    h.expect(/Вы изменили смету в браузере в \d+:\d\d [AP]M/.test(said), `С1 who and when (${said})`);
    h.expect(/\$900\.00/.test(said) && /\$756\.00/.test(said) && /Labor 5526/.test(said) && /100 hr × \$9\.00/.test(said) && /84 hr × \$9\.00/.test(said), `С1 the sums and the line (${said})`);
    const [k, t] = [await tid("conflict-keep").boundingBox(), await tid("conflict-take").boundingBox()];
    h.expect(Math.abs(k.y - t.y) < 2 && k.x !== t.x, `С1 two buttons in a row (${k.y} / ${t.y})`);
    await h.shot("choice");
    // «Оставить»
    await tid("conflict-keep").click();
    await tid(`rejected-choose-${q}`).waitFor({ state: "detached", timeout: 8000 });
    await settle(p);
    h.expect(db.doc.options[0].lines[0].quantity === "100" && (await refusedCards()) === 0, "С1 «Оставить»: the server as it was, no card");
    // «Взять с этого устройства»
    base = db.row;
    await first(110);
    q = await edit(p, 85, base);
    await h.go("/triage");
    await tid(`rejected-choose-${q}`).click({ timeout: 30000 });
    // pressed at once: the sheet waits for the server's version, never compares with the one the edits were made from
    await tid("estimate-conflict").waitFor({ timeout: 8000 });
    const now = (await h.sheet().innerText()).replace(/\s+/g, " ");
    h.expect(/\$990\.00/.test(now) && /\$765\.00/.test(now), `С1 the version of the server now (${now})`);
    await tid("conflict-take").click();
    await tid(`rejected-choose-${q}`).waitFor({ state: "detached", timeout: 8000 });
    // it waits its «Вернуть» window first: the server is asked, not the queue (which is written a moment later)
    for (let i = 0; i < 100 && db.doc.options[0].lines[0].quantity !== "85"; i++) await p.waitForFunction((t) => Date.now() - t > 200, await p.evaluate(() => Date.now()));
    h.expect(db.doc.options[0].lines[0].quantity === "85" && db.total === 76500, `С1 «Взять»: on the server (${db.doc.options[0].lines[0].quantity}, ${db.total})`);

    // С2, С3: nothing to choose — no card
    for (const [name, qty, flag, stays] of [["С2 the same edit", 120, {}, "120"], ["С3 the drawing's write", 60, { drawing: { module: "gutters", id: DRAW } }, "121"]]) {
      base = db.row;
      await first(Number(stays));
      await edit(p, qty, base, flag);
      await h.go("/triage");
      await emptied(p);
      await settle(p);
      h.expect((await refusedCards()) === 0, `${name}: no card`);
      h.expect(db.doc.options[0].lines[0].quantity === stays, `${name}: the server keeps ${stays} (${db.doc.options[0].lines[0].quantity})`);
    }

    h.expect(drawing.status === "draft" && drawing.saves === 1, `С3 the drawing is not in the estimate — said on the server (${drawing.status}, ${drawing.saves})`);

    // С6: the estimate is in the editor here
    const qtyBox = () => p.getByRole("textbox").locator("visible=true").and(p.locator('[inputmode="decimal"], [inputmode="numeric"]'));
    const field = (v) => p.waitForFunction((x) => [...document.querySelectorAll("input")].some((i) => i.value === x && i.getBoundingClientRect().width > 0), v, { timeout: 30000 });
    await require("../estimateLine.cjs").open(h, EST);
    await sum("$1,089.00");
    await p.getByText("Labor 5526").locator("visible=true").first().click();
    await field("121");
    await settle(p);
    await first(130);
    await field("130");
    await sum("$1,170.00");
    h.expect((await p.getByTestId("k1-unsaved").count()) === 0 && (await p.getByTestId("k1-changed").count()) === 0, "С6 no edits: the new version in place, the line is still open, nothing asked");
    // #5571: a draft saves itself 2 s after an edit — so the other device is first while the cursor only stands in the field, then the edit is made
    const box = (v) => qtyBox().and(p.locator("input")).evaluateAll((els, x) => els.findIndex((e) => e.value === x), v).then((i) => qtyBox().nth(i));
    await (await box("130")).focus();
    await first(140);
    await tid("k1-changed").waitFor({ timeout: 30000 });
    await (await box("130")).fill("77");
    await h.expectText(/Вы изменили смету в браузере в \d+:\d\d [AP]M/, "С6 with edits: a quiet line");
    await field("77");
    await settle(p);
    await h.shot("editor-changed");
    await tid("est-bar-send").click();
    await tid("estimate-conflict").waitFor({ timeout: 8000 });
    await settle(p);
    const two = (await h.sheet().innerText()).replace(/\s+/g, " ");
    h.expect(/\$1,260\.00/.test(two) && /\$693\.00/.test(two), `С6 «Отправить» compares the two (${two})`);
    await h.shot("editor-choice");
    // «✕» of the sheet itself: a repeated Esc would reach the editor under it («Сохранить изменения?»)
    await h.sheet().getByRole("button", { name: "Закрыть", exact: true }).locator("visible=true").last().click();
    await p.getByTestId("estimate-conflict").waitFor({ state: "detached", timeout: 8000 });
    await field("77");
    h.expect(db.doc.options[0].lines[0].quantity === "140", "С6 closed: nothing saved, the edits are here");
    await tid("est-bar-send").click();
    await tid("conflict-take").click({ timeout: 8000 });
    for (let i = 0; i < 100 && db.doc.options[0].lines[0].quantity !== "77"; i++) await p.waitForFunction((t) => Date.now() - t > 200, await p.evaluate(() => Date.now()));
    h.expect(db.doc.options[0].lines[0].quantity === "77" && db.total === 69300, `С6 «Взять»: on the server (${db.doc.options[0].lines[0].quantity}, ${db.total})`);

    // С9: the cursor in a field, nothing typed
    const openLine = async (v) => {
      await require("../estimateLine.cjs").open(h, EST);
      await p.getByText("Labor 5526").locator("visible=true").first().click();
      await field(v);
      await settle(p);
    };
    await openLine("77");
    await (await box("77")).focus();
    await first(141);
    await tid("k1-changed").waitFor({ timeout: 30000 });
    await field("77");
    h.expect((await p.getByTestId("k1-unsaved").count()) === 0, "С9 said, and the field is left alone");
    await (await box("77")).blur();
    await field("141");
    await p.getByTestId("k1-changed").waitFor({ state: "detached", timeout: 8000 });

    // С7: one more version under the question about the loss — of a sent one (#5571: a draft is not asked about its loss, it saves itself)
    Object.assign(db, { status: "sent", sentAt: new Date().toISOString() });
    await openLine("141");
    await (await box("141")).fill("50");
    await p.locator('[data-testid^="est-cost-"] input').locator("visible=true").first().fill("20");
    await tid("k1-unsaved").waitFor({ timeout: 8000 });
    await first(142);
    await tid("k1-changed").waitFor({ timeout: 30000 });
    await require("../estimateLine.cjs").save(h);
    await tid("conflict-take").click({ timeout: 8000 });
    await tid("est-loss-go").waitFor({ timeout: 8000 });
    await first(150);
    await p.waitForFunction(() => Object.values(localStorage).some((v) => /"quantity":"150"/.test(v)), null, { timeout: 30000 });
    await tid("est-loss-go").click();
    await p.getByTestId("ue-save").waitFor({ state: "detached", timeout: 8000 });
    await emptied(p);
    await settle(p);
    Object.assign(db, { status: "draft", sentAt: null });
    h.expect((await refusedCards()) === 1 && db.doc.options[0].lines[0].quantity === "150", `С7 the third version is whole, the edits are on a card (${db.doc.options[0].lines[0].quantity}, ${await refusedCards()})`);
    await h.go("/triage");
    await p.locator('[data-testid^="rejected-choose-"]').locator("visible=true").first().click({ timeout: 30000 });
    await tid("conflict-keep").click({ timeout: 8000 });
    await p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").length, null, { timeout: 8000 });

    // С8: «Отправить», the save is refused
    await openLine("150");
    [bump, links] = [160, 0];
    await (await box("150")).fill("51");
    await tid("est-bar-send").click();
    // held: the words and no way to send, no link. Said at the end of the spec (it fails today), the rest is looked at first
    await p.getByTestId("send-changed").or(p.getByTestId("send-copy")).locator("visible=true").first().waitFor({ timeout: 20000 });
    await settle(p, { quietMs: 1500 });
    const held8 = { words: await p.getByTestId("send-changed").locator("visible=true").count(), ways: await p.getByTestId("send-copy").locator("visible=true").count(), links };
    const heldOk = held8.words === 1 && held8.ways === 0 && held8.links === 0;
    if (heldOk) {
      await h.shot("send-changed");
      // iOS shows no window over one that is still leaving
      await p.evaluate(() => {
        window.e2eBoth = false;
        const has = (x) => !!document.querySelector(`[data-testid="${x}"]`);
        new MutationObserver(() => { if (has("estimate-conflict") && has("send-changed")) window.e2eBoth = true; }).observe(document.body, { childList: true, subtree: true });
      });
      await tid("send-changed-go").click();
      await tid("estimate-conflict").waitFor({ timeout: 8000 });
      h.expect(!(await p.evaluate(() => window.e2eBoth)), "С8 the two versions open once «Отправить» has gone");
      await settle(p);
      const held = (await h.sheet().innerText()).replace(/\s+/g, " ");
      h.expect(/\$1,440\.00/.test(held) && /\$459\.00/.test(held), `С8 the two versions (${held})`);
      await tid("conflict-keep").click();
      await p.getByTestId("estimate-conflict").waitFor({ state: "detached", timeout: 8000 });
      await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
      await tid("send-copy").waitFor({ timeout: 20000 });
      for (let i = 0; i < 50 && !links; i++) await p.waitForFunction((t) => Date.now() - t > 200, await p.evaluate(() => Date.now()));
      h.expect(links === 1 && (await p.getByTestId("send-changed").count()) === 0, `С8 chosen: it can be sent (${links})`);
    } else {
      // on with the rest from a clean phone: no edits waiting, no card
      await h.shot("send-changed");
      queue = "[]";
      await p.goto(BLANK);
      await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.v1.") || k === "octo.cloud.v1.rejected").forEach((k) => localStorage.removeItem(k)));
    }

    // С10: the number of downspouts came from the other device
    const nine = await nineDownspouts(browser, installClock, BASE);
    Object.assign(drawing, { status: "ready", elements: nine.elements, settings: nine.settings });
    const work = nine.doc.options[0].lines.find((l) => l.source && /work=downspout(\||$)/.test(l.source.key));
    h.expect(work?.quantity === "9", `С10 nine downspouts (${work?.quantity})`);
    const there = (n) => {
      const d = JSON.parse(JSON.stringify({ ...nine.doc, savedAt: new Date().toISOString() }));
      d.options[0].lines.find((l) => l.id === work.id).quantity = String(n);
      Object.assign(db, { row: db.row + 1, doc: d, total: nine.total, at: d.savedAt });
    };
    there(9);
    await require("../estimateLine.cjs").open(h, EST);
    const downspouts = p.locator(`[data-testid="est-qty-${work.id}"] input`).locator("visible=true").first();
    const has = (n) => p.waitForFunction(([i, v]) => [...document.querySelectorAll(`[data-testid="est-qty-${i}"] input`)].some((x) => x.offsetParent && x.value === v), [work.id, String(n)], { timeout: 30000 });
    await tid(`est-line-${work.id}`).click({ timeout: 30000 });
    await has(9);
    await settle(p);
    there(8);
    await has(8);
    // the row is left: another one opens
    const other = nine.doc.options[0].lines.find((l) => l.id !== work.id && l.source && /part=elbow(\||$)/.test(l.source.key));
    await tid(`est-line-${other.id}`).click();
    await settle(p, { quietMs: 600 });
    h.expect((await p.getByTestId("est-linked").count()) === 0, "С10 nobody changed it here — nothing is asked");
    await p.locator(`[data-testid="est-qty-${other.id}"] input`).locator("visible=true").first().waitFor({ timeout: 8000 });
    await tid(`est-line-${work.id}`).click();
    await has(8);
    await downspouts.fill("7");
    await downspouts.blur();
    await tid("est-linked").waitFor({ timeout: 8000 });
    await tid("est-linked-keep").click();
    await p.getByTestId("est-linked").waitFor({ state: "hidden", timeout: 8000 });

    // С4: sent meanwhile
    base = db.row;
    Object.assign(db, { status: "sent", sentAt: new Date().toISOString(), row: db.row + 1 });
    q = await edit(p, 70, base);
    await h.go("/triage");
    await tid(`rejected-choose-${q}`).click({ timeout: 30000 });
    await tid("estimate-conflict").waitFor({ timeout: 8000 });
    await settle(p);
    const sent = (await h.sheet().innerText()).replace(/\s+/g, " ");
    h.expect(/Смету отправили клиенту/.test(sent) && /Сделать копию с правками/.test(sent) && !/Взять с этого/.test(sent), `С4 a copy, never into the sent one (${sent})`);
    await h.shot("sent");
    // last: #5571 — «Отправить» of a draft, the save refused: the editor takes the refused edits back (the card goes) and the send sheet then offers
    // the OTHER device's version, with a link made for it
    h.expect(heldOk, `С8 no way to send, no link made when the server refused the save (words ${held8.words}, ways ${held8.ways}, links ${held8.links})`);
  } finally {
    await ctx.close();
  }
};
