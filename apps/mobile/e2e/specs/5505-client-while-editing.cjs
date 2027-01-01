/**
 * e2e 5505 — #5381: the client's page while the contractor changes a sent estimate. Every view; the server's part — by page.route.
 * С1 ДАНО отправленная смета. КОГДА подрядчик открыл её редактор, поправил и ушёл без «Готово». ТОГДА у клиента та же смета, её можно подписать.
 * С2 ДАНО изменена и сохранена. ТОГДА «The estimate is being updated», кто пришлёт и кнопка звонка; ни строк, ни сумм, ни подписи, ни PDF.
 * С3 ДАНО отправлена снова. ТОГДА по той же ссылке новая версия и одна строка «Updated <дата>» под номером; первой отправке её нет.
 * С4 ДАНО у клиента открыта прежняя версия. КОГДА он подписывает, а отправлена уже другая (или её снова меняют). ТОГДА подпись не
 *    записана, страница показывает то, что есть сейчас, и говорит об этом; новую версию он подписывает там же.
 * С5 ДАНО ссылка до первой отправки. ТОГДА «not ready yet» — ни «обновляется», ни «недействительна».
 */
const DB = "octo.db.v5";
const TOKEN = "tok-5505-client";
const REST = "**/rest/v1/rpc/";
const doc = (id, name, cents) => ({
  options: [{ id, name: "Option", lines: [{ id: `l-${id}`, name, group: "labor", quantity: "1", unit: "ea", unitPriceCents: cents }] }],
  settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" } },
});
const base = { company: { name: "Acme Gutters", phone: "(323) 555-0155", contacts: [], licenses: [] }, doc_language: "en" };
const sent = (id, name, cents, more) => ({ ...base, number: "EST-5505", title: "Roof line", status: "viewed", sent_at: "2026-12-20T20:00:00Z", customer: { name: "Ann Client" }, property: { address: "12 Oak St" }, doc: doc(id, name, cents), invoices: [], approval: null, ...more });
// as the server of today answers a draft (20261226485000)
const draft = (more) => ({ ...base, status: "draft", doc: doc("draft", "", 0), ...more });

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const none = async (id, why) => h.expect((await p.getByTestId(id).locator("visible=true").count()) === 0, why);
  const put = async (patch) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    st.db.estimates = st.db.estimates.map((e) => (e.id === "e6" ? { ...e, token: TOKEN, approval: undefined, linkRevokedAt: undefined, validUntil: undefined, ...patch } : e));
    st.db.company = { ...st.db.company, phone: "(323) 555-0155" };
    await h.seed(DB, st);
  };

  // С1: opened, typed, left without «Готово»
  await h.go("/today");
  await put({ status: "sent" });
  await require("../estimateLine.cjs").open(h, "e6");
  await tid("ue-title").waitFor({ timeout: 8000 });
  await tid("ue-title").locator("input, textarea").first().fill("Unsent 5505");
  await p.waitForFunction(() => /Unsent 5505/.test(localStorage.getItem("octo.drafts.v1.demo") ?? ""), null, { timeout: 8000 });
  await h.go(`/p/${TOKEN}`);
  await tid("portal-sign").waitFor({ timeout: 8000 });
  await tid("portal-pdf").waitFor({ timeout: 8000 });
  h.expect(!/Unsent 5505|being updated/.test(await h.text()), "С1: opened by the contractor and left — the client has the estimate that was sent, to sign");

  // С2: changed and saved — the demo's own page
  await h.go("/today");
  await put({ status: "draft", title: "Unsent 5505", sentAt: undefined, lastSentAt: new Date(Date.now() - 864e5).toISOString() });
  await h.go(`/p/${TOKEN}`);
  await tid("portal-updating").waitFor({ timeout: 8000 });
  await tid("portal-call").waitFor({ timeout: 5000 });
  h.expect(!/Unsent 5505|\$/.test(await h.text()), "С2: the demo's page the same");

  // С2: …and by the server's answer
  let answer = draft({ number: "EST-5505", sent_at: "2026-12-20T20:00:00Z", customer: { name: "Ann Client" } });
  await p.route(`${REST}portal_estimate*`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(answer) }));
  await p.route(`${REST}portal_change_order*`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  const LINK = "/p/tok_e2e5505_0123456789abcdef";
  await h.go(LINK);
  await tid("portal-updating").waitFor({ timeout: 8000 });
  await h.expectText(/The estimate is being updated.*Acme Gutters will send you the new version/, "С2: what happens and who sends the new one");
  const call = tid("portal-call");
  const box = await call.boundingBox();
  h.expect(!!box && box.height >= (h.layout.width >= 1280 ? 32 : h.layout.width >= 820 ? 36 : 40) && /Call/.test(await call.innerText()), "С2: the call is a button");
  h.expect(!/\$|Roof line/.test(await h.text()), "С2: no sum, no title");
  for (const id of ["portal-sign", "portal-pdf"]) await none(id, `С2: no ${id}`);
  await h.shot("updating");

  // С5
  answer = draft({});
  await h.go(LINK);
  await h.expectText(/The estimate is not ready yet.*Acme Gutters will send it to you/, "С5: nothing was sent yet");
  h.expect(!/being updated|no longer valid|not found/.test(await h.text()), "С5: not «updated», not a dead link");
  await tid("portal-call").waitFor({ timeout: 5000 });

  // С3: sent once — no «updated»; sent again — one line under the number
  answer = sent("o1", "First work", 100000);
  await h.go(LINK);
  await p.getByText("First work").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(!/Updated/.test(await h.text()), "С3: the first send is not «updated»");

  // С4: the page above is the old version; the contractor has sent another one with the same total
  // (the refusal — by a fetch of our own: a 400 from the network is an error of the console, which the runner fails on)
  const asked = [];
  await p.exposeFunction("accept5505", (body) => {
    const b = JSON.parse(body || "{}");
    asked.push(b.p_option_id);
    if (b.p_option_id !== "o2") return { status: 400, body: { code: "22023", message: "option does not belong to the sent version" } };
    answer = { ...answer, status: "awaiting_countersign", updated_at: undefined, approval: { option_id: "o2", signer_name: "Ann Client", signed_at: new Date().toISOString(), selection: { addon_ids: [], total: 100000, deposit: 0 } } };
    return { status: 200, body: answer };
  });
  const ownFetch = () => {
    const real = window.fetch.bind(window);
    window.fetch = async (u, o) => {
      if (!String(u && u.url ? u.url : u).includes("/rpc/portal_accept")) return real(u, o);
      const r = await window.accept5505(o && o.body);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    };
  };
  await p.evaluate(ownFetch);
  await p.addInitScript(ownFetch);
  answer = sent("o2", "Other work", 100000, { sent_at: "2026-12-22T20:00:00Z", updated_at: "2026-12-22T20:00:00Z" });
  await h.sign("Ann Client");
  await tid("portal-refused").waitFor({ timeout: 8000 });
  await h.expectText(/your signature was not saved.*read the new version/, "С4: said in plain words");
  const text = await h.text();
  h.expect(/Other work/.test(text) && !/First work/.test(text), "С4: the page shows the version sent now");
  h.expect((text.match(/Updated 12\/22\/2026/g) ?? []).length === 1 && /EST-5505 \| Updated 12\/22\/2026/.test(text), "С3: one line under the number");
  h.expect((await p.getByRole("switch", { name: /E-SIGN/ }).last().getAttribute("aria-checked")) !== "true", "С4: the consent given to the old version is not kept");
  await tid("portal-refused").scrollIntoViewIfNeeded();
  await h.shot("refused");
  await h.go(LINK);
  await p.getByText("Other work").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("updated");
  await h.sign("Ann Client");
  await h.expectText(/Estimate signed|signed/i, "С4: the new version is signed");
  h.expect(asked.join() === "o1,o2", `С4: each signature named the version it was for (${asked})`);

  // …and taken back to change once more
  answer = sent("o1", "First work", 100000);
  await h.go(LINK);
  await p.getByText("First work").locator("visible=true").first().waitFor({ timeout: 8000 });
  answer = draft({ number: "EST-5505", sent_at: "2026-12-20T20:00:00Z", customer: { name: "Ann Client" } });
  await h.sign("Ann Client");
  await tid("portal-updating").waitFor({ timeout: 8000 });
  await h.expectText(/signature was not saved/, "С4: being changed — he is told the signature was not kept");
};
