/**
 * e2e 4844 — #4828 (the demo side; the server side is e2e/cloud 4844): the «Send» sheet and the client page of a link the server does not know.
 * С1. ДАНО черновик сметы, у клиента есть телефон, окно SMS открывается. КОГДА «Отправить → SMS». ТОГДА окно открылось и смета
 *     «отправлена» с токеном (в демо ссылка готова сразу; «Готовим ссылку…» и офлайн — облачный режим).
 * С3. ДАНО страница клиента /p/ и сервер не знает ссылки (ответ null). КОГДА клиент открывает ссылку. ТОГДА «Ссылка не найдена или ещё не
 *     готова» и кнопка «Обновить» — и НЕ «больше не действует».
 * Finds things by testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
const EID = "e-e2e-4844";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const est = async () => ((await h.db())?.estimates ?? []).find((e) => e.id === EID);

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  raw.db.customers.find((x) => x.id === base.customerId).phone = "(555) 010-4844";
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [{ ...doc.options[0], lines: [{ id: "l-own", group: "material", name: "Own line", quantity: "10", unit: "ft", unitPriceCents: 500 }] }];
  const draft = { ...base, id: EID, doc, number: "EST-4844", status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined };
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

  // С3: the client opens a link the server does not know yet
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await h.go("/p/tok_e2e4844_0123456789abcdef");
  await tid("portal-retry").waitFor({ timeout: 8000 });
  const text = await h.text();
  h.expect(!/больше не действует|no longer valid/.test(text), "С3: an unknown link is not «no longer valid»");
  h.expect(/не найдена или ещё не готова|not found or is not ready|No se encontró/.test(text), `С3: «not ready» (${text.slice(0, 120)})`);
};
