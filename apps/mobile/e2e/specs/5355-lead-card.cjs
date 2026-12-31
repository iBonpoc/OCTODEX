/**
 * e2e 5355 — the lead card by the approved pictures lead1 / lead2 (#5105), the director, every view.
 * С1. ДАНО новый лид l1. КОГДА открыт. ТОГДА под именем одной строкой источник, цена лида и кто ведёт; карточка запроса над
 *     вкладками: что нужно, «Срочно», слова клиента и где написаны; в «Обзоре» «Задачи», «Чего не хватает» и «Последних событий» нет (#5381),
 *     а контактов и «Сведений» там нет (кроме панели списка на 1280).
 * С2. КОГДА нажата карточка запроса. ТОГДА шторка «Что нужно». КОГДА карандаш в шапке. ТОГДА она же.
 * С3. КОГДА открыт «⌄». ТОГДА контакты, адрес, «Связано»/«Сведения»; нажатие на адрес открывает его правку вместо шторки.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");

  await h.go("/lead/l1");
  await tid("lead-screen").waitFor({ timeout: 8000 });
  await tid("lead-request").waitFor({ timeout: 5000 });
  const line = await text("lead-screen-subtitle");
  h.expect(/Thumbtack · цена лида \$45 · ведёт /.test(line), `С1: the source, the price and who works it (${line})`);
  const req = await text("lead-request");
  h.expect(/Water heater replacement/.test(req) && /Срочно/.test(req) && /leak|Water heater/.test(req) && /написал в Thumbtack/.test(req), `С1: the request whole (${req})`);
  h.expect(/ZIP/.test(await text("lead-missing")), "С1: what is missing");
  await tid("lead-task-new").waitFor();
  h.expect((await vis("lead-recent").count()) === 0, "С1: no «Последние события» (#5381)"); // i18n-old: ok
  h.expect((await vis("lead-source-row").count()) === 0, "С1: «Сведения» are not in the overview");
  await h.shot("overview");

  await tid("lead-request-row").click();
  await tid("lead-when").waitFor({ timeout: 4000 });
  await pressEscUntilClosed(p, tid("lead-when"));
  await tid("lead-edit").click();
  await tid("lead-when").waitFor({ timeout: 4000 });
  await pressEscUntilClosed(p, tid("lead-when"));

  await tid("lead-header-toggle").click();
  await tid("lead-fold-facts").waitFor({ timeout: 4000 });
  await tid("lead-fold-people").waitFor();
  await tid("lead-source-row").waitFor();
  await tid("lead-interest").waitFor();
  await h.shot("fold");
  await tid("lead-fold-place-addr").click();
  await tid("lead-address-zip").waitFor({ timeout: 4000 });
  h.expect((await vis("lead-fold-facts").count()) === 0, "С3: the form stands in place of the panel");
};
