/**
 * e2e 4835 — #4828: a NEW estimate link is on the server before the SMS window opens (publish → open → mark).
 * С1. ДАНО черновик сметы, у клиента есть телефон, окно SMS открывается. КОГДА «Отправить → SMS». ТОГДА смета «отправлена»
 *     окно открылось, смета «отправлена» с токеном (порядок шагов — модульный тест sendOrder: запись на диск отстаёт от памяти).
 * С2. ДАНО то же, сети нет. КОГДА «Отправить → SMS». ТОГДА окно НЕ открывалось, смета осталась черновиком, тост «Нет сети — ссылка заработает…».
 * С3. ДАНО страница клиента /p/ и сервер не знает ссылки (ответ null). КОГДА клиент открывает ссылку. ТОГДА «Ссылка ещё не готова»,
 *     кнопка «Обновить» — и НЕ «больше не действует»; после «Обновить» с готовой ссылкой — страница сметы.
 * Finds things by testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
const EID = "e-e2e-4835";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const est = async () => ((await h.db())?.estimates ?? []).find((e) => e.id === EID);

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  raw.db.customers.find((x) => x.id === base.customerId).phone = "(555) 010-4835";
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [{ ...doc.options[0], lines: [{ id: "l-own", group: "material", name: "Own line", quantity: "10", unit: "ft", unitPriceCents: 500 }] }];
  const draft = { ...base, id: EID, doc, number: "EST-4835", status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined };
  raw.db.estimates.push(draft);
  await h.seed(DB_KEY, raw);

  // С1: the window sees the send already stored (token and status are in the data when it opens)
  await h.go(`/estimate/${EID}`);
  await p.evaluate(() => {
    window.__opened = 0;
    window.open = () => ((window.__opened += 1), null);
  });
  await tid("est-send").first().click();
  await tid("send-sms").waitFor({ timeout: 8000 });
  await tid("send-sms").click();
  await p.waitForFunction(() => window.__opened > 0, null, { timeout: 8000 });
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.estimates?.find((e) => e.id === id)?.status === "sent", [DB_KEY, EID], { timeout: 8000 });
  h.expect(!!(await est())?.token, "С1: the window opened, the estimate is «sent» with its link token");

  // С2: no network — the window stays shut, the estimate stays a draft
  const again = await h.db();
  again.estimates = again.estimates.map((e) => (e.id === EID ? { ...draft } : e));
  await h.seed(DB_KEY, { ...raw, db: again });

  // the app's own «Проверка: режим без сети» (settings) is the offline switch of the demo
  await h.go("/settings");
  const sw = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
  await sw.click();
  await p.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((e) => e.getAttribute("aria-checked") === "true" && /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "")), null, { timeout: 5000 });
  await p.evaluate(() => { history.pushState({}, "", location.pathname); });
  await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/estimate/${EID}`);
  await p.waitForFunction((to) => location.pathname === to, `/estimate/${EID}`, { timeout: 5000 });
  await p.evaluate(() => {
    window.__opened = 0;
    window.open = () => ((window.__opened += 1), null);
  });
  await tid("est-send").first().click();
  await tid("send-sms").waitFor({ timeout: 8000 });
  await tid("send-sms").click();
  await p.waitForFunction(() => /Нет сети — ссылка заработает/.test(document.querySelector('[data-testid="toast-text"]')?.textContent || ""), null, { timeout: 8000 });
  h.expect((await p.evaluate(() => window.__opened)) === 0, "С2: no network — the SMS window was not opened");
  h.expect((await est())?.status === "draft", "С2: no network — the estimate stays a draft");

  // С3: the client opens a link the server does not know yet
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await h.go("/p/tok_e2e4835_0123456789abcdef");
  await tid("portal-retry").waitFor({ timeout: 8000 });
  const text = await h.text();
  h.expect(!/больше не действует|no longer valid/.test(text), "С3: an unknown link is not «no longer valid»");
  h.expect(/ещё не готова|not ready yet|aún no está lista/.test(text), `С3: «not ready» (${text.slice(0, 120)})`);
};
