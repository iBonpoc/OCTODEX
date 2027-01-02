/**
 * e2e 55232 — the row over the toolbar (#5523, founder 31.12: «сильно много кнопок»): it is there only with something picked. Every view:
 * - nothing picked — no row and no bin anywhere; the toolbar has no bin; a phone shows no grip, 820 / 1280 do;
 * - a picked gutter — «Длина» (a phone; on 820 / 1280 the column has it) and the bin; the toolbar and the drawing do not move as the row comes;
 * - «Длина» opens the length window; the bin takes the gutter, «Вернуть» brings it back;
 * - a phone: held and pulled, the toolbar goes to another edge; held still — it stays.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, editing, pressUndo, canvasAt, heldFor } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5", M = "e2e55232";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const phone = h.layout.width < 744;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements, ...[[[0, 0], [360, 0]], [[360, 0], [360, 240]]].map(([a, b], i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a, b }, attrs: { story: 1 }, confidence: "drawn" }))];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await settle(p);
  const runBox = () => p.locator(`[data-testid="draw-svg"]:visible [id="run-${M}-w0"]`).first().boundingBox();
  const runs = () => p.evaluate(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && x.kind === "run" && !x.deletedAt).length, [KEY, M]);
  h.expect(!(await tid("draw-actions").count()) && !(await tid("draw-delete").count()), "С5 nothing picked: no row, no bin");
  h.expect((await tid("draw-grip").count()) === (phone ? 0 : 1), "the grip is seen on a wide screen only");

  await editing(p);
  await settle(p);
  const at = await runBox();
  const bar = await tid("draw-toolbar").boundingBox();
  const spot = [at.x + at.width * 0.3, at.y + at.height / 2];
  await canvasAt(p, ...spot);
  await p.mouse.click(...spot);
  await tid("draw-actions").waitFor({ timeout: 4000 });
  await settle(p);
  const now = await tid("draw-toolbar").boundingBox(), run1 = await runBox(), acts = await tid("draw-actions").boundingBox();
  h.expect(Math.abs(now.y - bar.y) < 1 && Math.abs(run1.y - at.y) < 1, "С5 the toolbar and the drawing stay as the row comes");
  h.expect(acts.y + acts.height <= now.y, "the row stands over the toolbar");
  h.expect((await tid("draw-length").count()) === (phone ? 1 : 0), "«Длина» is on a phone; a wide screen has it in the column");
  const bin = await tid("draw-delete").getByRole("button").boundingBox();
  h.expect(Math.abs(bin.x + bin.width - (acts.x + acts.width)) < 1.5 && Math.abs(bin.width - 40) < 1, `the bin is at the right end of the row, 40 wide (${Math.round(bin.width)})`);
  if (!phone) {
    const turn = await tid("draw-turn").getByRole("button").boundingBox();
    const level = Math.abs(turn.y + turn.height / 2 - bin.y - bin.height / 2) < 2;
    h.expect(level ? turn.x >= acts.x + acts.width + 7 : turn.y + turn.height <= acts.y - 3, `the round buttons of the view: past the row's end on its line, else over it (${[turn.x, turn.y, acts.x + acts.width, acts.y].map(Math.round)})`);
  }
  await h.shot("picked");
  if (phone) {
    await tid("draw-length").click();
    await tid("len-window").or(p.getByTestId("quick-length")).or(p.getByRole("dialog")).first().waitFor({ timeout: 4000 });
    await pressEscUntilClosed(p);
    await tid("draw-actions").waitFor({ timeout: 4000 });
  }
  await tid("draw-delete").getByRole("button").click();
  await p.waitForFunction(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && x.kind === "run" && !x.deletedAt).length === 1, [KEY, M], { timeout: 5000 });
  h.expect(!(await tid("draw-actions").count()), "the picked one is gone — so is the row");
  await pressUndo(p);
  await p.waitForFunction(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && x.kind === "run" && !x.deletedAt).length === 2, [KEY, M], { timeout: 5000 });
  h.expect((await runs()) === 2, "«Вернуть» brings the gutter back");

  // a picked End Cap: what the bin does is said in words
  await settle(p);
  const r0 = await runBox();
  await p.mouse.click(r0.x + 1, r0.y + r0.height / 2);
  await tid("draw-delete").waitFor({ timeout: 4000 });
  h.expect((await tid("draw-delete").innerText()).trim() === "Убрать End Cap", `an End Cap: the bin says what goes (${await tid("draw-delete").innerText()})`);
  await p.mouse.click(r0.x + r0.width, r0.y + r0.height / 2);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-delete"]')].some((e) => e.textContent.trim() === "Разъединить"), null, { timeout: 4000 }).then(() => h.expect(true, "a corner: «Разъединить»"), () => h.expect(false, "a corner: «Разъединить»"));

  if (phone) {
    const b = await tid("draw-toolbar").boundingBox();
    const hold = async (to) => {
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await p.mouse.down();
      await heldFor(p, 900); // the hold itself (`motion.longPressMs`) is what is checked
      if (to) for (let i = 1; i <= 10; i++) await p.mouse.move(b.x + b.width / 2 + ((to[0] - b.x - b.width / 2) * i) / 10, b.y + b.height / 2 + ((to[1] - b.y - b.height / 2) * i) / 10);
      await p.mouse.up();
      await settle(p);
    };
    await hold(null);
    h.expect(Math.abs((await tid("draw-toolbar").boundingBox()).y - b.y) < 1, "С6 held still: the toolbar stays");
    await hold([6, p.viewportSize().height / 2]);
    await p.waitForFunction((w) => { const e = document.querySelector('[data-testid="draw-toolbar"]'); return e && e.getBoundingClientRect().width < w / 3; }, b.width, { timeout: 5000 });
    h.expect((await tid("draw-toolbar").boundingBox()).x < 30, "С6 held and pulled: the toolbar stands at the left edge");
    await h.shot("side");
  }
};
