// Страницы клиента (/p/, /f/, /legal/) с демо-документом.
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const { openedDoc, watchPrint } = require(path.join(E2E, "docView.cjs"));
const P = "/p/demo0handyman0estimate0000000001";

const lang = (l) => async (h) => {
  await h.go("/more");
  await h.page.evaluate((v) => {
    const s = JSON.parse(localStorage.getItem("octo.db.v5"));
    s.db.company.docLanguage = v;
    localStorage.setItem("octo.db.v5", JSON.stringify(s));
  }, l);
};
const sign = async (h) => { await h.go(P); await h.sign("Linda Alvarez"); };

// форма компании подменяется в браузере (как e2e 178): в демо без сервера её нет
const form = async (h) => {
  await h.page.route("**/functions/v1/lead-intake*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, form: { company: "Sunset Gutters", language: "en", captcha: false, sms_consent: true, categories: [
    { id: "0b000000-0000-4000-8000-000000000001", key: "gutters" }, { id: "0b000000-0000-4000-8000-000000000002", name: "Window cleaning" }] } }) }));
  await h.go("/f/f0123456789abcdef0123456789abcdef");
};
module.exports = [
  { name: "client-p-estimate", title: "Клиент /p/ · смета", kind: "client", keys: ["/p/[token]"], run: async (h) => { await h.go(P); } },
  { name: "client-p-estimate-es", title: "Клиент /p/ · смета по-испански", kind: "client", keys: ["/p/[token] (es)"], run: async (h) => { await lang("es")(h); await h.go(P); } },
  { name: "client-p-sign-open", title: "Клиент /p/ · согласие включено, поле подписи, кнопка выключена", kind: "state", keys: ["/p/[token] (подпись)"], run: async (h) => { await h.go(P); await h.page.getByRole("switch", { name: /E-SIGN/ }).last().click(); await h.page.waitForTimeout(500); } },
  { name: "client-p-signed", title: "Клиент /p/ · подписано, ждёт подписи компании", kind: "client", keys: ["/p/[token] (после подписи)"], run: sign },
  { name: "client-p-pdf", title: "Клиент /p/ · окно «PDF»", kind: "pdf", keys: ["/p/[token] PDF"], tall: false, run: async (h) => { await h.go(P); await watchPrint(h.page); await h.page.getByRole("button", { name: /PDF/ }).last().click(); await openedDoc(h.page); } },
  { name: "client-p-missing", title: "Клиент /p/ · ссылка не найдена", kind: "client", keys: ["/p/zzz"], run: async (h) => { await h.go("/p/zzz-no-token"); } },
  { name: "client-f-form", title: "Клиент /f/ · форма заявки", kind: "client", keys: ["/f/[token]"], run: form },
  { name: "client-f-form-error", title: "Клиент /f/ · отправка пустой формы (ошибки в полях)", kind: "state", keys: ["/f/[token] (ошибка)"], run: async (h) => { await form(h); await h.page.locator('[data-testid="intake-send"] [role="button"], [data-testid="intake-send"] button').first().click({ force: true }); await h.page.waitForTimeout(600); } },
  { name: "client-f-missing", title: "Клиент /f/ · ссылка не найдена", kind: "client", keys: ["/f/zzz"], run: async (h) => { await h.go("/f/zzz-no-token"); } },
  { name: "client-legal-privacy", title: "Клиент /legal/privacy", kind: "client", keys: ["/legal/privacy"], run: async (h) => { await h.go("/legal/privacy"); } },
  { name: "client-legal-terms", title: "Клиент /legal/terms", kind: "client", keys: ["/legal/terms"], run: async (h) => { await h.go("/legal/terms"); } },
];
