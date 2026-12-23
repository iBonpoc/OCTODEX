/**
 * e2e 5159 — a new length in a closed house keeps its corners square (#5149 п.6; spec 33-gutters-canvas П20.13). Every view: on 390 the length
 * window of a tapped label, on 820/1280 the length in the column. The house 34′ × 22′ is put in before the app loads.
 * - С1: a wall typed 45′ → 45′ × 22′: the wall opposite with it, every corner 90°; «Назад» puts all back;
 * - С2: the wall opposite was measured (34′), this one typed 36′ 3″ → «Не сходится на 2′ 3″» with a choice, the drawing is still square;
 *   «Изменить Gutter № 3» → both 36′ 3″, square, the words are gone.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const M = "e2e5159";

exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width === 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const field = (id) => tid(id).locator("input");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });

  const seed = async (taped) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    st.db.moduleData = st.db.moduleData || {};
    const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
    const m = `${M}${taped ? "b" : "a"}`;
    g.measurements = [...(g.measurements || []).filter((x) => x.id !== m), { id: m, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
    const c = [[0, 0], [408, 0], [408, 264], [0, 264]];
    g.elements = [...(g.elements || []).filter((e) => e.measurementId !== m), ...c.map((a, i) => ({ id: `${m}-w${i}`, measurementId: m, kind: "run", geom: { a, b: c[(i + 1) % 4], ...(taped && i === 2 ? { lengthIn: 408 } : {}) }, attrs: { story: 1 }, confidence: taped && i === 2 ? "taped" : "drawn" }))];
    st.db.moduleData.gutters = g;
    await h.seed(KEY, st);
    await h.go(`/module/gutters/draw?m=${m}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    return m;
  };
  /** the walls as the phone keeps them: the drawn size, the number, and whether every corner is square and closed */
  const house = (m) => p.evaluate(([k, id]) => {
    const w = [0, 1, 2, 3].map((i) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((e) => e.id === `${id}-w${i}`).geom);
    const v = w.map((g) => [g.b[0] - g.a[0], g.b[1] - g.a[1]]);
    return {
      drawn: v.map((x) => Math.round(Math.hypot(...x))).join(),
      said: w.map((g, i) => g.lengthIn ?? Math.round(Math.hypot(...v[i]))).join(),
      square: w.every((g, i) => { const j = (i + 1) % 4; return Math.hypot(g.b[0] - w[j].a[0], g.b[1] - w[j].a[1]) < 1 && Math.abs(v[i][0] * v[j][0] + v[i][1] * v[j][1]) < 1; }),
    };
  }, [KEY, m]);
  const until = async (m, want, what) => {
    let got;
    for (let i = 0; i < 40; i++) { got = await house(m); if (Object.keys(want).every((k) => got[k] === want[k])) break; await p.waitForTimeout(150); }
    h.expect(Object.keys(want).every((k) => got[k] === want[k]), `${what} (${JSON.stringify(got)})`);
  };
  const type = async (m, ft, inch) => {
    const lab = await p.getByTestId("draw-svg").first().locator(`[id="lbl-len:${m}-w0"]`).first().boundingBox();
    await p.mouse.click(lab.x + lab.width / 2, lab.y + lab.height / 2);
    const id = phone ? "quick-length" : "attr-length";
    await tid(`${id}-ft`).waitFor({ timeout: 5000 });
    await field(`${id}-ft`).fill(String(ft));
    await field(`${id}-in`).fill(String(inch));
    if (phone) {
      await tid("quick-length-apply").getByRole("button").click();
      await p.getByTestId("quick-length").locator("visible=true").waitFor({ state: "detached", timeout: 5000 });
    }
  };

  // С1
  const a = await seed(false);
  await type(a, 45, 0);
  await until(a, { drawn: "540,264,540,264", said: "540,264,540,264", square: true }, "С1: 45′ × 22′, all square");
  h.expect((await p.getByTestId("len-gap").count()) === 0 && (await p.getByTestId("attr-len-gap").count()) === 0, "nothing to ask");
  await h.shot("square");
  if (phone) {
    await tid("draw-undo").getByRole("button").click();
    await until(a, { drawn: "408,264,408,264", square: true }, "«Назад» puts all four walls back");
  }

  // С2
  const b = await seed(true);
  await type(b, 36, 3);
  const box = phone ? tid("len-gap") : tid("attr-len-gap");
  await box.waitFor({ timeout: 8000 });
  h.expect(/Не сходится на 2′ 3″/.test((await box.innerText()).replace(/\u00a0/g, " ")), `С2: the gap is said (${await box.innerText()})`);
  await until(b, { drawn: "408,264,408,264", said: "435,264,408,264", square: true }, "С2: the drawing is square, both numbers stay");
  await p.waitForTimeout(400);
  await h.shot("gap");
  if (phone) await tid("len-gap-fit").click();
  else await box.getByRole("button", { name: /Изменить Gutter/ }).click();
  await until(b, { drawn: "435,264,435,264", said: "435,264,435,264", square: true }, "«Изменить Gutter № 3»: both 36′ 3″, square");
  await box.waitFor({ state: "detached", timeout: 5000 });
};
