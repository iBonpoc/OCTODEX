/**
 * e2e 3248 — Gutters on its new places (#3247, founder 01.12; spec 71 §4.2, §4.4). Every view; testID.
 * С1 ДАНО Gutters включён; КОГДА открыть «Компания → Модули»; ТОГДА строка «Gutters» со своим значком; на её странице группы
 *    «Работа» (Замеры, Холст замера) и «Настройки» (Настройки, Цены и прайс).
 * С2 ДАНО работа по адресу, где есть замер (демо: Linda Alvarez); КОГДА нажать «Замер» в ряду значков работы; ТОГДА открывается этот
 *    замер с «Документами бригады» сразу.
 */
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await tid("module-gutters-enable").getByRole("button").click();
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // С1: the list row says «Gutters»; the page has its two groups
  await h.go("/company/modules");
  await tid("module-row-gutters").waitFor({ timeout: 8000 });
  h.expect(/^Gutters/.test((await tid("module-row-gutters").innerText()).trim()), "the row says «Gutters»");
  await tid("module-row-gutters").click();
  await tid("module-gutters-group-mod.page.groupWork").waitFor({ timeout: 8000 });
  const work = await tid("module-gutters-group-mod.page.groupWork").innerText();
  const set = await tid("module-gutters-group-mod.page.groupSettings").innerText();
  h.expect(/Работа/.test(work) && /Замеры/.test(work) && /Холст замера/.test(work), `«Работа»: Замеры, Холст замера (${work})`);
  h.expect(/Настройки/.test(set) && /Цены и прайс/.test(set), `«Настройки»: settings, prices (${set})`);
  await h.shot("page");

  // С2: the job's «Замер» → that measurement, the crew's papers at once
  const db = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db, KEY);
  const ms = db.moduleData?.gutters?.measurements ?? [];
  const job = db.jobs.find((j) => ms.some((m) => m.propertyId === j.propertyId));
  h.expect(!!job, "the demo has a job at an address with a measurement");
  await h.go(`/job/${job.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await h.shot("job");
  await tid("module-gutters-measure").click();
  await p.waitForURL(/\/module\/gutters\/view\?.*crew=1/, { timeout: 8000 });
  await tid("view-crew-docs").waitFor({ timeout: 8000 });
  await h.shot("crew");
};
