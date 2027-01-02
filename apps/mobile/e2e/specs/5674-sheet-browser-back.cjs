/**
 * e2e 5674 — the browser's «назад» over a sheet with typed input asks «Сохранить изменения?» (#5674, rule 5), it does not leave
 * with what is typed.
 * С1 ДАНО шторка открыта без правок КОГДА «назад» браузера ТОГДА вопроса нет, экран уходит.
 * С2 ДАНО в шторке «Пригласить» набрано имя КОГДА «назад» ТОГДА вопрос, экран на месте; «Продолжить правку» — имя на месте.
 * С3 ДАНО тот же вопрос КОГДА «Не сохранять» ТОГДА шторка закрыта, экран тот же; следующее «назад» уходит без вопроса.
 * С4 ДАНО в шторке набрано и нажата её кнопка, которая сохраняет ТОГДА действие проходит без вопроса.
 * С5 ДАНО в «Новом лиде» набран телефон и в шторке нового источника набрано имя КОГДА «назад» ТОГДА вопрос один — шторки;
 *    «Не сохранять» закрывает только шторку; следующее «назад» спрашивает уже форма.
 * By testID (rule 19).
 */
const { sheetGone, waited } = require("../sheet.cjs");
const { objOpenHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname;
  const onPath = (re, what) => waited(p.waitForFunction((src) => new RegExp(src).test(location.pathname), re.source, { timeout: 8000 })).then(() => h.expect(re.test(path()), `${what} (${path()})`));
  const noAsk = async (what) => h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 0, what);
  const askShown = async (what) => tid("unsaved-discard").waitFor({ state: "visible", timeout: 8000 }).catch(() => h.expect(false, `${what}: no question (${path()})`));
  const name = () => h.sheet().locator("input").first();
  // opened in the app, from «Ещё»: the browser's back is then the app's own
  const openTeam = async () => {
    await h.go("/more");
    await p.getByTestId("more-screen").getByRole("button", { name: /^Команда/ }).first().click();
    await onPath(/^\/team$/, "«Команда» is open from «Ещё»");
    await p.getByRole("button", { name: "Пригласить" }).locator("visible=true").first().click();
    await name().waitFor({ timeout: 8000 });
  };

  await openTeam();
  await p.goBack();
  await onPath(/^\/more$/, "С1: nothing typed — the back leaves");
  await noAsk("С1: no question");

  await openTeam();
  await name().fill("Bob Stone");
  await p.goBack();
  await askShown("С2: the browser's back over a typed name");
  h.expect(path() === "/team", `С2: the screen stays (${path()})`);
  await h.shot("asks");
  await tid("unsaved-keep").click();
  await tid("unsaved-keep").waitFor({ state: "hidden", timeout: 5000 });
  h.expect((await name().inputValue()) === "Bob Stone", "С2: «Продолжить правку» keeps the name");

  await p.goBack();
  await askShown("С3: asks again");
  await tid("unsaved-discard").click();
  await sheetGone(p);
  h.expect(path() === "/team", `С3: «Не сохранять» closes the sheet, the screen stays (${path()})`);
  await p.goBack();
  await onPath(/^\/more$/, "С3: the next back leaves");
  await noAsk("С3: no question");

  // С4: the sheet's own button saves as before
  const lead = (await h.db()).leads.find((l) => !["won", "lost", "declined"].includes(l.status));
  await h.go(`/lead/${lead.id}`);
  await objOpenHead(p, "lead-header");
  await tid("lead-cost-row").click();
  await h.sheet().locator("input").first().fill("4545");
  await tid("lead-cost-save").click();
  await sheetGone(p);
  await noAsk("С4: saved without a question");
  await waited(p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "{}").db?.leads?.find((l) => l.id === id)?.costCents === 454500, lead.id, { timeout: 5000 }));
  h.expect((await h.db()).leads.find((l) => l.id === lead.id).costCents === 454500, "С4: the cost is saved");

  // С5: a typed sheet over a typed form — the sheet's question first, then the form's
  await h.go("/leads");
  await tid("leads-create").click();
  await waited(p.waitForFunction(() => ["leads-create-new", "new-lead"].some((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0)), null, { timeout: 8000 }));
  if (await p.getByTestId("leads-create-new").locator("visible=true").count()) await tid("leads-create-new").click();
  await tid("new-lead-fields").waitFor({ timeout: 8000 });
  await tid("field-phone").locator("xpath=self::input | .//input").first().fill("(555) 010-7788");
  if (!(await p.getByTestId("new-lead-source").locator("visible=true").count())) await tid("new-lead-more").click();
  await p.getByTestId("new-lead-source").locator("visible=true").first().getByRole("button").first().click();
  await h.sheet().getByRole("button", { name: /Новый источник/ }).click();
  await name().fill("Neighbour Joe");
  await p.goBack();
  await askShown("С5: the sheet over a typed form");
  h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 1, "С5: one question");
  await tid("unsaved-discard").click();
  await sheetGone(p);
  h.expect(path() === "/lead/new", `С5: only the sheet is closed (${path()})`);
  await p.goBack();
  await askShown("С5: then the form asks");
  await tid("unsaved-discard").click();
  await sheetGone(p);
  await waited(p.waitForFunction(() => location.pathname !== "/lead/new", null, { timeout: 8000 }));
  h.expect(path() !== "/lead/new", "С5: «Не сохранять» leaves the form");
};
