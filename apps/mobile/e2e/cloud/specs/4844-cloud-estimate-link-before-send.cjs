/**
 * e2e 4844 — #4828 against a real Supabase: the estimate's client link is LIVE on the server when «Send» opens, BEFORE anything is sent.
 * С1. ДАНО черновик сметы (сохранён в приложении, ещё в очереди). КОГДА открывается шторка «Отправить». ТОГДА «Готовим ссылку…» исчезает,
 *     на сервере уже есть ссылка (estimate_links), смета всё ещё «черновик»; страница клиента /p/<ссылка> открывается и говорит «обновляется» (не «больше не действует»).
 * С2. КОГДА нажато «Копировать ссылку». ТОГДА смета «отправлена» с ТЕМ ЖЕ токеном, и клиент видит её по той же ссылке.
 * Modelled on 103 (the same sign-in, lead, one-line estimate). Waits on what it checks.
 */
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
  // #5381: nothing of a version that was not sent, its name too — the page answers «being updated»
  await cp.waitForFunction(() => /is being updated|no longer valid|not found or is not ready/.test(document.body.innerText), null, { timeout: 15000 });
  const body = await cp.locator("body").innerText();
  h.expect(/is being updated/.test(body) && !/no longer valid/.test(body), "С1: the client opens the link at once — the page is there");
  h.expect(!body.includes(LINE), "С1: what was not sent is not shown");

  // С2: the send after the window keeps the same token
  await p.getByTestId("send-copy").click();
  await waitRows(admin, `estimates?id=eq.${est.id}&select=status`, (r) => r[0]?.status === "sent", "the estimate is sent");
  h.expect((await linkOf()) === link, "С2: sent with the SAME token");
  await cp.goto(`${BASE}/p/${link}`);
  await cp.waitForFunction((l) => document.body.innerText.includes(l), LINE, { timeout: 15000 });
  await ctx.close();
};
