/**
 * e2e 3248 — Gutters on its new places (#3247, founder 01.12; spec 71 §4.2, §4.4). Every view; testID.
 * С1 ДАНО Gutters включён; КОГДА открыть «Компания → Модули»; ТОГДА строка «Gutters» со своим значком; на её странице группы
 *    «Работа» (Замеры, Холст замера) и «Настройки» (Настройки, Цены и прайс).
 * С2 ДАНО работа без сметы и без замера; КОГДА нажать «＋ → Замер» работы (#4015 PR 6: из ряда значков — в «＋»); ТОГДА холст нового замера по её адресу;
 *    замер нарисован — тот же «Замер» открывает его чертёж (#5173: без «Документов бригады» — они в «⋯» замера).
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const { objCreate } = require("../objectScreen.cjs");
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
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

  // С2: a job with neither an estimate nor a measurement → «Замер» opens a NEW one at the job's address; drawn and saved, the same
  // icon opens that measurement's drawing
  const db = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db, KEY);
  const ms = db.moduleData?.gutters?.measurements ?? [];
  const job = db.jobs.find((j) => !j.estimateId && j.propertyId && !ms.some((m) => m.propertyId === j.propertyId));
  h.expect(!!job, "the demo has a job without an estimate and without a measurement at its address");
  await h.go(`/job/${job.id}`);
  await tid("job-screen-create").first().waitFor({ timeout: 8000 });
  await h.shot("job");
  await objCreate(p, "job-screen", "module-gutters-measure");
  await p.waitForURL((u) => u.pathname.endsWith("/module/gutters/draw") && u.searchParams.get("property") === job.propertyId, { timeout: 8000 });
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForFunction(([k, pid]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements ?? []).some((m) => m.propertyId === pid), [KEY, job.propertyId], { timeout: 8000 });
  await h.go(`/job/${job.id}`);
  await objCreate(p, "job-screen", "module-gutters-measure");
  await p.waitForURL((u) => u.pathname.endsWith("/module/gutters/view") && !u.searchParams.has("crew"), { timeout: 8000 });
  await tid("measurement-screen").first().waitFor({ timeout: 8000 }).catch(() => tid("view-drawing").first().waitFor({ timeout: 8000 }));
  await h.shot("crew");
};
