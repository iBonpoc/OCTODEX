/**
 * e2e 5528 — #5517 (the founder 30.12: «по поводу изменить число elbow, outlet и крепеж… нужно спрашивать»): the number of downspouts changed in a draft.
 * С1. ДАНО черновик по замеру с 9 downspout КОГДА число downspout меняют на 8 и уходят из поля ТОГДА одно окно с новыми числами (Elbow, Outlet, крепёж), «Изменить» и «Оставить» в одном ряду
 * С2. ДАНО окно КОГДА «Оставить» ТОГДА меняется только сам downspout, строка говорит число по замеру; следующая правка спрашивает снова
 * С3. ДАНО окно КОГДА «Изменить» ТОГДА все числа в смете новые; «Вернуть» возвращает всё разом
 * С4. ДАНО число изменено, поле не покинуто КОГДА «Готово» ТОГДА сначала окно, после ответа смета сохранена с этими числами, чертёж прежний
 * С5. ДАНО Elbow вписан руками, Outlet удалён КОГДА «Изменить» ТОГДА Elbow назван отдельно и остаётся, Outlet не возвращается
 * С6. ДАНО строка downspout в футах КОГДА 90 → 85 ft ТОГДА окна нет; 90 → 80 ft — окно говорит, что это 8 downspout
 */
const line = require("../estimateLine.cjs");
const { settle } = require("../settle.cjs");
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
  await tid("toast-undo").click();
  await face(elbow, 27);
  await face(outlet, 9);
  await open(work);
  h.expect((await qty(work).inputValue()) === "8", "С3: «Вернуть» — the downspouts too, as before this change");

  // С4
  await qty(work).fill("6");
  await line.save(h);
  await ask().waitFor({ timeout: 8000 });
  h.expect((await est(eid)).doc.options[0].lines.find(WORK).quantity === work.quantity, "С4: nothing is saved before the answer");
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
};
