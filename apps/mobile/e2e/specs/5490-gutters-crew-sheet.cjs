/**
 * e2e 5490 — «Лист для бригады» (#5173, docs/specs/91). Every view; testID and the store.
 * С1 ДАНО работа, её подписанная смета сделана по чертежу; КОГДА «Лист для бригады» рядом с «Наряд»; ТОГДА адрес, доступ, чертёж, «Снять», «Поставить», «Взять с собой», ни одной суммы; второго «Чертёж» у работы нет.
 * С2 КОГДА нажать на чертёж; ТОГДА чертёж во весь экран с длинами, легенда внизу; «Закрыть» возвращает.
 * С3 КОГДА нажать на строку «Взять с собой» и обновить страницу; ТОГДА отметка на месте.
 * С4 КОГДА значок документа; ТОГДА бумага: чертёж, без кода ворот и без «$»; в печати 1 страница (Letter и A4), сложный дом — не больше 2.
 * С5 ДАНО мастер этой работы; КОГДА открывает лист с выезда; ТОГДА тот же список материалов, что у офиса.
 * С6 ДАНО работа без сметы по чертежу; КОГДА лист открыт по ссылке; ТОГДА листа нет, сказано почему, и кнопка «Открыть работу»; у самой работы кнопки листа нет.
 * С7 ДАНО в подписанной смете половина gutter, есть согласованное изменение заказа; КОГДА открыть лист; ТОГДА плашка «делайте по смете», строки сметы вместо «Поставить», «Изменения заказа» без сумм, цены скрыты — «уточните в офисе».
 * С8 ДАНО работа с листом; КОГДА открыта она или её выезд, на русском и испанском; ТОГДА «Наряд» и лист — один ряд, одна ширина и высота, края ряда — края карточек, слова не обрезаны.
 */
const { enableGutters, stands } = require("../gutters.cjs");
const { openedDoc, closeDoc, watchPrint } = require("../docView.cjs");
const KEY = "octo.db.v5";
const ft = (v) => v * 12;
const A = { profile: "k", size: "5", material: "aluminum", gauge: ".027", color: "white", hanger: "hidden", mount: "fascia", story: 1, tearOff: true };
const HARD = [[0, 0], [30, 0], [30, 8], [52, 8], [52, 0], [86, 0], [86, 10], [104, 10], [104, 44], [92, 44], [92, 58], [70, 58], [70, 48], [50, 48], [50, 58], [26, 58], [26, 46], [0, 46]];
const PLAIN = [[0, 0], [40, 0], [40, 30], [0, 30]];

/** the signed estimate of the drawing, as the module writes its lines (matchKey of `prices.ts`); its prices are there to be hidden */
/** [group, quantity, unit, key] — `x` counts of one house */
const linesOf = (mid, x) => [
  ["material", x.ft, "ft", "color=white|gauge=.027|material=aluminum|part=gutter|profile=k|size=5", "5″ K-Style Gutter, White"],
  ["material", x.ds * 10, "ft", "color=white|material=aluminum|part=downspout|shape=rect|size=2x3", "2×3 Downspout, White"],
  ["material", x.ds * 2, "ea", "metal=aluminum|part=ds_strap|shape=rect|size=2x3", "Downspout Band 2×3"],
  ["material", x.ds * 3, "ea", "color=white|material=aluminum|part=elbow|shape=rect|size=2x3|style=A", "Elbow A 2×3, White"],
  ["material", x.ds, "ea", "color=white|gauge=.027|gutterSize=5|material=aluminum|part=outlet|profile=k|shape=rect|size=2x3", "Outlet 2×3"],
  ["material", x.hang, "ea", "hanger=hidden|metal=aluminum|part=hanger|profile=k|size=5", "5″ Hidden Hanger"],
  ["material", x.block, "ea", "part=splash_block|shape=rect|size=2x3", "Splash Block"],
  ...(x.ext ? [["material", x.ext, "ea", "color=white|part=extension|shape=rect|size=2x3", "Downspout Extension"]] : []),
  ...(x.drain ? [["material", x.drain, "ea", "part=drain_adapter|shape=rect|size=2x3", "Drain Adapter"]] : []),
  ...(x.guard ? [["material", x.guard, "ea", "part=splash_guard|profile=k|size=5", "Splash Guard"]] : []),
  ["material", 1, "ea", "part=sealant", "Gutter Sealant"],
  ["labor", x.ft, "ft", "story=1|work=install", "Install gutters"],
  ["labor", x.ds, "ea", "story=1|work=downspout", "Install downspouts"],
  ["labor", x.ft, "ft", "story=1|work=tearoff", "Remove old gutters"],
  ["labor", x.ds * 10, "ft", "story=1|work=tearoff_ds", "Remove old downspouts"],
  ["labor", x.miter, "ea", "work=corner_cut", "Miter corners"],
  ["labor", 1, "ea", "work=haul", "Haul away"],
].map(([group, q, unit, key, name], i) => ({ id: `l5490-${i}`, group, name, quantity: String(q), unit, unitPriceCents: 98765, unitCostCents: 54321, source: { module: "gutters", measurementId: mid, key: `${unit}|${key}`, qty: String(q), unit, name, engineVersion: "16" } }));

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
  // the job's own lines are the estimate's: nothing of the demo's first example in it
  db.jobLines = (db.jobLines ?? []).filter((l) => l.jobId !== job.id);
  job.title = "New gutters";
  visit.techId = db.me;
  visit.assigneeIds = [db.me];
  db.properties = db.properties.map((x) => (x.id === job.propertyId ? { ...x, gateCode: "7319", accessNotes: "Side gate, dog in the yard" } : x));
  db.leads = db.leads.map((l) => (l.propertyId === job.propertyId || l.propertyId === bare.propertyId ? { ...l, propertyId: undefined } : l));
  // the signed estimate of the drawing: the job's own
  const seeded = db.estimates.find((e) => e.status === "approved" && e.doc);
  const put = async (pts, ds, x, edit = (l) => l) => {
    const est = { ...seeded, id: "e-5490", number: "EST-5490", title: job.title, customerId: job.customerId, propertyId: job.propertyId, approval: { ...seeded.approval, optionId: "o-5490", addonIds: [] }, doc: { ...seeded.doc, options: [{ id: "o-5490", name: "Standard", recommended: true, lines: [...linesOf("gm-5490", x).map(edit), permit] }] } };
    raw.db.estimates = [...raw.db.estimates.filter((e) => e.id !== est.id), est];
    raw.db.jobs.find((j) => j.id === job.id).estimateId = est.id;
    raw.db.moduleData = { ...raw.db.moduleData, gutters: { measurements: [{ id: "gm-5490", label: null, status: "ready", propertyId: job.propertyId, leadId: null, accuracy: "tape", updatedAt: "2026-12-20T10:00:00.000Z" }], elements: rows("gm-5490", pts, ds) } };
    await h.seed(KEY, raw);
  };
  const house = [[0, 2, { kind: "splash_block" }], [0, 38, { kind: "splash_block" }], [2, 2, { kind: "extension", lengthIn: 48 }], [2, 38, { kind: "extension", lengthIn: 48 }]];
  // a permit is no work on the gutters: said in «Также по смете», never a banner
  const permit = { id: "l5490-permit", group: "service", name: "City permit", quantity: "1", unit: "ea", unitPriceCents: 98765 };
  const plain = { ft: 140, ds: 4, hang: 74, block: 2, ext: 2, miter: 4 };
  await put(PLAIN, house, plain);

  // С8: the two papers of the job — equal halves from edge to edge of the cards (founder 25.12)
  const papers = async (place, first, what) => {
    await stands(tid("module-gutters-crew"));
    const m = await p.evaluate(([row, a, scr]) => {
      const seen = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getClientRects().length);
      const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, r: b.right, y: b.top, w: b.width, h: b.height }; };
      const one = seen(a), two = seen("module-gutters-crew"), page = seen(scr);
      // the cards under the row: the widest framed blocks of the screen
      const under = box(seen(row)).y + box(seen(row)).h;
      const cards = [...page.querySelectorAll("*")].filter((e) => e.getClientRects().length && getComputedStyle(e).borderTopWidth !== "0px" && parseFloat(getComputedStyle(e).borderTopLeftRadius) > 0).map(box).filter((b) => b.y >= under && b.w > 200);
      const cut = [one, two].some((e) => [...e.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow === "hidden"));
      return { row: box(seen(row)), one: box(one), two: box(two), left: Math.min(...cards.map((b) => b.x)), right: Math.max(...cards.map((b) => b.r)), n: cards.length, cut };
    }, [`papers-${place}`, first, `${place}-screen`]);
    const near = (a, b) => Math.abs(a - b) <= 1;
    h.expect(near(m.one.w, m.two.w) && near(m.one.h, m.two.h) && near(m.one.y, m.two.y), `С8 ${what}: one row, one size (${JSON.stringify([m.one, m.two])})`);
    h.expect(m.one.x < m.two.x && near(m.one.x, m.row.x) && near(m.two.r, m.row.r), `С8 ${what}: «Наряд» first, edge to edge of the row`);
    h.expect(m.n > 0 && near(m.row.x, m.left) && near(m.row.r, m.right), `С8 ${what}: the row's edges are the cards' (${JSON.stringify([m.row, m.left, m.right])})`);
    h.expect(!m.cut, `С8 ${what}: no word is cut`);
  };
  const spanish = async (what, url, place, first) => {
    await h.seed("octo.lang.v1", "es");
    await h.go(url);
    await papers(place, first, `${what}, es`);
    await h.shot(`${place}-es`);
    await h.seed("octo.lang.v1", "ru");
    await h.go(url);
  };

  // С1
  await h.go(`/job/${job.id}`);
  await tid("job-pdf").waitFor({ timeout: 8000 });
  await stands(tid("module-gutters-crew"));
  await papers("job", "job-pdf", "the job");
  await spanish("the job", `/job/${job.id}`, "job", "job-pdf");
  h.expect((await tid("module-gutters-measure").count()) === 0, "С1 no second «Чертёж» on a job with the sheet");
  await h.shot("job");
  await tid("module-gutters-crew").click();
  await p.waitForURL(/\/module\/gutters\/crew\?job=/, { timeout: 8000 });
  await tid("crew-plan-lengths").waitFor({ timeout: 8000 });
  h.expect(/Side gate/.test(await tid("crew-access").innerText()), "С1 the access note");
  const strip = await tid("crew-strip").innerText(), up = await tid("crew-put").innerText(), take = await tid("crew-take-own").innerText();
  h.expect(/№\s1–4/.test(strip) && /≈140′/.test(strip) && /D1–D4/.test(strip), `С1 what comes off (${strip})`);
  h.expect(/K-Style/.test(up) && /splash block/.test(up) && /4 шт/.test(up), `С1 what goes up (${up})`);
  h.expect(/Coil/.test(take) && /145′/.test(take), `С1 what to take (${take})`);
  h.expect(!/\$/.test(await p.evaluate(() => document.querySelector('[data-testid="crew-sheet"]')?.innerText ?? document.body.innerText)), "С1 no money on the sheet");
  h.expect(/City permit/.test(await tid("crew-also").innerText()) && (await tid("crew-differs").count()) === 0, "С1 a permit stands in «Также по смете», no banner");
  await h.shot("sheet");

  // С2
  await stands(tid("crew-plan"));
  await tid("crew-plan").click();
  await tid("crew-plan-view").waitFor({ timeout: 5000 });
  await p.getByText("≈40′").locator("visible=true").first().waitFor({ timeout: 5000 });
  // the view fades in: the picture is taken once it stands whole
  await p.waitForFunction(() => {
    for (let e = document.querySelector('[data-testid="crew-plan-view"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false;
    return true;
  }, null, { timeout: 5000 });
  h.expect(/downspout/.test(await tid("crew-plan-legend").innerText()), "С2 the legend stands under the plan");
  await h.shot("full");
  await stands(tid("crew-plan-close"));
  await tid("crew-plan-close").click();
  await p.getByTestId("crew-plan-view").waitFor({ state: "detached", timeout: 5000 });

  // С3
  const first = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="crew-check-"]')].find((e) => e.getClientRects().length).getAttribute("data-testid").slice("crew-check-".length));
  await stands(tid(`crew-check-${first}`));
  await tid(`crew-check-${first}`).click();
  await p.waitForFunction((id) => (localStorage.getItem("octo.mod.gutters.crewMarks.v1") ?? "").includes(id), first, { timeout: 5000 });
  await p.reload();
  await p.waitForFunction((id) => [...document.querySelectorAll("[data-testid]")].filter((e) => e.getAttribute("data-testid") === `crew-done-${id}`).some((e) => [e, ...e.querySelectorAll("*")].some((x) => x.getAttribute("aria-checked") === "true")), first, { timeout: 8000 });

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
  await papers("visit", "visit-work-order", "the visit");
  await h.shot("visit");
  await spanish("the visit", `/visit/${visit.id}`, "visit", "visit-work-order");
  await stands(tid("module-gutters-crew"));
  await tid("module-gutters-crew").click();
  await p.waitForURL(/\/module\/gutters\/crew\?job=.*visit=/, { timeout: 8000 });
  await tid("crew-take-own").waitFor({ timeout: 8000 });
  h.expect((await tid("crew-take-own").innerText()) === office, "С5 the tech's list is the office's");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");

  // a hard house: turned on the phone, its numbers in the card; the paper — two pages at most
  await put(HARD, [[0, 2], [2, 11], [4, 32], [6, 16], [7, 32], [10, 11], [14, 12], [16, 24], [17, 23]].map(([r, a], i) => [r, a, { kind: i < 4 ? "drain" : "splash_block" }]), { ft: 360, ds: 9, hang: 200, block: 5, drain: 4, guard: 7, miter: 18 });
  await h.go(`/module/gutters/crew?job=${job.id}`);
  await tid("crew-plan").waitFor({ timeout: 8000 });
  await p.getByText("D9").locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect(/№\s1–18/.test(await tid("crew-put").innerText()), "a hard house: 18 gutters in one row");
  await h.shot("hard");
  await pages("a hard house", 2);

  // С7: half of the gutter is sold, a change order is approved
  raw.db.changeOrders = [...(raw.db.changeOrders ?? []), { id: "co-5490", jobId: job.id, seq: 9, number: "CO-0009", status: "approved", approvalMethod: "manual", amountCents: 0, taxCents: 0, priceHidden: true, amountHidden: true, lines: [{ id: "co-5490-1", name: "Extra downspout at the garage", quantity: "1", unitPriceCents: 0 }] }];
  await put(PLAIN, house, plain, (l) => (/part=gutter/.test(l.source.key) ? { ...l, quantity: "70" } : l));
  await h.go(`/module/gutters/crew?job=${job.id}`);
  await tid("crew-differs").waitFor({ timeout: 8000 });
  h.expect(/70′/.test(await tid("crew-by-estimate").innerText()) && (await tid("crew-put").count()) === 0, "С7 the estimate's own lines instead of the drawing's");
  h.expect(/Extra downspout/.test(await tid("crew-changes").innerText()), "С7 the approved change order");
  // the prices are not given (as a technician gets them): add or take out — the office says
  await tid("crew-changes-foot").waitFor({ timeout: 5000 });
  h.expect(!/\$|777/.test(await tid("crew-sheet").innerText()), "С7 no money");
  await h.shot("differs");
  await pages("by the estimate", 2);

  // С6
  await h.go(`/module/gutters/crew?job=${bare.id}`);
  await tid("crew-no-plan").waitFor({ timeout: 8000 });
  await h.shot("no-sheet");
  await stands(tid("crew-none-act"));
  await tid("crew-none-act").click();
  await tid("job-pdf").waitFor({ timeout: 8000 });
  h.expect((await tid("module-gutters-crew").count()) === 0, "С6 no button of the sheet on such a job");
};
