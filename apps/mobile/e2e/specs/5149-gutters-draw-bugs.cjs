/**
 * e2e 5149 (draw bugs) — the audit of the drawing, 23.12. Every view.
 * - С1: a quick stroke that ends on ANOTHER gutter's length opens one length window — the new gutter's; the other gutter keeps its length;
 * - С2: «Эт» right after drawing is the storey of the next lines: what is drawn stays; the gutter tapped — it changes (#4156);
 * - С3: the corner of an open line says what it is counted as; the press → «Inside» → the plate says so;
 * - С4: a downspout bent on site says its bends next to «Elbow A 0»; onto the lower roof from the 4th storey — down to the roof under it
 *   (the 3rd's: 10 ft), and the roof is changed in the window.
 */
const { enableGutters, skipLength, pickAttr } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width === 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });

  /** a drawing put in before the app loads: runs [id, a, b, storey], downspouts [id, run, atIn] */
  const seed = async (m, runs, ds = []) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    st.db.moduleData = st.db.moduleData || {};
    const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
    g.measurements = [...(g.measurements || []).filter((x) => x.id !== m), { id: m, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    g.elements = [
      ...(g.elements || []).filter((e) => e.measurementId !== m),
      ...runs.map(([id, a, b, story]) => ({ id: `${m}-${id}`, measurementId: m, kind: "run", geom: { a, b }, attrs: { story }, confidence: "drawn" })),
      ...ds.map(([id, run, atIn]) => ({ id: `${m}-${id}`, measurementId: m, kind: "downspout", geom: { runId: `${m}-${run}`, atIn }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" })),
    ];
    st.db.moduleData.gutters = g;
    await h.seed(KEY, st);
    await h.go(`/module/gutters/draw?m=${m}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await p.getByTestId("draw-svg").first().locator(`[id="lbl-len:${m}-${runs[0][0]}"]`).first().waitFor({ timeout: 8000 });
  };
  const els = (m) => p.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === id && !e.deletedAt), [KEY, m]);
  const until = async (m, fn, what) => {
    const end = Date.now() + 6000;
    while (Date.now() < end) { if (fn(await els(m))) return; await p.evaluate(() => new Promise((r) => requestAnimationFrame(r))); }
    h.expect(false, `${what} (${JSON.stringify((await els(m)).map((e) => [e.id, e.geom, e.attrs]))})`);
  };
  const box = async (id) => { const b = await p.getByTestId("draw-svg").first().locator(`[id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10);
    await p.mouse.up();
  };
  const runsOf = (xs) => xs.filter((e) => e.kind === "run");
  const storyOf = (xs, id) => Number(xs.find((e) => e.id === id)?.attrs?.story ?? 1);

  // С1
  const a = "e2e5149a";
  // the audit's house: 42 × 40 below, 28 × 26 of the 2nd storey in it — so many lengths that the one under the finger does not step aside
  const ring = (n, x, y, W, H, st) => [[`${n}0`, [x, y], [x + W, y], st], [`${n}1`, [x + W, y], [x + W, y + H], st], [`${n}2`, [x + W, y + H], [x, y + H], st], [`${n}3`, [x, y + H], [x, y], st]];
  const marks = [["w0", 168], ["w0", 336], ["w1", 240], ["w2", 252], ["w3", 240], ["u0", 168], ["u1", 156], ["u2", 168]].map(([r, at], i) => [`d${i}`, r, at]);
  await seed(a, [...ring("w", 0, 0, 504, 480, 1), ...ring("u", 84, 84, 336, 312, 2)], marks);
  // as near as the audit had it: the labels stand inside, between the marks
  const front = () => p.getByTestId("draw-svg").first().locator(`[id="face-${a}-w0"]`).first().boundingBox();
  const mid = await box(`lbl-len:${a}-w1`);
  const f0 = await front();
  await p.mouse.move(f0.x + f0.width / 2, mid[1]);
  await p.keyboard.down("Control");
  for (let i = 0; i < 40 && (await front()).width < 326; i++) { await p.mouse.wheel(0, -60); await settle(p); }
  await p.keyboard.up("Control");
  for (let i = 0; i < 2; i++) await tid("draw-story").getByRole("button").click(); // the 3rd storey, as in the audit
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => e.offsetParent), null, { timeout: 15000 }); // the labels stand as they will at the lift
  await settle(p);
  const lab = await box(`lbl-len:${a}-w1`);
  await stroke([lab[0], lab[1] + 95], lab);
  await until(a, (xs) => runsOf(xs).length === 9, "С1: the new gutter is drawn");
  await tid("quick-length").first().waitFor({ timeout: 5000 });
  await settle(p);
  h.expect((await tid("quick-length").count()) === 1, `С1: one length window (${await tid("quick-length").count()})`);
  await tid("quick-length-ft").locator("input").first().fill("12");
  await tid("quick-length-apply").first().getByRole("button").click();
  await until(a, (xs) => { const w = xs.find((e) => e.id === `${a}-w1`).geom, n = runsOf(xs).find((e) => !e.id.startsWith(`${a}-`)).geom; return w.lengthIn === undefined && w.b[1] - w.a[1] === 480 && Math.round((n.lengthIn ?? Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1])) / 12) === 12; }, "С1: the digits went to the new gutter, the other keeps its length");
  await p.getByTestId("quick-length").locator("visible=true").waitFor({ state: "detached", timeout: 5000 });
  h.expect((await tid("quick-length").count()) === 0, "С1: no second window behind it");

  // С2
  const b = "e2e5149b";
  await seed(b, [["w", [0, 0], [360, 0], 1]]);
  const l2 = await box(`lbl-len:${b}-w`);
  await stroke([l2[0] - 60, l2[1] + 170], [l2[0] + 60, l2[1] + 170]);
  await skipLength(p);
  await until(b, (xs) => runsOf(xs).length === 2, "С2: a gutter is drawn");
  const story = tid("draw-story").getByRole("button");
  await story.click();
  await p.getByTestId("toast-text").locator("visible=true").filter({ hasText: "новые линии — этаж 2" }).first().waitFor({ timeout: 5000 });
  h.expect(runsOf(await els(b)).every((e) => Number(e.attrs?.story ?? 1) === 1), "С2: «Эт» after drawing leaves the drawn");
  await h.shot("story-after-drawing");
  const at = await box(`face-${b}-w`);
  await p.mouse.click(at[0] - 40, at[1]);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.offsetParent && /Gutter/.test(e.textContent || "")), null, { timeout: 5000 });
  await story.click();
  await until(b, (xs) => storyOf(xs, `${b}-w`) === 2, "С2: the tapped gutter goes to story 2");

  // С3
  const c = "e2e5149c";
  await seed(c, [["1", [0, 0], [240, 0], 1], ["2", [240, 0], [240, 192], 1]]);
  const g1 = await box(`face-${c}-1`);
  await p.mouse.click(g1[0] - 30, g1[1]);
  const plate = tid("draw-open-corner");
  await plate.waitFor({ timeout: 5000 });
  h.expect(/Outside/.test(await plate.innerText()), `С3: Outside is said (${await plate.innerText()})`);
  await h.shot("open-corner");
  await plate.click();
  await tid("corner-kind").getByText("Inside", { exact: true }).click();
  await until(c, (xs) => runsOf(xs).some((e) => e.geom?.houseSide), "С3: the side of the house is kept");
  await h.shot("corner-window");

  // С4
  const d = "e2e5149d";
  await seed(d, [["up", [0, 0], [360, 0], 4], ["low", [0, 60], [240, 60], 3]], [["d", "up", 60]]);
  const mark = await box(`mark-${d}-d`);
  await p.mouse.click(mark[0], mark[1]);
  if (phone) { await tid("draw-selected").waitFor({ timeout: 5000 }); if (!(await tid("attr-panel").count())) await tid("draw-selected").click(); }
  const panel = tid("attr-panel").first();
  await panel.waitFor({ timeout: 5000 });
  const bends = tid("attr-bends").first();
  await bends.waitFor({ timeout: 5000 });
  h.expect(/Гибы по месту: 3/.test(await bends.innerText()), `С4: the bends are said (${await bends.innerText()})`);
  await bends.scrollIntoViewIfNeeded();
  await h.shot("bends");
  await pickAttr(p, "attr-bottom", "lower_roof");
  const height = tid("attr-ds-length").first().locator("input");
  const says = async (ft) => { await p.waitForFunction((n) => [...document.querySelectorAll('[data-testid="attr-ds-length"] input')].some((e) => e.offsetParent && new RegExp(`(^|\\D)${n}(\\D|$)`).test(e.placeholder)), ft, { timeout: 5000 }).catch(async () => h.expect(false, `С4: the height is ${ft} (${await height.getAttribute("placeholder")})`)); };
  await says(10);
  await tid("attr-roof-story").first().scrollIntoViewIfNeeded();
  await h.shot("lower-roof");
  await pickAttr(p, "attr-roof-story", "2");
  await says(20);
};
