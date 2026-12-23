const { settle } = require("../settle.cjs");
/**
 * e2e 5126 — «Требует внимания»: «Напомнить» only where something can be sent, and it opens the send window; no «отправлено» and the
 * reason stays until it is really sent. Elsewhere «Открыть». «Мастер опаздывает» says whom the call goes to.
 * С1 ДАНО просроченный счёт, КОГДА «Напомнить», ТОГДА окно напоминания на счёте; тоста нет; после перезагрузки дело на месте.
 * С2 ДАНО смета без ответа, КОГДА «Напомнить», ТОГДА окно отправки сметы.
 * С3 ДАНО смета, клиенту которой некуда написать, ТОГДА «Открыть», не «Напомнить».
 */
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const top = () => p.locator('[data-testid^="triage-top-"]').locator("visible=true").first();
  const topId = async () => (await top().getAttribute("data-testid")).slice("triage-top-".length);
  await h.go("/triage");
  const base = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const only = async (patch) => {
    const raw = JSON.parse(JSON.stringify(base));
    Object.assign(raw.db, { leads: [], visits: [], tasks: [], jobs: [], estimates: [], invoices: [], notices: [], creditNotes: [] }, patch(raw.db));
    await h.seed(KEY, raw);
    await h.go("/triage");
    await top().waitFor({ timeout: 8000 });
    await settle(p);
  };
  const noToast = async (where) => h.expect(!/Напоминание отправлено/.test(await p.locator("body").innerText()), `${where}: nothing says it was sent`); // i18n-old: ok

  // С1: an overdue invoice
  const overdue = () => ({ invoices: base.db.invoices.filter((i) => i.id === "i1").map((i) => ({ ...i, dueDate: "2026-01-02" })) });
  await only(overdue);
  h.expect((await topId()) === "inv-i1", `the overdue invoice on top (${await topId()})`);
  await vis("triage-remind").first().click();
  await p.getByTestId("invoice-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.sheet().getByText("Напомнить", { exact: false }).first().waitFor({ timeout: 5000 });
  await noToast("С1");
  await h.go("/triage");
  await top().waitFor({ timeout: 8000 });
  h.expect((await topId()) === "inv-i1", "С1 the reason stays until it is sent");

  // С2: an estimate with no answer
  const quiet = () => ({ estimates: base.db.estimates.filter((e) => e.id === "e6").map((e) => ({ ...e, sentAt: "2026-01-02T12:00:00.000Z", depositCents: 0 })) });
  await only(quiet);
  h.expect((await topId()) === "est-e6", `the unanswered estimate on top (${await topId()})`);
  await vis("triage-remind").first().click();
  await p.getByTestId("estimate-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.sheet().waitFor({ timeout: 5000 });
  await noToast("С2");

  // С3: nothing to send to
  await only((db) => ({ ...quiet(), customers: db.customers.map((c) => ({ ...c, phone: "", email: "", people: [] })) }));
  h.expect((await vis("triage-remind").count()) === 0 && (await vis("triage-open").count()) === 1, "С3 «Открыть», not «Напомнить»");
};
