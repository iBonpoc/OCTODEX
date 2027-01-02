/**
 * e2e 5602 — a draft of an estimate saves itself (#5571; the founder 31.12: «у нас сохранение автоматически все… давай делать»).
 * С1. ДАНО черновик КОГДА правка и пауза ТОГДА смета на сервере с правкой, в шапке «сохранено», после перезагрузки правка на месте; «✕» без вопроса.
 * С2. ДАНО правка КОГДА сразу «✕» ТОГДА вопроса нет, правка на сервере; черновика правок на телефоне нет.
 * С3. ДАНО без сети КОГДА три правки с паузами ТОГДА «сохранено на телефоне», в очереди не больше двух записей (первая могла уйти); сеть пришла — на сервере последняя правка.
 * С4. ДАНО в строке неверное число ТОГДА запроса нет, тихая строка с причиной; число исправили — сохранено.
 * С5. ДАНО пришла чужая версия, пока правят ТОГДА наша не пишется поверх, «Готово» открывает сравнение.
 * С6. ДАНО сервер отказал самой записи (чужая версия пришла раньше) ТОГДА правки на экране, сказано, кто изменил, карточки отказа нет.
 * С7. ДАНО правки сохранились сами КОГДА «Вернуть как было при открытии» ТОГДА спрашивает, смета как при открытии и на сервере.
 * С8. ДАНО новая смета КОГДА есть клиент, адрес и строка ТОГДА создана на сервере один раз; перезагрузка открывает её же; «✕» без вопроса.
 * С9. ДАНО отправленная смета КОГДА правка и пауза ТОГДА запросов нет, статус прежний, «✕» спрашивает.
 * С10. ДАНО отказ пришёл, когда уже набрали дальше КОГДА вернули прежнее значение ТОГДА оно на экране и на телефоне, чужая версия его не заменяет.
 * С11. ДАНО сервер отказал по другой причине (адрес удалён) ТОГДА в шапке «не сохранено», причина и кнопка к карточке; сам не повторяет; сразу «Готово» — ничего не отправлено, сказано почему, правка и карточка на месте.
 * С12. ДАНО телефон не пишет правки ТОГДА карточка отказа остаётся и «на телефоне» не сказано; место появилось — карточка уходит.
 * С13. ДАНО отказ пришёл после «✕», правки есть только на карточке КОГДА потом сохранили другие правки ТОГДА карточка на месте.
 * С14. ДАНО отказ не из-за клиента, адреса или лида КОГДА исправили и «Готово» ТОГДА отправлено, карточка не мешает.
 * С15. ДАНО карточка — единственная копия правок КОГДА отклонены другие правки той же сметы ТОГДА обе карточки на месте (#5618).
 * С16. ДАНО под экраном карточки открыт редактор, который уже сохранял сам КОГДА с карточки отправили прежние правки и сервер их отклонил ТОГДА их новая карточка остаётся: редактор закрывает только свои (#5618).
 * The server is put in by the browser (page.route), as in 5526: it counts row_version and refuses an old base.
 * #5571: a draft's screen is its editor, without «Готово» — what «Готово» asked, «Отправить» asks (С5, С6, С10–С12); «✕» is «‹»; leaving is what saves at once (С14).
 */
const { settle } = require("../settle.cjs");
const id = (a) => `${a}5602000-0000-4000-8000-000000000001`;
const UID = id("a"), CO = id("c"), CU = id("d"), PR = id("e"), EST = id("f"), VER = id("b"), LINE = id("1"), OPT = id("2");
const AUTH = "sb-kgiaxygsjkyiquhjbxdg-auth-token";
exports.allowConsole = [/Failed to load resource/];

exports.run = async (h, { BASE }) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (x) => p.getByTestId(x).locator("visible=true").first();
  const count = (x) => p.getByTestId(x).locator("visible=true").count();
  const phone = h.layout.width < 820;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 2 * 86400;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 2 * 86400, expires_at: exp, refresh_token: "r5602", user };
  const doc = (qty) => ({
    options: [{ id: OPT, name: "Good", lines: [{ id: LINE, name: "Labor 5602", group: "labor", quantity: String(qty), unit: "hr", unitPriceCents: 900 }] }],
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: false },
    savedAt: new Date().toISOString(),
  });
  const row = (over) => ({ customer: CU, property: PR, status: "draft", title: "Work 5602", row: 1, doc: doc(80), total: 72000, at: new Date().toISOString(), sentAt: null, version: VER, ...over });
  const db = new Map([[EST, row()]]);
  const e = () => db.get(EST);
  const qtyOf = (x) => x?.doc.options[0].lines[0].quantity;
  /** every save the server was asked for; the next one comes second to another device's edit */
  const saves = [];
  let bump = 0;
  /** the answer of the next save waits for this; every save is refused for good (the address is deleted) */
  let gate = null;
  let deny = null;
  /** no network: the server does not answer at all */
  let off = false;
  await p.context().route("**/*.supabase.co/**", async (route) => {
    if (off) return route.abort("internetdisconnected");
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
      saves.push(a);
      if (gate) await gate;
      if (deny) return json({ code: "22023", message: "refused", hint: deny, details: null }, 400);
      const was = db.get(a.p_estimate_id);
      if (bump) Object.assign(was, { row: was.row + 1, doc: doc(bump), total: bump * 900, at: new Date().toISOString() });
      bump = 0;
      if (a.p_base_row_version !== null && a.p_base_row_version !== was.row) return json({ code: "40001", message: "the estimate was changed", hint: "row_version_conflict", details: null }, 409);
      Object.assign(was, { row: was.row + 1, doc: a.p_version.calc_inputs, total: a.p_version.totals.total, title: a.p_title, at: new Date().toISOString(), status: "draft" });
      return json(was.row);
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return rows([{ deleted_at: null, full_name: "Sam Carter", locale: "ru" }]);
    if (u.pathname === "/rest/v1/memberships")
      return /company_id=eq\./.test(u.search)
        ? rows([{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }])
        : rows([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return rows([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (u.pathname === "/rest/v1/customers") return rows([{ id: CU, company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }]);
    if (u.pathname === "/rest/v1/properties") return rows([{ id: PR, company_id: CO, customer_id: CU, address_line1: "12 Oak St", address_city: "Pasadena", address_state: "CA", created_at: "2026-11-02T00:00:00Z" }]);
    const picked = (key, x) => { const f = u.searchParams.get(key); return !f || !/^(eq|in)\./.test(f) || f.includes(x); };
    if (u.pathname === "/rest/v1/estimates" && req.method() === "POST") {
      const x = [JSON.parse(req.postData())].flat()[0];
      if (!db.has(x.id)) db.set(x.id, row({ customer: x.customer_id, property: x.property_id, version: null, row: 0 }));
      return rows([]);
    }
    if (u.pathname === "/rest/v1/estimate_versions" && req.method() === "POST") {
      const x = [JSON.parse(req.postData())].flat()[0];
      db.get(x.estimate_id).version = x.id;
      return rows([]);
    }
    if (u.pathname === "/rest/v1/estimates" && req.method() === "GET")
      return rows([...db].filter(([i]) => picked("id", i)).map(([i, x]) => ({ id: i, company_id: CO, customer_id: x.customer, property_id: x.property, title: x.title, status: x.status, current_version_id: x.version, sent_version_id: x.sentAt ? x.version : null, created_by: UID, created_at: "2026-11-03T00:00:00Z", updated_at: x.at })));
    if (u.pathname === "/rest/v1/estimate_versions" && req.method() === "GET")
      return rows([...db].filter(([i, x]) => x.version && picked("estimate_id", i) && picked("id", x.version)).map(([i, x]) => ({ id: x.version, estimate_id: i, version_no: 1, row_version: x.row, updated_by: UID, updated_at: x.at, saved_at: x.doc.savedAt, calc_inputs: x.doc, totals: { total: x.total, deposit: 0 }, sent_at: x.sentAt, locked_at: null, tax_enabled: false })));
    return rows([]);
  });
  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e5602")) return;
    localStorage.setItem("e2e5602", "1");
    localStorage.setItem(k, v);
  }, [AUTH, JSON.stringify(session)]);

  /** the server is asked, by the page's own clock */
  const until = async (ok, what, ms = 15_000) => {
    const end = Date.now() + ms;
    while (!ok() && Date.now() < end) await p.waitForFunction((t) => Date.now() - t > 100, await p.evaluate(() => Date.now()));
    h.expect(ok(), what);
  };
  const qty = () => p.locator(`[data-testid="est-qty-${LINE}"] input`).locator("visible=true").first();
  const has = (v) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="est-qty-${i}"] input`)].some((el) => el.offsetParent && el.value === x), [LINE, String(v)], { timeout: 15_000 });
  const openLine = async (v) => {
    await line.open(h, EST);
    await tid(`est-line-${LINE}`).click({ timeout: 15_000 });
    await has(v);
    await settle(p);
  };
  // from 820 the page's head has no state line (as before): the phone says it
  const head = (re, what) => (phone ? p.getByText(re).locator("visible=true").first().waitFor({ timeout: 15_000 }).catch(() => h.expect(false, what)) : Promise.resolve());
  /** «‹» of the phone's header (a draft; a sent one — «✕»); from 820 — Esc out of the field, the way up (as in 523) */
  const close = async () => {
    if (phone) return p.locator('[data-testid="hdr-close"], [data-testid="hdr-back"]').locator("visible=true").first().click();
    await p.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    await require("../sheet.cjs").escOnPage(p);
  };
  const closed = async (what) => {
    await p.getByTestId("ue-title").waitFor({ state: "detached", timeout: 8000 });
    h.expect((await p.getByTestId("k1-close-ask").count()) === 0, `${what}: nothing is asked`);
  };
  const drafts = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.v1.")).flatMap((k) => JSON.parse(localStorage.getItem(k) || "[]")).length);
  const noDraft = () => p.waitForFunction(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.v1.")).every((k) => !JSON.parse(localStorage.getItem(k) || "[]").length), null, { timeout: 8000 });
  /** time for a save that must not come: twice its rest, by the page's clock */
  const rest = async () => { await p.clock.runFor(4500); await settle(p); };
  /** a draft's own screen, or what is read of a sent one */
  const up = (timeout) => p.getByTestId("estimate-editor").or(p.getByTestId("estimate-head-status")).locator("visible=true").first().waitFor({ timeout });
  /** from a page under it, so that «✕» has where to go */
  const overCard = async () => {
    await h.go(`/estimate/${EST}`);
    await up(15_000);
    await line.open(h, EST);
    await tid(`est-line-${LINE}`).waitFor({ timeout: 15_000 });
    await settle(p);
  };

  // С1 (the company is on the phone first)
  await h.go(`/estimate/${EST}`);
  await up(20_000);
  await openLine(80);
  await qty().fill("81");
  await until(() => qtyOf(e()) === "81" && e().total === 72900, "С1 saved by itself");
  await head(/· сохранено$/, "С1 the header says «сохранено»");
  h.expect((await count("k1-unsaved")) === 0 && (await count("ue-hold")) === 0, "С1 no «Правки с момента открытия», no reason");
  await has(81); // the open line stays open
  await noDraft();
  await h.shot("saved");
  await p.reload();
  await tid(`est-line-${LINE}`).click({ timeout: 15_000 });
  await has(81);
  h.expect(saves.length === 1, `С1 one edit — one save (${saves.length})`);

  // С2
  await overCard();
  await tid(`est-line-${LINE}`).click();
  await has(81);
  await qty().fill("82");
  await close();
  await closed("С2");
  await until(() => qtyOf(e()) === "82", "С2 «✕» at once: saved");
  await noDraft();

  // С3
  await openLine(82);
  off = true;
  let asked = saves.length;
  const queued = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").filter((x) => x.op.k === "estimate.save").map((x) => x.op.doc.options[0].lines[0].quantity));
  for (const v of ["83", "84", "85"]) {
    await qty().fill(v);
    await p.waitForFunction((x) => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").some((y) => y.op.k === "estimate.save" && y.op.doc.options[0].lines[0].quantity === x), v, { timeout: 15_000 });
  }
  // the first may have been tried before the phone knew there is no network (the server may have it): the rest are one after it
  h.expect((await queued()).length <= 2 && (await queued()).at(-1) === "85", `С3 not a save per edit (${await queued()})`);
  await head(/· сохранено на телефоне$/, "С3 the header says «сохранено на телефоне»");
  await h.shot("offline");
  off = false;
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // the tab is looked at again: it sends at once
  await until(() => qtyOf(e()) === "85", "С3 the network is back: sent", 40_000);
  h.expect(saves.length <= asked + 2, `С3 not a request per edit (${saves.length - asked})`);

  // С4
  await openLine(85);
  asked = saves.length;
  await qty().fill("");
  await tid("ue-title").locator("input, textarea").first().fill("Title 5602");
  await tid("ue-hold").waitFor({ timeout: 15_000 });
  h.expect(/телефоне/.test(await tid("ue-hold").innerText()) && saves.length === asked, "С4 a line with no number: not saved, said why");
  await h.shot("hold");
  await qty().fill("86");
  await until(() => qtyOf(e()) === "86" && e().title === "Title 5602", "С4 put right: saved");
  await p.getByTestId("ue-hold").waitFor({ state: "detached", timeout: 8000 });

  // С5: the cursor is in the field, so the other device's version waits; then an edit
  await openLine(86);
  asked = saves.length;
  await qty().focus();
  Object.assign(e(), { row: e().row + 1, doc: doc(90), total: 81000, at: new Date().toISOString() });
  await tid("k1-changed").waitFor({ timeout: 30_000 });
  await qty().fill("87");
  await rest();
  h.expect(saves.length === asked && qtyOf(e()) === "90", "С5 never over the other device's version");
  await tid("k1-changed").waitFor({ timeout: 5000 });
  await tid("est-bar-send").click();
  await tid("conflict-take").waitFor({ timeout: 8000 });
  await settle(p);
  await h.shot("choice");
  await tid("conflict-take").click();
  await until(() => qtyOf(e()) === "87", "С5 «Взять»: on the server");

  // С6: the other device is first at the very moment of the save
  await openLine(87);
  bump = 95;
  await qty().fill("88");
  await tid("k1-changed").waitFor({ timeout: 30_000 });
  await has(88);
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").length, null, { timeout: 8000 });
  h.expect((await drafts()) === 1 && qtyOf(e()) === "95", "С6 refused: the edits are on the screen and on the phone, theirs on the server");
  await tid("est-bar-send").click();
  await tid("conflict-take").click({ timeout: 8000 });
  await until(() => qtyOf(e()) === "88", "С6 «Взять»: on the server");

  // С7
  await openLine(88);
  await qty().fill("70");
  await until(() => qtyOf(e()) === "70", "С7 saved by itself");
  await line.editorMenu(h, "k1-cancel");
  await tid("k1-cancel-ask").waitFor({ timeout: 5000 });
  await settle(p);
  await h.shot("revert");
  await tid("k1-cancel-yes").getByRole("button").click();
  await until(() => qtyOf(e()) === "88", "С7 as it was when opened, on the server too");
  await tid("ue-title").waitFor({ timeout: 5000 });
  h.expect(!(await line.editorMenuHas(h, "k1-cancel")), "С7 nothing more to take back");

  // С10: refused while the next number is typed already; then the refused one typed again
  await openLine(88);
  asked = saves.length;
  let answer;
  gate = new Promise((f) => { answer = f; });
  bump = 96;
  await qty().fill("87");
  await until(() => saves.length > asked, "С10 on its way");
  await qty().fill("89");
  await p.waitForFunction(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.v1.")).some((k) => localStorage.getItem(k).includes('"89"')), null, { timeout: 8000 });
  gate = null;
  answer();
  await tid("k1-changed").waitFor({ timeout: 30_000 });
  await qty().fill("87");
  await p.evaluate(() => document.activeElement?.blur?.()); // nothing in hand: the other version would be shown now
  await rest();
  await has(87);
  h.expect((await drafts()) === 1 && qtyOf(e()) === "96", "С10 the value typed back is an edit: on the screen and on the phone");
  await tid("est-bar-send").click();
  await tid("conflict-take").click({ timeout: 8000 });
  await until(() => qtyOf(e()) === "87", "С10 «Взять»: on the server");

  // С11
  const cards = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").length);
  await openLine(87);
  asked = saves.length;
  deny = "property_deleted";
  await qty().fill("86");
  await tid("ue-refused").waitFor({ timeout: 15_000 });
  await head(/· не сохранено$/, "С11 the header never says «сохранено»");
  h.expect(/Адрес удалён/.test(await tid("ue-refused").innerText()), "С11 why");
  await settle(p);
  await h.shot("refused");
  // «Отправить» right after it: nothing is sent, the screen stays, said why
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").length === 1, null, { timeout: 15_000 });
  asked = saves.length;
  await tid("est-bar-send").click();
  await p.getByTestId("toast").getByText("Правки сметы не сохранены").first().waitFor({ timeout: 8000 });
  await tid("ue-refused").waitFor({ timeout: 5000 });
  h.expect(saves.length === asked && (await cards()) === 1 && new URL(p.url()).pathname === `/estimate/${EST}` && (await count("send-preview")) === 0, "С11 «Отправить» at once: nothing sent, the card and the screen stay");
  if (!(await qty().count())) await tid(`est-line-${LINE}`).click();
  await has(86);
  asked = saves.length; // (the queue asks a few times by itself before it makes the card)
  await rest();
  h.expect(saves.length === asked && (await cards()) === 1 && (await count("k1-changed")) === 0, `С11 not sent again by itself, one card, nobody else is blamed (${saves.length - asked}, ${await cards()})`);
  await has(86);
  await tid("ue-refused").getByRole("button").first().click();
  await p.waitForURL((u) => u.pathname === "/triage" && u.searchParams.get("id").startsWith("rej-"), { timeout: 8000 });
  deny = null;
  await openLine(86); // the edits wait on the phone; opened again they go
  await until(() => qtyOf(e()) === "86", "С11 the address is back: saved");
  await rest();
  h.expect((await cards()) === 1, "С11 the card of the opening before — only the person closes it");

  // С13: refused when the screen was closed already — the card alone has the 77; then other edits, kept as a draft, opened again and saved
  await openLine(86);
  deny = "property_deleted";
  await qty().fill("77");
  await close();
  await closed("С13");
  const has77 = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").some((r) => r.estimateEdit?.doc.options[0].lines[0].quantity === "77"));
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").some((r) => r.estimateEdit?.doc.options[0].lines[0].quantity === "77"), null, { timeout: 30_000 });
  deny = null;
  await openLine(86);
  await qty().fill("");
  await tid("ue-title").locator("input, textarea").first().fill("Later 5602");
  await p.waitForFunction(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.v1.")).some((k) => localStorage.getItem(k).includes("Later 5602")), null, { timeout: 8000 });
  await openLine(86); // (an empty number is no edit: opened again, the draft has the title only)
  await until(() => e().title === "Later 5602", "С13 the later edits: saved");
  await rest();
  h.expect(await has77(), "С13 the card with the only copy of the 77 is still there");
  h.expect((await cards()) === 2, "С15 the card of the С11 refusal is there too");

  // С14: refused for a value, not for where it goes
  await openLine(86);
  deny = "bad_value";
  asked = saves.length;
  await qty().fill("84");
  await until(() => saves.length > asked, "С14 on its way");
  await head(/· не сохранено$/, "С14 refused");
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").some((r) => r.estimateEdit?.doc.options[0].lines[0].quantity === "84"), null, { timeout: 30_000 });
  h.expect((await has77()) && (await cards()) === 3, "С15 other edits refused: the card with the 77 is still there");
  deny = null;
  await qty().fill("85");
  // put right, it should save itself (2 s); what does not — is said at the end of the spec, and «Отправить» (the «Готово» of a draft) goes on
  await p.clock.runFor(4500);
  await settle(p);
  const selfSent = qtyOf(e()) === "85";
  if (!selfSent) await tid("est-bar-send").click();
  await until(() => qtyOf(e()) === "85", "С14 put right, «Отправить»: sent, the card is not asked to go first");
  if (await p.locator('[aria-modal="true"]').count()) await require("../sheet.cjs").pressEscUntilClosed(p);
  h.expect((await has77()) && (await cards()) === 2, "С15 only its own card went");

  // С16: an older refusal (the client was deleted, he is back) with a 78 that is nowhere else; the editor saves itself, then the 78 is sent again
  // from its card over the editor and refused — another version is there
  await settle(p);
  const REJ = "octo.cloud.v1.rejected";
  /** put in before the app starts again: written while it runs, the app would write over it */
  let puts = 0;
  const reloadWith = async (list) => {
    await p.context().addInitScript(([k, v, once]) => {
      if (sessionStorage.getItem(once)) return;
      sessionStorage.setItem(once, "1");
      localStorage.setItem(k, v);
    }, [REJ, JSON.stringify(list), `e2e5602-${++puts}`]);
    await p.reload();
  };
  const kept = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "[]"), REJ);
  const op78 = { k: "estimate.save", id: EST, versionId: id("7"), base: { versionId: VER, rowVersion: e().row }, customerId: CU, propertyId: PR, title: e().title, doc: { ...doc(78), savedAt: new Date(Date.now() - 60_000).toISOString() }, costs: {}, totalCents: 70200, depositCents: 0, marginPct: null };
  await reloadWith([
    ...(await kept()).filter((r) => !r.estimateEdit),
    { id: `trash-x-est-${EST}~old`, owner: { userId: UID, companyId: CO }, kind: "estimate.save", what: "change", href: "/settings/trash", labelKey: "c5432.rej.lost.estimate", reason: "customer_in_trash", error: "x", at: new Date().toISOString(), again: { parent: { kind: "customer", id: CU }, op: op78 } },
  ]);
  await openLine(85);
  await qty().fill("86");
  await until(() => qtyOf(e()) === "86", "С16 the editor saved itself");
  const has78 = (k) => p.evaluate((how) => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").some((r) => (how === "new" ? r.estimateEdit : r.again?.op)?.doc.options[0].lines[0].quantity === "78"), k);
  h.expect(await has78("old"), "С16 the older card is there");
  await tid("ue-refused").getByRole("button").first().click();
  await p.waitForURL((u) => u.pathname === "/triage", { timeout: 8000 });
  await tid(`rejected-resend-trash-x-est-${EST}~old`).click({ timeout: 8000 });
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").some((r) => r.estimateEdit?.doc.options[0].lines[0].quantity === "78"), null, { timeout: 30_000 });
  await rest();
  h.expect(await has78("new"), "С16 the editor under it did not take the card for its own");
  h.expect(qtyOf(e()) === "86", "С16 the 78 is not written over the newer version by itself");
  await reloadWith((await kept()).filter((r) => r.reason !== "estimate_changed_meanwhile"));
  const before12 = (await kept()).length;

  // С12
  await openLine(86);
  await p.evaluate(() => {
    const was = Storage.prototype.setItem;
    window.e2eFull = true;
    Storage.prototype.setItem = function (k, v) {
      if (window.e2eFull && k.startsWith("octo.drafts.v1.")) throw new DOMException("full", "QuotaExceededError");
      return was.call(this, k, v);
    };
  });
  bump = 97;
  await qty().fill("83");
  await tid("k1-write-failed").waitFor({ timeout: 30_000 });
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").filter((r) => r.reason === "estimate_changed_meanwhile").length === 1, null, { timeout: 15_000 });
  await rest();
  h.expect((await cards()) === before12 + 1, "С12 the card is the only place of the edits: it stays");
  if (phone) h.expect(!/сохранено на телефоне|· сохранено$/.test(await tid("screen-head").innerText()), "С12 not said to be kept");
  await p.evaluate(() => { window.e2eFull = false; });
  await qty().fill("84");
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.cloud.v1.rejected") || "[]").filter((r) => r.reason === "estimate_changed_meanwhile").length, null, { timeout: 15_000 });
  h.expect((await drafts()) === 1, "С12 written on the phone: the card goes");
  await tid("est-bar-send").click();
  await tid("conflict-take").click({ timeout: 8000 });
  await until(() => qtyOf(e()) === "84", "С12 «Взять»: on the server");

  // С8
  await h.go(`/estimate/new?customerId=${CU}&propertyId=${PR}`);
  await line.ready(h);
  asked = saves.length;
  await rest();
  h.expect(saves.length === asked && db.size === 1, "С8 opened and left alone: nothing is made");
  await line.addCustom(h, "New 5602", 50);
  await until(() => db.size === 2, "С8 the estimate is made by itself");
  const made = [...db.keys()].find((x) => x !== EST);
  await p.waitForURL((u) => u.searchParams.get("id") === made, { timeout: 8000 });
  await p.reload();
  await tid("ue-title").waitFor({ timeout: 15_000 });
  await p.getByText("New 5602").locator("visible=true").first().waitFor({ timeout: 15_000 });
  await tid("ue-title").locator("input, textarea").first().fill("Named 5602");
  await until(() => db.get(made).title === "Named 5602", "С8 the next edit goes into the same one");
  await noDraft();
  h.expect(db.size === 2, "С8 one estimate, not two");

  // С9
  Object.assign(e(), { status: "sent", sentAt: new Date().toISOString(), row: e().row + 1 });
  await overCard();
  await tid(`est-line-${LINE}`).click();
  await has(84);
  asked = saves.length;
  await qty().fill("60");
  await tid("k1-unsaved").waitFor({ timeout: 8000 });
  await rest();
  h.expect(saves.length === asked && e().status === "sent" && qtyOf(e()) === "84", "С9 a sent one never saves itself");
  await close();
  await tid("k1-close-ask").waitFor({ timeout: 5000 });

  // С14, last: it fails today (#5571 — after a refusal of a value the draft no longer saves by itself, nor on the way out)
  h.expect(selfSent, "С14 a refused value put right saves itself");
};
