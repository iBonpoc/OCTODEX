/**
 * e2e 55233 — tracing with the aim on a blank sheet (#5523, founder's «ок делай» on вопрос 86; spec 91 С8–С13). Every view:
 * - С8: an empty canvas opens with the aim; the sheet moves under it, the aim stands still, 38 % down the free part; the button puts the first point, and it can be taken back;
 * - С9: a side is straight and of whole feet, a corner of 90° is said; two points in one place are refused in words;
 * - С10: the automatic downspout comes once, when the line is over — not at a point; «Замкнуть» at the line's beginning;
 * - С11: «Назад» brings back the line, not the drawing only: it goes on from where it was;
 * - С12: a part is picked by a tap with the aim on; «Добавить угол» puts a joint the finger pulls into a corner; a free end goes on «точками»;
 * - С13: «Закончить линию» and «Готово» in the middle of a line — the line is over, with its downspout;
 * - closed in the middle of a line: the sides are there, and «Не хватает downspout» is said with its fix; the pencil's own line meanwhile has its downspout at once;
 * - a phone: two fingers zoom about the aim, wherever they are.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, skipLength } = require("../gutters.cjs");
const { aimKit } = require("../aim.cjs");
const KEY = "octo.db.v5";
exports.aim = true;
exports.autoDs = true;

exports.run = async (h) => {
  const p = h.page, { tid, mid, sight, move, word, len, press, said } = aimKit(h);
  const phone = h.layout.width < 744;
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const els = (kind) => p.evaluate(([k, x]) => (JSON.parse(localStorage.getItem(k)).db.moduleData?.gutters?.elements ?? []).filter((e) => e.kind === x && !e.deletedAt).map((e) => ({ a: e.geom.a, b: e.geom.b })), [KEY, kind]);
  const have = (kind, n, what) => p.waitForFunction(([k, x, m]) => (JSON.parse(localStorage.getItem(k)).db.moduleData?.gutters?.elements ?? []).filter((e) => e.kind === x && !e.deletedAt).length === m, [KEY, kind, n], { timeout: 5000 }).catch(async () => { throw new Error(`${what}: ${(await els(kind)).length} ${kind}, not ${n}`); });
  const fresh = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-aim").waitFor({ timeout: 8000 });
    await settle(p);
  };
  await fresh();

  // С8: the aim stands, the sheet goes
  h.expect((await tid("draw-tool-aim").getByRole("button").getAttribute("aria-pressed")) === "true" && !(await tid("draw-empty").count()), "С8 the empty canvas opens with the aim, no card over it");
  const at = await sight(), cv = await tid("draw-canvas").first().boundingBox(), row = await tid("draw-aim-row").boundingBox(), head = await tid("draw-who").boundingBox();
  const share = (at[1] - (head.y + head.height)) / (row.y - (head.y + head.height));
  h.expect(Math.abs(at[0] - cv.x - cv.width / 2) < 1.5 && share > 0.34 && share < 0.44, `the aim: in the middle, 38 % down (${share.toFixed(2)})`);
  const btn = await tid("draw-point").first().boundingBox();
  h.expect(btn.height >= 43.5, `the main button is 44 high (${btn.height})`);
  await said(/Двигайте лист и ставьте точки/);
  await move(30, 20);
  h.expect(Math.hypot((await sight())[0] - at[0], (await sight())[1] - at[1]) < 1, "С8 the sheet is moved — the aim stands still");
  await press("Поставить точку");
  await said(/к следующему углу/);
  h.expect((await tid("draw-aim-last").count()) === 1 && (await els("run")).length === 0, "С8 the first point is on the sheet; no gutter yet");
  await tid("draw-undo").getByRole("button").click();
  await tid("draw-aim-last").waitFor({ state: "detached", timeout: 3000 });
  await press("Поставить точку");

  if (phone) {
    // two fingers far from the aim: the point under it stays there
    const cdp = await p.context().newCDPSession(p), send = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const y = cv.y + cv.height * 0.66, far = (d) => [[120 - d, y], [200 + d, y]];
    await send("touchStart", [far(0)[0]]);
    await send("touchStart", far(0));
    for (let i = 1; i <= 15; i++) await send("touchMove", far(i * 4));
    await send("touchEnd", []);
    await settle(p);
    const dot = mid(await tid("draw-aim-last").first().boundingBox());
    h.expect(Math.hypot(dot[0] - at[0], dot[1] - at[1]) < 2, `two fingers zoom about the aim (${dot.map(Math.round)} / ${at.map(Math.round)})`);
  }

  // С9: two points in one place; a straight side of whole feet; a corner said
  await press("Поставить точку");
  await said(/Сначала сдвиньте/);
  h.expect((await els("run")).length === 0, "С9 no gutter of no length");
  await move(-110, 3);
  h.expect(/^\d+′$/.test(await len()), `С9 a straight side of whole feet (${await len()})`);
  await press("Поставить точку");
  await have("run", 1, "the first side is a gutter at once");
  h.expect((await tid("draw-line-end").count()) === 1, "a line is led: «Закончить линию» is there");
  await move(3, -80);
  h.expect(/^\d+′ · 90°$/.test(await len()), `С9 the corner is said (${await len()})`);
  await h.shot("corner");
  await press("Поставить точку");
  await move(110, 2);
  await press("Поставить точку");
  await have("run", 3, "three sides");
  h.expect((await els("downspout")).length === 0, "С10 no automatic downspout while the line is led");
  h.expect(!(await tid("draw-ds-short").count()) && !(await tid("draw-checks").count()), "…and nothing is said to be lacking on it");

  // С10: closed — one downspout, the line is over
  await move(0, 78);
  await press("Замкнуть");
  await have("run", 4, "closed: four sides");
  await have("downspout", 1, "С10 the downspout comes with the line's end, one");
  const R = await els("run"), ends = R.flatMap((r) => [r.a, r.b]).map(String);
  h.expect(ends.every((e) => ends.filter((x) => x === e).length === 2), "every end meets another: the house is closed");
  h.expect((await word()) === "Новая линия" && !(await tid("draw-line-end").count()), "the line is over: the next press begins a new one");
  await h.shot("closed");

  // С11: «Назад» — the line is led again from where it was
  await tid("draw-undo").getByRole("button").click();
  await have("run", 3, "«Назад»: the fourth side is gone");
  await have("downspout", 0, "…with the downspout it brought");
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1 && (await tid("draw-aim-last").count()) === 1, "С11 …and the line goes on");
  await tid("draw-redo").getByRole("button").click();
  await have("run", 4, "«Вперёд»: closed again");
  await settle(p);
  h.expect((await word()) === "Новая линия" || (await word()) === "Поставить точку", "no line led after «Вперёд»");
  h.expect((await tid("draw-line-end").count()) === 0, "С11 the closed line stays over");

  // С13: the line finished by the button, in the middle
  await fresh();
  await press("Поставить точку");
  await move(-150, 0);
  await press("Поставить точку");
  await tid("draw-line-end").click();
  await settle(p);
  await have("downspout", 2, "С13 «Закончить линию»: its downspout is put");
  await said(/Линия готова/);

  // С12: a part is picked with the aim on; a joint in the middle of it, pulled by the finger
  const run = async () => {
    const id = await p.evaluate((k) => { const g = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters; return g.elements.filter((e) => e.kind === "run" && !e.deletedAt).pop().id; }, KEY);
    return p.locator(`[data-testid="draw-svg"]:visible [id="run-${id}"]`).first().boundingBox();
  };
  const b = await run();
  await p.mouse.click(b.x + b.width * 0.25, b.y + b.height / 2);
  await tid("draw-add-corner").waitFor({ timeout: 4000 });
  h.expect(!(await tid("draw-aim-row").count()) && (await tid("draw-delete").count()) === 1, "С12 picked with the aim on: its row instead of the point's button");
  await h.shot("picked");
  const n0 = (await els("run")).length;
  await tid("draw-add-corner").click();
  await tid("draw-joint").waitFor({ timeout: 4000 });
  await have("run", n0 + 1, "С12 «Добавить угол»: two halves");
  await settle(p);
  const j = mid(await tid("draw-joint").boundingBox());
  await p.mouse.move(...j);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(j[0], j[1] + i * 5);
  await p.mouse.up();
  await p.waitForFunction((k) => { const g = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.kind === "run" && !e.deletedAt).slice(-2); return g[0].geom.b[1] !== g[0].geom.a[1]; }, KEY, { timeout: 4000 });
  await settle(p);
  h.expect(/Разъединить/.test(await tid("draw-actions").innerText()), "С12 pulled aside it is a corner, and it is the picked one");
  await h.shot("added-corner");

  // a free end goes on by points
  await tid("draw-tool-aim").getByRole("button").click();
  await settle(p);
  const e = await p.evaluate((k) => { const g = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters; const r = g.elements.filter((x) => x.kind === "run" && !x.deletedAt).slice(-2); return r.map((x) => x.id); }, KEY);
  const half = await p.locator(`[data-testid="draw-svg"]:visible [id="run-${e[0]}"]`).first().boundingBox();
  const left = (await p.locator(`[data-testid="draw-svg"]:visible [id="run-${e[1]}"]`).first().boundingBox()).x > half.x;
  await p.mouse.click(left ? half.x : half.x + half.width, half.y);
  await tid("draw-go-on").waitFor({ timeout: 4000 });
  await tid("draw-go-on").click();
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1, "С12 «Продолжить точками»: that line is led again");
  const s = await sight(), last = mid(await tid("draw-aim-last").first().boundingBox());
  h.expect(Math.hypot(s[0] - last[0], s[1] - last[1]) < 2, "…its end comes under the aim");

  // С13: «Готово» in the middle of a line: it is written whole
  await move(-4, 90);
  const was = (await els("run")).length;
  await press("Поставить точку");
  await tid("draw-done").getByRole("button").click();
  await tid("view-screen").waitFor({ timeout: 8000 });
  await have("run", was + 1, "С13 «Готово» with a line led: every side is written");

  // a line led and left: the pencil's line has its downspout at once; the page closed — the led one says what it lacks
  await fresh();
  const ds0 = (await els("downspout")).length, r0 = (await els("run")).length;
  await press("Поставить точку");
  await move(-110, 0);
  await press("Поставить точку");
  await have("run", r0 + 1, "a side of a new line");
  await have("downspout", ds0, "…no downspout yet");
  await tid("draw-tool-line").getByRole("button").click();
  const sf = await tid("draw-canvas").first().boundingBox(), y2 = sf.y + sf.height * 0.6;
  await p.mouse.move(sf.x + sf.width * 0.3, y2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(sf.x + sf.width * (0.3 + 0.03 * i), y2);
  await p.mouse.up();
  await skipLength(p);
  await have("downspout", ds0 + 1, "a line by the pencil meanwhile: its downspout at once");
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 12000 });
  await tid("draw-ds-short").waitFor({ timeout: 6000 });
  h.expect(true, "opened again: the led line says it lacks a downspout");
};
