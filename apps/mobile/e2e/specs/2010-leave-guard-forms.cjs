/**
 * e2e 2010 — the forms that are not editors ask before «назад» drops what is typed (#2010, rule 5; ui/templates/useLeaveGuard.tsx,
 * the same question as «Новая работа» — e2e 2354 — and the editors — e2e 552). The browser's back stands for the iOS back swipe and
 * the Android system «Назад»; the header's «‹» where it is drawn.
 * С1 ДАНО поставщик открыт из списка, без правок КОГДА «назад» ТОГДА экран уходит без вопроса.
 * С2 ДАНО у поставщика изменён телефон КОГДА «назад» ТОГДА «Сохранить изменения?»; «Продолжить правку» — телефон на месте; снова «назад» и
 *    «Не сохранять» — к списку поставщиков.
 * С3 ДАНО «Расписание» открыто из «Адрес» компании, изменён рабочий день КОГДА «назад» ТОГДА тот же вопрос; «Не сохранять» — к «Адрес».
 * By testID (rule 19): `sup-card-sup-hd`, `sup-phone`, the question's `unsaved-discard` / `unsaved-keep`.
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname;
  const onPath = (re, what) => waited(p.waitForFunction((src) => new RegExp(src).test(location.pathname), re.source, { timeout: 8000 })).then(() => h.expect(re.test(path()), `${what} (${path()})`));
  const askShown = async (what) => {
    await tid("unsaved-discard").waitFor({ state: "visible", timeout: 8000 });
    h.expect(await tid("unsaved-discard").isVisible(), what);
  };
  const noAsk = async (what) => h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 0, what);
  const phone = () => tid("sup-phone").locator("input").last();

  // the supplier, opened in the app (the browser's back is then the app's own)
  const openSupplier = async () => {
    await h.go("/purchase-orders?view=suppliers");
    await tid("sup-card-sup-hd").click();
    await onPath(/^\/suppliers\/sup-hd$/, "the supplier is open from the list");
    await phone().waitFor({ state: "visible", timeout: 8000 });
  };

  // С1: nothing changed — the back goes at once
  await openSupplier();
  await p.goBack();
  await onPath(/^\/purchase-orders$/, "С1: no edits — the back leaves at once");
  await noAsk("С1: no question");

  // С2: the phone changed — the back is held and asks; «Продолжить правку» keeps it; «Не сохранять» goes on
  await openSupplier();
  await phone().fill("(555) 010-0199");
  await p.goBack();
  await askShown("С2: the back over a changed phone asks «Сохранить изменения?»");
  await h.expectText(/Сохранить изменения\?/, "С2: the question's words");
  h.expect((await p.getByTestId("unsaved-save").locator("visible=true").count()) === 1, "С2: «Сохранить» — the form's own save is in the question (#4661 PR-3)");
  await h.shot("supplier-back-asks");
  await tid("unsaved-keep").click();
  await sheetGone(p);
  h.expect(/0199/.test(await phone().inputValue()), "С2: «Продолжить правку» — the typed phone is kept");
  await p.goBack();
  await askShown("С2: the back asks again");
  await tid("unsaved-discard").click();
  await sheetGone(p);
  await onPath(/^\/purchase-orders$/, "С2: «Не сохранять» — the back goes on to the list");
  const db = await h.db();
  h.expect((db.suppliers || []).find((s) => s.id === "sup-hd")?.phone === "(555) 010-0100", "С2: nothing was saved");

  // С3: «Расписание» from the company's address — a workday switched — the back asks; «Не сохранять» goes back to the address
  await h.go("/company/address");
  await p.getByRole("button", { name: /^Расписание/ }).locator("visible=true").first().click();
  await onPath(/^\/company\/schedule$/, "«Расписание» is open from the address");
  const sw = p.getByRole("switch").locator("visible=true").first();
  await sw.waitFor({ state: "visible", timeout: 8000 });
  await sw.click();
  await p.goBack();
  await askShown("С3: the back over a changed schedule asks");
  await tid("unsaved-discard").click();
  await sheetGone(p);
  await onPath(/^\/company\/address$/, "С3: «Не сохранять» — back to the address");
};
