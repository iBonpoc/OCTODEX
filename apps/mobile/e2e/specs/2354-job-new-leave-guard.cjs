/**
 * e2e 2354 — «Новая работа» does not drop what is typed on a «back» (#2354, #2010, rule 5; ui/templates/useLeaveGuard.tsx — the
 * same guard as the editors, e2e 552). The browser's back stands here for the iOS back swipe and the Android system «Назад».
 * С1 ДАНО новая работа без правок КОГДА «назад» браузера ТОГДА экран уходит без вопроса.
 * С2 ДАНО новая работа с набранным названием КОГДА «назад» браузера ТОГДА «Выйти без сохранения?», форма и название на месте;
 *    «Отмена» — остаёмся; снова «назад» и «Выйти» — экран уходит к адресу.
 * С3 ДАНО новая работа с набранным названием КОГДА «‹» в шапке (где он есть) ТОГДА тот же вопрос.
 * By testID (rule 19): `job-new-title`, the question's `tpl-confirm-yes` / `tpl-confirm-no`, the header's `hdr-back`.
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname;
  const onPath = (re, what) => waited(p.waitForFunction((src) => new RegExp(src).test(location.pathname), re.source, { timeout: 8000 })).then(() => h.expect(re.test(path()), `${what} (${path()})`));
  const titleInput = () => p.getByTestId("job-new-title").locator("visible=true").locator("input").last();
  const askShown = async (what) => {
    await tid("tpl-confirm-yes").waitFor({ state: "visible", timeout: 8000 });
    h.expect(await tid("tpl-confirm-yes").isVisible(), what);
  };
  // in the app (not a page load): the address's «＋ работа» — the browser's back is then the app's own
  const FROM = "/property/p1";
  const open = async () => {
    await h.go(`${FROM}?s=jobs`);
    await tid("property-section-new-job").click();
    await onPath(/^\/job\/new$/, "the new job is open from the address");
    await titleInput().waitFor({ state: "visible", timeout: 8000 });
  };

  // С1: nothing typed — the back goes at once
  await open();
  await p.goBack();
  await onPath(/^\/property\/p1$/, "С1: no edits — the back leaves at once");
  h.expect((await p.getByTestId("tpl-confirm-yes").locator("visible=true").count()) === 0, "С1: no question");

  // С2: a title typed — the back is held and asks; «Отмена» keeps the form and the title
  await open();
  await titleInput().fill("Guarded job");
  await p.goBack();
  await askShown("С2: the back over a typed title asks «Выйти без сохранения?»");
  await h.expectText(/Выйти без сохранения\?/, "С2: the question's words");
  await h.shot("job-new-back-asks");
  await tid("tpl-confirm-no").click();
  await sheetGone(p);
  h.expect((await titleInput().inputValue()) === "Guarded job", "С2: «Отмена» — the typed title is kept");
  await p.goBack();
  await askShown("С2: the back asks again");
  await tid("tpl-confirm-yes").click();
  await sheetGone(p);
  await onPath(/^\/property\/p1$/, "С2: «Выйти» — the back goes on to the address");

  // С3: the header's «‹» asks the same (where the header has one)
  await open();
  await titleInput().fill("Guarded job");
  if (await p.getByTestId("hdr-back").locator("visible=true").count()) {
    await tid("hdr-back").click();
    await askShown("С3: the header's back over a typed title asks");
    await tid("tpl-confirm-yes").click();
    await sheetGone(p);
    await onPath(/^\/property\/p1$/, "С3: «Выйти» — to the address");
  }
};
