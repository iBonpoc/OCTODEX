/**
 * e2e 5490 — «Лист для бригады» (#5173, docs/specs/91). Every view; testID and the store.
 * С1 ДАНО работа, у адреса есть чертёж; КОГДА «＋ → Лист для бригады»; ТОГДА адрес, доступ, чертёж, «Снять», «Поставить», «Взять с собой», ни одной суммы.
 * С2 КОГДА «Чертёж во весь экран»; ТОГДА чертёж с длинами; «Закрыть» возвращает.
 * С3 КОГДА отметить кружком и обновить страницу; ТОГДА отметка на месте.
 * С4 КОГДА значок документа; ТОГДА бумага: чертёж, без кода ворот и без «$»; в печати 1 страница (Letter и A4), сложный дом — не больше 2.
 * С5 ДАНО мастер этой работы; КОГДА открывает лист с выезда; ТОГДА тот же список материалов, что у офиса.
 * С6 ДАНО работа без чертежа; КОГДА лист открыт по ссылке; ТОГДА сказано, что делать, и кнопка замера.
 */
const { enableGutters, stands } = require("../gutters.cjs");
const { objCreate } = require("../objectScreen.cjs");
const { openedDoc, closeDoc, watchPrint } = require("../docView.cjs");
const KEY = "octo.db.v5";
const ft = (v) => v * 12;
const A = { profile: "k", size: "5", material: "aluminum", gauge: ".027", color: "white", hanger: "hidden", mount: "fascia", story: 1, tearOff: true };
const HARD = [[0, 0], [30, 0], [30, 8], [52, 8], [52, 0], [86, 0], [86, 10], [104, 10], [104, 44], [92, 44], [92, 58], [70, 58], [70, 48], [50, 48], [50, 58], [26, 58], [26, 46], [0, 46]];
const PLAIN = [[0, 0], [40, 0], [40, 30], [0, 30]];

/** the drawing's rows as the module stores them, made from its own demo rows' shape */
function rows(mid, pts, ds) {
  const el = (id, kind, geom, attrs, seq) => ({ id, measurementId: mid, kind, geom, confidence: "taped", attrs: { ...attrs, seq } });
  const runs = pts.map((p, i) => el(`${mid}-r${i}`, "run", { a: p.map(ft), b: pts[(i + 1) % pts.length].map(ft) }, A, i + 1));
  return [...runs, ...ds.map(([run, at, bottom], i) => ({ id: `${mid}-d${i}`, measurementId: mid, kind: "downspout", confidence: "drawn", geom: { runId: `${mid}-r${run}`, atIn: ft(at) }, attrs: { shape: "rect", size: "2x3", material: "aluminum", color: "white", elbows: [{ style: "A", qty: 3 }], offsets: [], bottom, tearOff: true, seq: pts.length + i + 1 } }))];
}

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await enableGutters(p);
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const db = raw.db;
  const visit = db.visits.find((v) => v.jobId && !v.closed && db.jobs.some((j) => j.id === v.jobId && !j.estimateId && j.propertyId)) ?? db.visits.find((v) => v.jobId && !v.closed);
  const job = db.jobs.find((j) => j.id === visit.jobId);
  const bare = db.jobs.find((j) => j.propertyId && j.propertyId !== job.propertyId);
  delete job.estimateId;
  visit.techId = db.me;
  visit.assigneeIds = [db.me];
  db.properties = db.properties.map((x) => (x.id === job.propertyId ? { ...x, gateCode: "7319", accessNotes: "Side gate, dog in the yard" } : x));
  db.leads = db.leads.map((l) => (l.propertyId === job.propertyId || l.propertyId === bare.propertyId ? { ...l, propertyId: undefined } : l));
  const put = async (pts, ds) => {
    raw.db.moduleData = { ...raw.db.moduleData, gutters: { measurements: [{ id: "gm-5490", label: null, status: "ready", propertyId: job.propertyId, leadId: null, accuracy: "tape", updatedAt: "2026-12-20T10:00:00.000Z" }], elements: rows("gm-5490", pts, ds) } };
    await h.seed(KEY, raw);
  };
  await put(PLAIN, [[0, 2, { kind: "splash_block" }], [0, 38, { kind: "splash_block" }], [2, 2, { kind: "extension", lengthIn: 48 }], [2, 38, { kind: "extension", lengthIn: 48 }]]);

  // С1
  await h.go(`/job/${job.id}`);
  await objCreate(p, "job-screen", "module-gutters-crew");
  await p.waitForURL(/\/module\/gutters\/crew\?job=/, { timeout: 8000 });
  await tid("crew-plan-lengths").waitFor({ timeout: 8000 });
  h.expect(/Side gate/.test(await tid("crew-access").innerText()), "С1 the access note");
  const strip = await tid("crew-strip").innerText(), up = await tid("crew-put").innerText(), take = await tid("crew-take-own").innerText();
  h.expect(/№\s1–4/.test(strip) && /≈140′/.test(strip) && /D1–D4/.test(strip), `С1 what comes off (${strip})`);
  h.expect(/K-Style/.test(up) && /splash block/.test(up) && /4 шт/.test(up), `С1 what goes up (${up})`);
  h.expect(/Coil/.test(take) && /145′/.test(take), `С1 what to take (${take})`);
  h.expect(!/\$/.test(await p.evaluate(() => document.querySelector('[data-testid="crew-sheet"]')?.innerText ?? document.body.innerText)), "С1 no money on the sheet");
  await h.shot("sheet");

  // С2
  await stands(tid("crew-plan-full"));
  await tid("crew-plan-full").click();
  await tid("crew-plan-view").waitFor({ timeout: 5000 });
  await p.getByText("≈40′").locator("visible=true").first().waitFor({ timeout: 5000 });
  // the view fades in: the picture is taken once it stands whole
  await p.waitForFunction(() => {
    for (let e = document.querySelector('[data-testid="crew-plan-view"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false;
    return true;
  }, null, { timeout: 5000 });
  await h.shot("full");
  await stands(tid("crew-plan-close"));
  await tid("crew-plan-close").click();
  await p.getByTestId("crew-plan-view").waitFor({ state: "detached", timeout: 5000 });

  // С3
  await stands(tid("crew-done-leave-photo"));
  await tid("crew-done-leave-photo").click();
  await p.waitForFunction(() => /leave-photo/.test(localStorage.getItem("octo.mod.gutters.crewMarks.v1") ?? ""), null, { timeout: 5000 });
  await p.reload();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="crew-done-leave-photo"], [data-testid="crew-done-leave-photo"] *')].some((e) => e.getAttribute("aria-checked") === "true"), null, { timeout: 8000 });

  // С4
  const pages = async (what, most) => {
    await watchPrint(p);
    await tid("crew-pdf").click();
    const html = await openedDoc(p, "<svg");
    h.expect(!/7319/.test(html) && !/\$/.test(html.replace(/<style[\s\S]*?<\/style>/g, "")), `С4 ${what}: neither the gate code nor money on the paper`);
    h.expect(/Код — в приложении/.test(html), `С4 ${what}: where the code is`);
    const q = await p.context().newPage();
    await q.setContent(html);
    for (const format of ["A4", "Letter"]) {
      const pdf = (await q.pdf({ format, preferCSSPageSize: format === "A4", printBackground: true })).toString("latin1");
      const n = (pdf.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
      h.expect(n >= 1 && n <= most, `С4 ${what}: ${n} page(s) of ${format}, at most ${most}`);
    }
    await q.close();
    await closeDoc(p);
  };
  await pages("a plain house", 1);

  // С5: the technician of the visit
  const office = await p.evaluate(() => [...document.querySelectorAll('[data-testid="crew-take-own"]')].find((e) => e.getClientRects().length)?.innerText);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/visit/${visit.id}`);
  await stands(tid("module-gutters-crew"));
  await tid("module-gutters-crew").click();
  await p.waitForURL(/\/module\/gutters\/crew\?job=.*visit=/, { timeout: 8000 });
  await tid("crew-take-own").waitFor({ timeout: 8000 });
  h.expect((await tid("crew-take-own").innerText()) === office, "С5 the tech's list is the office's");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");

  // a hard house: turned on the phone, its numbers in the card; the paper — two pages at most
  await put(HARD, [[0, 2], [2, 11], [4, 32], [6, 16], [7, 32], [10, 11], [14, 12], [16, 24], [17, 23]].map(([r, a], i) => [r, a, { kind: i < 4 ? "drain" : "splash_block" }]));
  await h.go(`/module/gutters/crew?job=${job.id}`);
  await tid("crew-plan").waitFor({ timeout: 8000 });
  await p.getByText("D9").locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect(/№\s1–18/.test(await tid("crew-put").innerText()), "a hard house: 18 gutters in one row");
  await h.shot("hard");
  await pages("a hard house", 2);

  // С6
  await h.go(`/module/gutters/crew?job=${bare.id}`);
  await tid("crew-no-plan").waitFor({ timeout: 8000 });
  await tid("crew-measure").waitFor({ timeout: 5000 });
  await h.shot("no-plan");
};
