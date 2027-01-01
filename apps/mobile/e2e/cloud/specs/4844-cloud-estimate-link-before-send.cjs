/**
 * e2e 4844 — #4828 against a real Supabase: the estimate's client link is LIVE on the server when «Send» opens, BEFORE anything is sent.
 * С1. ДАНО черновик сметы (сохранён в приложении, ещё в очереди). КОГДА открывается шторка «Отправить». ТОГДА «Готовим ссылку…» исчезает,
 *     на сервере уже есть ссылка (estimate_links), смета всё ещё «черновик»; страница клиента /p/<ссылка> открывается и говорит «ещё не готова» (не «больше не действует»).
 * С2. КОГДА нажато «Копировать ссылку». ТОГДА смета «отправлена» с ТЕМ ЖЕ токеном, и клиент видит её по той же ссылке.
 * С3. (#5381) ДАНО страница клиента открыта. КОГДА смету изменили и сохранили, а он подписывает. ТОГДА подпись не принята, страница говорит
 *     «обновляется», в ответе сервера ничего о смете; отправили снова — та же ссылка, новая версия и «Updated <дата>».
 * Modelled on 103 (the same sign-in, lead, one-line estimate). Waits on what it checks.
 */
const path = require("node:path");
const { helpers } = require("../../h.cjs");
const { signIn, waitRows } = require("../signIn.cjs");

const LINE = "Link line 4844 (тестовые)";
const PRICE = "1850"; // a sample price (rule 9)

exports.run = async (h, { seed, admin, browser, BASE }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  const A = a1.companyId;
  await signIn(h, a1);

  const phone = `626555${String(Date.now()).slice(-4)}`;
  await h.go("/lead/new");
  await p.getByPlaceholder("(555) 555-0100").last().pressSequentially(phone);
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Link Lead 4844");
  await p.getByPlaceholder("Улица, дом, офис").last().fill("4844 Cloud St");
  await p.getByPlaceholder("Pasadena").last().fill("Glendale");
  await h.click("Сохранить лид");
  await p.waitForFunction(() => /\/lead\//.test(location.pathname), null, { timeout: 8000 });
  const leadId = p.url().split("/lead/")[1];
  await h.clickText("Сметы");
  await h.click("Смета");
  await require("../../estimateLine.cjs").addCustom(h, LINE, PRICE);
  await require("../../estimateLine.cjs").saveSend(h);

  // С1: the sheet is open; the link is made on the server before any press
  await p.getByTestId("send-copy").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => !/Готовим ссылку/.test(document.body.innerText), null, { timeout: 20000 });
  const [est] = await waitRows(admin, `estimates?company_id=eq.${A}&lead_id=eq.${leadId}&select=id,status`, (r) => r.length === 1, "the estimate on the server");
  h.expect(est.status === "draft", `С1: nothing is sent yet — the estimate stays a draft (${est.status})`);
  const owner = await (await fetch(`${seed.url}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: seed.anonKey, "content-type": "application/json" }, body: JSON.stringify({ email: a1.email, password: a1.password }),
  })).json();
  const linkOf = async () => {
    const rows = await (await fetch(`${seed.url}/rest/v1/rpc/estimate_links`, {
      method: "POST", headers: { apikey: seed.anonKey, authorization: `Bearer ${owner.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ p_company_id: A }),
    })).json();
    return (rows.find?.((x) => x.estimate_id === est.id) ?? {}).token;
  };
  const link = await linkOf();
  h.expect(typeof link === "string" && link.length >= 20, "С1: the link is on the server before «Send» is pressed");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", reducedMotion: "reduce" });
  const cp = await ctx.newPage();
  await cp.goto(`${BASE}/p/${link}`);
  // #5381: nothing of a version that was not sent, its name too — the page answers «not ready yet» (nothing went to the client)
  await cp.waitForFunction(() => /not ready yet|being updated|no longer valid|not found/.test(document.body.innerText), null, { timeout: 15000 });
  const body = await cp.locator("body").innerText();
  h.expect(/The estimate is not ready yet/.test(body) && !/no longer valid|being updated|not found/.test(body), "С1: the client opens the link at once — the page is there, nothing was sent yet");
  h.expect(!body.includes(LINE), "С1: what was not sent is not shown");
  const answered = async () => JSON.stringify(await (await fetch(`${seed.url}/rest/v1/rpc/portal_estimate`, {
    method: "POST", headers: { apikey: seed.anonKey, "content-type": "application/json" }, body: JSON.stringify({ p_token: link }),
  })).json());
  const head = await answered();
  h.expect(/"status":"draft"/.test(head) && !head.includes(LINE), "С1: the server's answer is the head only");

  // С2: the send after the window keeps the same token
  await p.getByTestId("send-copy").click();
  await waitRows(admin, `estimates?id=eq.${est.id}&select=status`, (r) => r[0]?.status === "sent", "the estimate is sent");
  h.expect((await linkOf()) === link, "С2: sent with the SAME token");
  await cp.goto(`${BASE}/p/${link}`);
  await cp.waitForFunction((l) => document.body.innerText.includes(l), LINE, { timeout: 15000 });
  h.expect(!/Updated \d/.test(await cp.locator("body").innerText()), "С2: the first send is not «updated»");

  // С3 (#5381): the client keeps that page open; the contractor changes the estimate — the old version is not signed any more
  const ch = helpers(cp, BASE, path.join(__dirname, "../../out"), "cloud-4844-client", { legacyWaits: true });
  await require("../../estimateLine.cjs").open(h, est.id);
  const title = p.getByTestId("ue-title").locator("visible=true").first();
  await title.waitFor({ timeout: 20000 });
  await title.locator("input, textarea").first().fill("Changed 4844");
  await require("../../estimateLine.cjs").save(h);
  await waitRows(admin, `estimates?id=eq.${est.id}&select=status`, (r) => r[0]?.status === "draft", "the changed estimate is a draft again");
  await ch.sign("Link Client");
  await cp.getByTestId("portal-updating").waitFor({ timeout: 15000 });
  h.expect(/signature was not saved/.test(await cp.locator("body").innerText()), "С3: the client is told his signature was not kept");
  h.expect((await admin(`estimate_approvals?estimate_id=eq.${est.id}&select=id`)).length === 0, "С3: nothing is signed");
  const changed = await answered();
  h.expect(!changed.includes(LINE) && !changed.includes("Changed 4844") && !changed.includes("185000"), "С3: being changed — no line, name or sum in the answer");

  // …and sent again: the same link, the new version, «Updated»
  await h.go(`/estimate/${est.id}?send=1`);
  await p.getByTestId("send-copy").waitFor({ timeout: 20000 });
  await p.waitForFunction(() => !/Готовим ссылку/.test(document.body.innerText), null, { timeout: 20000 });
  await p.getByTestId("send-copy").click();
  await waitRows(admin, `estimates?id=eq.${est.id}&select=status`, (r) => r[0]?.status === "sent", "sent again");
  h.expect((await linkOf()) === link, "С3: the link is the same");
  await cp.goto(`${BASE}/p/${link}`);
  await cp.waitForFunction((l) => document.body.innerText.includes(l), "Changed 4844", { timeout: 15000 });
  h.expect(/Updated \d+\/\d+\/\d+/.test(await cp.locator("body").innerText()), "С3: «Updated» with the day");
  await ctx.close();
};
