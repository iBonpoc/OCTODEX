/**
 * e2e 5528 — #5517 (the founder 30.12: «по поводу изменить число elbow, outlet и крепеж… нужно спрашивать»): the number of downspouts changed in a draft.
 * С1. ДАНО черновик по замеру с 9 downspout КОГДА число downspout меняют на 8 и уходят из поля ТОГДА одно окно с новыми числами (Elbow, Outlet, крепёж), «Изменить» и «Оставить» в одном ряду
 * С2. ДАНО окно КОГДА «Оставить» ТОГДА меняется только сам downspout, строка говорит число по замеру; следующая правка спрашивает снова
 * С3. ДАНО окно КОГДА «Изменить» ТОГДА все числа в смете новые; «Вернуть» возвращает всё разом
 * С4. ДАНО число изменено, поле не покинуто КОГДА «Готово» ТОГДА сначала окно, после ответа смета сохранена с этими числами, чертёж прежний
 * С5. ДАНО Elbow вписан руками, Outlet удалён КОГДА «Изменить» ТОГДА Elbow назван отдельно и остаётся, Outlet не возвращается
 * С6. ДАНО строка downspout в футах КОГДА 90 → 85 ft ТОГДА окна нет; 90 → 80 ft — окно говорит, что это 8 downspout
 * С7. ДАНО «Изменить» на 8, потом «Оставить» на 7 КОГДА число меняют на 9 ТОГДА окно предлагает Elbow 24 → 27 — и после сохранения и повторного открытия
 * С8. ДАНО число изменено КОГДА «Отправить» ТОГДА сначала окно, после ответа — отправка сметы с этими числами
 * С9. ДАНО два варианта КОГДА число меняют в первом и нажимают второй ТОГДА после ответа открыт второй, его числа прежние
 * С10. ДАНО «Готово», «Изменить» и вопрос об убытке КОГДА «Назад» ТОГДА «Вернуть» на экране возвращает всё разом; «Готово» работает снова
 * С11. ДАНО число изменено КОГДА открывают «⋯» ТОГДА окно ждёт, пока меню закроют; КОГДА «×» ТОГДА сначала окно, потом «Сохранить правки?»
 * С12. ДАНО «Готово» с ответом «Изменить» КОГДА «Вернуть» на карточке сметы ТОГДА вся смета как была
 * С13. ДАНО окно КОГДА «Изменить» или «Оставить» нажаты дважды подряд (через 20 и 150 мс) ТОГДА второе касание не уходит в «Отправить» и «Готово» под окном; окно ушло — «Готово» работает сразу
 */
const line = require("../estimateLine.cjs");
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
exports.moduleDemo = "on"; // the demo's measurement and its price list

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const est = async (id) => (await state()).db.estimates.find((e) => e.id === id);
  const inLine = (re) => (l) => l.source && re.test(l.source.key);
  const WORK = inLine(/work=downspout(\||$)/), FEET = inLine(/part=downspout(\||$)/), ELBOW = inLine(/part=elbow(\||$)/), OUTLET = inLine(/part=outlet(\||$)/);

  // nine alike, each on the demo's second gutter
  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY, { timeout: 8000 });
  const st = await state(), g = st.db.moduleData.gutters, mid = g.measurements[0].id;
  const ds = g.elements.find((x) => x.measurementId === mid && x.kind === "downspout");
  g.elements = g.elements.filter((x) => !(x.measurementId === mid && x.kind === "downspout"));
  for (let i = 0; i < 9; i++) g.elements.push({ ...ds, id: `e2e-ds-${i}`, geom: { ...ds.geom, atIn: 12 + i * 24 }, attrs: { ...ds.attrs, dsStyle: "corrugated" } });
  await h.seed(KEY, st);
  const drawn = JSON.stringify(g.elements);

  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-make").click();
  await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  const eid = new URL(p.url()).searchParams.get("id");
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.id === i), [KEY, eid], { timeout: 8000 });
  const made = await est(eid), lines = made.doc.options[0].lines;
  const work = lines.find(WORK), feet = lines.find(FEET), elbow = lines.find(ELBOW), outlet = lines.find(OUTLET);
  h.expect([work, elbow, outlet].map((l) => Number(l.quantity)).join() === "9,27,9", `nine downspouts, 27 elbows, 9 outlets (${[work, elbow, outlet].map((l) => l && l.quantity)})`);
  const each = Number(feet.quantity) / 9;

  const qty = (l) => p.locator(`[data-testid="est-qty-${l.id}"] input`).locator("visible=true").first();
  const face = (l, n) => p.waitForFunction(([id, q]) => [...document.querySelectorAll(`[data-testid="est-line-${id}"]`)].some((x) => x.offsetParent && new RegExp(`(^|[^\\d.,])${q}([^\\d.,]|$)`).test(x.innerText)), [l.id, String(n)], { timeout: 8000 });
  const open = async (l) => {
    if (!(await qty(l).count())) await tid(`est-line-${l.id}`).click();
    await qty(l).waitFor({ timeout: 8000 });
  };
  const ask = () => tid("est-linked");
  const gone = () => p.getByTestId("est-linked").waitFor({ state: "hidden", timeout: 8000 });
  const row = async (kind, l) => (await tid(`est-linked-${kind}-${l.id}`).innerText()).replace(/\s+/g, " ");

  await h.go(`/estimate/new?id=${eid}`);
  await tid(`est-line-${work.id}`).waitFor({ timeout: 8000 });

  // (the toast takes a press once it has come in)
  const undo = () => p.locator('[data-testid="toast-undo"][aria-busy="false"]').first().click({ timeout: 8000 });

  // С1
  await open(work);
  await qty(work).fill("8");
  h.expect((await p.getByTestId("est-linked").count()) === 0, "С1: nothing is asked while the number is typed");
  await qty(work).blur();
  await ask().waitFor({ timeout: 8000 });
  h.expect((await row("row", elbow)).includes("27 → 24") && (await row("row", outlet)).includes("9 → 8"), "С1: Elbow 27 → 24, Outlet 9 → 8");
  h.expect((await row("row", feet)).includes(`${each * 9} → ${each * 8}`), "С1: and its feet");
  const [a, b] = [await tid("est-linked-change").boundingBox(), await tid("est-linked-keep").boundingBox()];
  h.expect(Math.abs(a.y - b.y) < 2 && a.x !== b.x, "С1: the two buttons stand in one row");
  await settle(p);
  await h.shot("ask");

  // С2
  await tid("est-linked-keep").click();
  await gone();
  await tid(`est-measured-${work.id}`).waitFor({ timeout: 8000 });
  h.expect(/9/.test(await tid(`est-measured-${work.id}`).innerText()), "С2: the line says the measurement's nine");
  await face(elbow, 27);
  await qty(work).fill("7");
  await qty(work).blur();
  await ask().waitFor({ timeout: 8000 });
  h.expect((await row("row", elbow)).includes("27 → 21"), "С2: asked again, by the drawing");

  // С3
  await tid("est-linked-change").click();
  await gone();
  await face(elbow, 21);
  await face(outlet, 7);
  await undo();
  await face(elbow, 27);
  await face(outlet, 9);
  await open(work);
  h.expect((await qty(work).inputValue()) === "8", "С3: «Вернуть» — the downspouts too, as before this change");

  // С4
  await qty(work).fill("6");
  await line.save(h);
  await ask().waitFor({ timeout: 8000 });
  h.expect((await est(eid)).doc.options[0].lines.find(WORK).quantity !== "6", "С4: nothing is saved before the answer");
  await tid("est-linked-change").click();
  await p.waitForURL((u) => !/\/estimate\/new/.test(u.pathname), { timeout: 8000 });
  await p.waitForFunction(([k, i, l]) => String(JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.find((x) => x.id === l).quantity) === "18", [KEY, eid, elbow.id], { timeout: 8000 });
  const saved = (await est(eid)).doc.options[0].lines;
  h.expect([WORK, OUTLET].map((f) => String(saved.find(f).quantity)).join() === "6,6", "С4: saved with all of it");
  h.expect(JSON.stringify((await state()).db.moduleData.gutters.elements) === drawn, "С4: the drawing is as it was");

  // С5, С6: the estimate as it was made, the elbow typed by hand, the outlet deleted
  const s2 = await state(), e2 = s2.db.estimates.find((e) => e.id === eid);
  e2.doc = JSON.parse(JSON.stringify(made.doc));
  e2.doc.options[0].lines = e2.doc.options[0].lines.filter((l) => !OUTLET(l)).map((l) => (ELBOW(l) ? { ...l, quantity: "30" } : l));
  await h.seed(KEY, s2);
  await h.go(`/estimate/new?id=${eid}`);
  await tid(`est-line-${feet.id}`).waitFor({ timeout: 8000 });
  await open(feet);
  await qty(feet).fill(String(each * 9 - 5));
  await tid(`est-line-${elbow.id}`).click();
  await qty(elbow).waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("est-linked").count()) === 0, "С6: a length — nothing is asked, the next row opens");
  await open(feet);
  await qty(feet).fill(String(each * 8));
  await qty(feet).blur();
  await ask().waitFor({ timeout: 8000 });
  h.expect(new RegExp(`${each * 8} ft.*8 downspout`).test((await ask().innerText()).replace(/\s+/g, " ")), "С6: the window says how many downspouts these feet are");
  h.expect(/24/.test(await row("hand", elbow)) && /30/.test(await row("hand", elbow)), "С5: the elbow typed by hand is said apart");
  await settle(p);
  await h.shot("hand");
  await tid("est-linked-change").click();
  await gone();
  await face(work, 8);
  await face(elbow, 30);
  h.expect(/^8 × 10/.test(await p.getByTestId(`est-note-${feet.id}`).locator("visible=true").first().locator("textarea").inputValue()), "С6: the words under the pipe say eight lengths");
  h.expect((await p.getByTestId(`est-line-${outlet.id}`).count()) === 0, "С5: the deleted outlet does not come back");

  // each case from the estimate as it was made
  const reset = async (f = () => {}) => {
    await h.go("/today");
    const s3 = await state(), e = s3.db.estimates.find((x) => x.id === eid);
    e.doc = JSON.parse(JSON.stringify(made.doc));
    e.status = "draft";
    f(e);
    await h.seed("octo.drafts.v1.demo", []);
    await h.seed(KEY, s3);
    await h.go(`/estimate/new?id=${eid}`);
    await tid(`est-line-${work.id}`).waitFor({ timeout: 8000 });
    await open(work);
  };
  const saved4 = (q) => p.waitForFunction(([k, i, l, x]) => String(JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.find((y) => y.id === l).quantity) === x, [KEY, eid, elbow.id, String(q)], { timeout: 8000 });
  const typeQty = async (q, answer) => {
    await qty(work).fill(String(q));
    await qty(work).blur();
    await ask().waitFor({ timeout: 8000 });
    if (!answer) return;
    await tid(`est-linked-${answer}`).click();
    await gone();
  };

  // С7
  await reset();
  await typeQty(8, "change");
  await typeQty(7, "keep");
  await line.save(h);
  await p.waitForURL((u) => !/\/estimate\/new/.test(u.pathname), { timeout: 8000 });
  await saved4(24);
  await h.go(`/estimate/new?id=${eid}`);
  await tid(`est-line-${work.id}`).waitFor({ timeout: 8000 });
  await open(work);
  await typeQty(9);
  h.expect((await row("row", elbow)).includes("24 → 27") && (await p.getByTestId(`est-linked-hand-${elbow.id}`).count()) === 0, "С7: opened again — 24 → 27, not called a person's");
  await tid("est-linked-change").click();
  await gone();
  await face(elbow, 27);
  await face(outlet, 9);

  // С8
  await reset();
  await qty(work).fill("8");
  await tid("est-bar-send").click();
  await ask().waitFor({ timeout: 8000 });
  h.expect(/\/estimate\/new/.test(p.url()), "С8: not sent before the answer");
  await tid("est-linked-change").click();
  await p.waitForURL((u) => u.pathname === `/estimate/${eid}`, { timeout: 8000 });
  await saved4(24);

  // С9
  await reset((e) => {
    const o = e.doc.options[0];
    e.doc.options.push({ ...JSON.parse(JSON.stringify(o)), id: "e2e-better", name: "Better", lines: o.lines.map((l) => ({ ...l, id: `b-${l.id}` })) });
  });
  await qty(work).fill("8");
  await qty(work).blur();
  await ask().waitFor({ timeout: 8000 });
  await tid("est-linked-change").click();
  await gone();
  await face(elbow, 24);
  await qty(work).fill("7");
  await tid("est-var-row-e2e-better").click();
  await ask().waitFor({ timeout: 8000 });
  await tid("est-linked-change").click();
  await gone();
  await face({ id: `b-${elbow.id}` }, 27);
  await line.save(h);
  await saved4(21);
  const two = (await est(eid)).doc.options;
  h.expect(String(two[1].lines.find(ELBOW).quantity) === "27" && String(two[1].lines.find(WORK).quantity) === "9", "С9: the second option is as it was");

  // С10: a loss already there, more downspouts — a deeper one
  // (#5571: a draft saves itself and asks neither about its loss nor at «×» — these are of one the client has)
  const atClient = (e) => Object.assign(e, { status: "sent", sentAt: new Date().toISOString() });
  await reset((e) => { atClient(e); for (const l of e.doc.options[0].lines) Object.assign(l, { unitPriceCents: 100, unitCostCents: ELBOW(l) ? 90000 : 50 }); });
  await qty(work).fill("10");
  await line.save(h);
  await ask().waitFor({ timeout: 8000 });
  await tid("est-linked-change").click();
  await tid("est-loss-back").click({ timeout: 8000 });
  await undo();
  await face(elbow, 27);
  await face(outlet, 9);
  await open(work);
  h.expect((await qty(work).inputValue()) === "9", "С10: «Вернуть» — the downspouts too");
  await qty(work).fill("8");
  await line.save(h);
  await ask().waitFor({ timeout: 8000 });

  // С12: the save goes through — its «Вернуть» takes back the answer too
  await tid("est-linked-change").click();
  await p.waitForURL((u) => u.pathname === `/estimate/${eid}`, { timeout: 8000 });
  await saved4(24);
  await undo();
  await saved4(27);
  h.expect(!JSON.stringify((await est(eid)).doc).includes('"linked"') && String((await est(eid)).doc.options[0].lines.find(WORK).quantity) === "9", "С12: all of the estimate as it was");

  // С11
  await reset(atClient);
  await qty(work).fill("8");
  await tid("est-menu").getByRole("button").first().click();
  await tid("est-menu-client").waitFor({ timeout: 8000 });
  await settle(p, { quietMs: 600 });
  h.expect((await p.getByTestId("est-linked").count()) === 0, "С11: nothing lies over the open menu");
  await pressEscUntilClosed(p);
  await ask().waitFor({ timeout: 8000 });
  await tid("est-linked-keep").click();
  await gone();
  await qty(work).fill("7");
  // the phone: «×»; wider — the bar's round «‹»
  if (await p.getByTestId("hdr-close").locator("visible=true").count()) await tid("hdr-close").click();
  else await p.getByRole("button", { name: /^назад/i }).locator("visible=true").first().click();
  await ask().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("k1-close-ask").count()) === 0, "С11: «×» — one window at a time");
  await tid("est-linked-change").click();
  await tid("k1-close-ask").waitFor({ timeout: 8000 });
  await tid("k1-close-back").click();
  await tid("toast-undo").waitFor({ timeout: 8000 });
  await line.save(h);
  await saved4(21);

  // С13
  for (const [answer, ms] of [["change", 20], ["change", 150], ["keep", 20], ["keep", 150]]) {
    await reset(atClient);
    await typeQty(8);
    await settle(p);
    const b = await tid(`est-linked-${answer}`).boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2];
    // (each tap is held for `ms`, `ms` between them: the second one of 150 begins under the leaving window and is lifted after it)
    await p.mouse.click(...at, { clickCount: 2, delay: ms });
    await gone();
    await settle(p, { quietMs: 600 });
    h.expect(/\/estimate\/new/.test(p.url()) && String((await est(eid)).doc.options[0].lines.find(WORK).quantity) === "9", `С13: ${answer}, the second tap after ${ms} ms saves and sends nothing`);
    await line.save(h);
    await p.waitForURL((u) => u.pathname === `/estimate/${eid}`, { timeout: 8000 });
    await saved4(answer === "change" ? 24 : 27);
  }
};
