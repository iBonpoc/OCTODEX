/**
 * e2e 55233 — tracing with the aim on a blank sheet (#5523, founder's «ок делай» on вопрос 86; spec 91 С8–С13). Every view:
 * - С8: an empty canvas opens with the aim; the sheet moves under it, the aim stands still, 38 % down the free part; the button puts the first point, and it can be taken back;
 * - С9: a side is straight and of whole feet, a corner of 90° is said; two points in one place are refused in words;
 * - С10: the automatic downspout comes once, when the line is over — not at a point; «Замкнуть» at the line's beginning;
 * - С11: «Назад» brings back the line, not the drawing only: it goes on from where it was;
 * - С12: a part is picked by a tap with the aim on; «Добавить угол» puts a joint the finger pulls into a corner; a free end goes on «точками»;
 * - С13: «Закончить линию» and «Готово» in the middle of a line — the line is over, with its downspout;
 * - whatever way the canvas is left in the middle of a line — the browser's «back», the page closed — what is written has its downspout; the pencil's own line meanwhile has its at once;
 * - the last side of a line led gets a corner, or is taken back and brought again: the line goes on, its downspout is not lost (code review of #5619);
 * - the joint slid along the wall is pulled aside after it: a corner, no gutter more; a short slow way of the finger moves the sheet by as much;
 * - a tool pressed over a picked part: its button is there; the toolbar at any edge: nothing lies on the row, nothing is cut;
 * - money (third review of #5619): a downspout by the aim on the line led is its only one; a side taken by the bin and «Вернуть» — no pipe more; another line made longer meanwhile says its second;
 * - back along its own side — «Здесь уже gutter», no press; just finished, the sheet goes from that end by a few pixels too;
 * - a phone: two fingers zoom about the aim, wherever they are.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, heldFor, pastDoubleTap, pressUndo, skipLength } = require("../gutters.cjs");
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
  /** the downspouts seen on the sheet: a line led has them in what is written only */
  const seen = () => p.locator('[data-testid="draw-svg"]:visible [id^="mark-"]').count();
  await have("downspout", 1, "С10 written with its downspout at once");
  h.expect((await seen()) === 0, "С10 …but none on the sheet while the line is led");
  h.expect(!(await tid("draw-ds-short").count()) && !(await tid("draw-checks").count()), "…and nothing is said to be lacking on it");

  // С10: closed — one downspout, the line is over
  await move(0, 78);
  await press("Замкнуть");
  await have("run", 4, "closed: four sides");
  await have("downspout", 1, "С10 the line over: one downspout");
  h.expect((await seen()) === 1, "…and it is on the sheet");
  /** one drawing, one truth: every downspout written is the one on the sheet, each in its own place (second review of #5619) */
  const agree = async (what) => {
    await settle(p);
    const mid1 = new URL(p.url()).searchParams.get("m"), sheet = await p.locator('[data-testid="draw-svg"]:visible [id^="mark-"]').evaluateAll((a) => a.map((e) => e.id.slice(5)).sort());
    const kept = await p.evaluate(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m && e.kind === "downspout" && !e.deletedAt).map((e) => [e.id, `${e.geom.runId}@${Math.round(e.geom.atIn)}`]), [KEY, mid1]);
    h.expect(kept.map((x) => x[0]).sort().join() === sheet.join() && new Set(kept.map((x) => x[1])).size === kept.length, `${what}: the sheet and what is written have the same downspouts (${sheet.length} / ${JSON.stringify(kept)})`);
    return kept.length;
  };
  await agree("closed");
  const R = await els("run"), ends = R.flatMap((r) => [r.a, r.b]).map(String);
  h.expect(ends.every((e) => ends.filter((x) => x === e).length === 2), "every end meets another: the house is closed");
  h.expect((await word()) === "Новая линия" && !(await tid("draw-line-end").count()), "the line is over: the next press begins a new one");
  await h.shot("closed");

  // С11: «Назад» — the line is led again from where it was
  await tid("draw-undo").getByRole("button").click();
  await have("run", 3, "«Назад»: the fourth side is gone");
  await settle(p);
  h.expect((await seen()) === 0, "…with the downspout it brought");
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
  await have("downspout", ds0 + 1, "written with its downspout…");
  h.expect((await seen()) === 0, "…not seen on the sheet yet");
  await tid("draw-tool-line").getByRole("button").click();
  const sf = await tid("draw-canvas").first().boundingBox(), y2 = sf.y + sf.height * 0.6;
  await p.mouse.move(sf.x + sf.width * 0.3, y2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(sf.x + sf.width * (0.3 + 0.03 * i), y2);
  await p.mouse.up();
  await skipLength(p);
  await have("downspout", ds0 + 2, "a line by the pencil meanwhile: its downspout at once");
  h.expect((await agree("the pencil in hand")) === 2, "…and it is seen, with the led line's");
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 12000 });
  await settle(p);
  h.expect((await els("downspout")).length === ds0 + 2 && !(await tid("draw-ds-short").count()), "opened again: both lines have theirs, nothing is lacking");

  // the browser's «back» in the middle of a line
  const led = async (first = "Поставить точку") => { await press(first); await move(-120, 0); await press(first && "Поставить точку"); };
  await h.go("/module/gutters");
  await fresh();
  const d1 = (await els("downspout")).length;
  await led();
  await p.goBack();
  await p.waitForFunction(() => !/gutters\/draw/.test(location.pathname), null, { timeout: 6000 });
  await have("downspout", d1 + 1, "«back» of the browser: the line has its downspout");

  // the last side taken back and brought again, then a corner put in it
  await fresh();
  const r1 = (await els("run")).length;
  await led();
  await move(3, -90);
  await tid("draw-aim-len").first().click();
  await tid("quick-length-cancel").waitFor({ timeout: 5000 });
  await tid("quick-length-cancel").click();
  await have("run", r1 + 1, "«Отменить»: the side is taken back");
  await pressUndo(p, "Gutter удалён");
  await have("run", r1 + 2, "«Вернуть»: it is there");
  await settle(p);
  h.expect((await tid("draw-line-end").count()) === 1, "…and the line goes on from its end");
  const ids = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.kind === "run" && !e.deletedAt).map((e) => e.id), KEY);
  const boxOf = (id) => p.locator(`[data-testid="draw-svg"]:visible [id="run-${id}"]`).first().boundingBox();
  const side = await boxOf((await ids()).pop());
  await p.mouse.click(side.x + side.width / 2, side.y + side.height * 0.45);
  await tid("draw-add-corner").waitFor({ timeout: 4000 });
  // a tool over the picked part
  await tid("draw-tool-ds").getByRole("button").click();
  await tid("draw-point").waitFor({ timeout: 4000 });
  h.expect(!(await tid("draw-actions").count()), "«Downspout» over a picked part: its button, nothing stays picked");
  await tid("draw-tool-aim").getByRole("button").click();
  await settle(p);
  const again = await boxOf((await ids()).pop());
  await p.mouse.click(again.x + again.width / 2, again.y + again.height * 0.45);
  await tid("draw-add-corner").click();
  const J = tid("draw-joint");
  await J.waitFor({ timeout: 4000 });
  await have("run", r1 + 3, "a joint in the last side");
  const pull = async (dx, dy) => { const q = mid(await J.boundingBox()); await p.mouse.move(...q); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(q[0] + (dx * i) / 12, q[1] + (dy * i) / 12); await p.mouse.up(); await settle(p); };
  await pull(0, 18);
  h.expect((await J.count()) === 1, "slid along the wall: the joint is still the picked one");
  await pull(50, 0);
  await have("run", r1 + 3, "pulled aside after it: no gutter more");
  h.expect(/Разъединить/.test(await tid("draw-actions").innerText()), "…it is a corner");
  const d2 = (await els("downspout")).length;
  await tid("draw-done").getByRole("button").click();
  await tid("view-screen").waitFor({ timeout: 8000 });
  await have("downspout", d2, "«Готово»: the line has its downspout");
  h.expect(d2 > d1 + 1, `a downspout for this line too (${d1 + 1} → ${d2})`);

  // «Закончить», «Назад», a while, «Вперёд», and another line: none is put twice
  await fresh();
  await led();
  await tid("draw-line-end").click();
  await tid("draw-undo").getByRole("button").click();
  await heldFor(p, 1400); // the write of a step of «Назад» is a second later (SAVE_AFTER_MS)
  await tid("draw-redo").getByRole("button").click();
  await agree("«Назад» and «Вперёд» over the line's end");
  await move(60, -110);
  await led("Новая линия");
  await tid("draw-line-end").click();
  h.expect((await agree("another line after them")) === 2, "one downspout a line");

  // the only side taken by the bin and brought back; a corner taken apart in the middle of a line and brought back after it
  await fresh();
  await led();
  const only = await boxOf((await ids()).pop());
  await p.mouse.click(only.x + only.width * 0.4, only.y + only.height / 2);
  await tid("draw-delete").getByRole("button").click();
  await pressUndo(p, "Удалено");
  h.expect((await agree("the bin and «Вернуть»")) === 1, "the side is back with its downspout");
  await fresh();
  await led();
  await move(3, -90);
  await press("Поставить точку");
  const bend = await boxOf((await ids()).pop());
  await p.mouse.click(bend.x + bend.width / 2, bend.y);
  await tid("draw-delete").getByRole("button").click();
  await tid("draw-line-end").waitFor({ timeout: 4000 });
  await tid("draw-line-end").click();
  await pressUndo(p, "Угол разъединён");
  h.expect((await agree("a corner taken apart and brought back")) >= 1, "the line has its downspout");

  // a line led farther than one downspout drains: one more, and it is said
  await fresh();
  const typed = async (ft) => { await tid("draw-aim-len").first().click(); await tid("quick-length").waitFor({ timeout: 5000 }); await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await p.getByTestId("quick-length").waitFor({ state: "detached", timeout: 5000 }); await settle(p); };
  await press("Поставить точку");
  await move(-120, 0);
  await typed("40");
  await tid("draw-line-end").click();
  await settle(p);
  await move(-40, -40);
  await move(40, 40);
  await press("Продолжить линию");
  await move(3, -90);
  await typed("30");
  h.expect(!(await tid("toast").count()), "nothing is said at a point");
  await tid("draw-line-end").click();
  await tid("toast").filter({ hasText: /Downspout/ }).first().waitFor({ timeout: 4000 });
  h.expect((await agree("70 ft")) === 2, "two downspouts, and the second is said");

  // the hand's downspout on the line led: the automatic one, not seen, gives way — one, not two
  await fresh();
  await led();
  await move(60, 0);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-point"]')].some((e) => e.getClientRects().length && e.textContent.trim() === "Здесь уже gutter"), null, { timeout: 4000 }).catch(async () => { throw new Error(`back along its own side the button says «${await word()}»`); });
  await tid("draw-tool-ds").getByRole("button").click();
  await settle(p);
  await press("Поставить downspout");
  await settle(p);
  h.expect((await agree("put by hand on the line led")) === 1, "the hand's downspout is the only one at once");
  await tid("draw-tool-aim").getByRole("button").click();
  await settle(p);
  if (await tid("draw-line-end").count()) await tid("draw-line-end").click();
  h.expect((await agree("…and the line over")) === 1, "one downspout after «Закончить линию»");

  // one that is seen stays when the hand puts another on the line led
  await fresh();
  await led();
  await tid("draw-line-end").click();
  await settle(p);
  await move(-40, -40);
  await move(40, 40);
  await press("Продолжить линию");
  await move(-60, 0);
  await press("Поставить точку");
  h.expect((await seen()) === 1, "an old line led on: its downspout is seen");
  await move(70, 0);
  await tid("draw-tool-ds").getByRole("button").click();
  await settle(p);
  await press("Поставить downspout");
  await settle(p);
  h.expect((await seen()) === 2, "the hand's beside the old one: both are there, as after the line is over");

  // each side of a finished corner taken by the bin and brought back: no pipe more
  for (const which of [0, 1]) {
    await fresh();
    await led();
    await move(3, -90);
    await press("Поставить точку");
    await tid("draw-line-end").click();
    h.expect((await agree("a corner finished")) === 1, "a corner has one downspout");
    const wall = await boxOf((await ids()).slice(-2)[which]), tall = wall.height > wall.width;
    await pastDoubleTap(p);
    await p.mouse.click(wall.x + wall.width * (tall ? 0.5 : 0.4), wall.y + wall.height * (tall ? 0.4 : 0.5));
    await tid("draw-delete").getByRole("button").click();
    await pressUndo(p, "Удалено");
    h.expect((await agree(`side ${which + 1} taken and brought back`)) === 1, "one downspout, as before");
  }

  // the line's end taken by the bin: what came with the line is said in the same words
  await fresh();
  await press("Поставить точку");
  await move(-120, 0);
  await typed("40");
  await tid("draw-line-end").click();
  await settle(p);
  await move(-40, -40);
  await move(40, 40);
  await press("Продолжить линию");
  await move(3, -90);
  await typed("30");
  await move(-150, 0);
  await press("Поставить точку");
  const tail = await boxOf((await ids()).pop());
  await p.mouse.click(tail.x + tail.width * 0.35, /* (its downspout is by the free end) */ tail.y + tail.height / 2);
  await tid("draw-delete").getByRole("button").click();
  await tid("toast").filter({ hasText: /Удалено · Downspout стало 2/ }).first().waitFor({ timeout: 4000 }).catch(() => { throw new Error("the bin took the line's end: its second downspout came in silence"); });

  // another line made longer while this one is led: its second downspout is said at once (a phone: its row has «Длина»)
  if (phone) {
  await fresh();
  await press("Поставить точку");
  await move(-120, 0);
  await typed("40");
  await tid("draw-line-end").click();
  await settle(p);
  const old = (await ids()).pop();
  await move(40, -110);
  await led("Новая линия");
  h.expect(!(await p.locator('[data-testid="draw-svg"]:visible [id^="warn-"]').count()), "no «no downspout» sign on the line led, with another line's downspout on the sheet");
  const ob = await boxOf(old);
  await p.mouse.click(ob.x + ob.width - 50, ob.y + ob.height / 2);
  await tid("draw-length").click();
  await tid("quick-length").waitFor({ timeout: 5000 });
  await tid("quick-length-ft").locator("input").fill("70");
  await tid("quick-length-apply").click();
  await tid("toast").filter({ hasText: /Downspout/ }).first().waitFor({ timeout: 4000 }).catch(() => { throw new Error("another line's second downspout came in silence"); });
  }

  // just finished: a few pixels of the finger are not taken back
  await fresh();
  await led();
  await tid("draw-line-end").click();
  await settle(p);
  const e0 = await boxOf((await ids()).pop());
  await move(10, 0);
  await heldFor(p, 500);
  const e1 = await boxOf((await ids()).pop());
  h.expect(e1.x - e0.x > 4, `the sheet moved off the finished end stays there (${(e1.x - e0.x).toFixed(1)} px)`);

  // a short slow way of the finger: the sheet goes by it
  await fresh();
  await press("Поставить точку");
  await move(-120, 0);
  const at0 = mid(await tid("draw-aim-last").first().boundingBox()), c1 = await tid("draw-canvas").first().boundingBox(), y1 = c1.y + c1.height * 0.6, x1 = c1.x + c1.width * 0.75;
  await p.mouse.move(x1, y1);
  await p.mouse.down();
  await p.mouse.move(x1 - 4, y1);
  await heldFor(p, 380);
  await p.mouse.up();
  await settle(p);
  const at1 = mid(await tid("draw-aim-last").first().boundingBox());
  h.expect(Math.abs(at1[0] - at0[0]) < 30 && Math.abs(at1[1] - at0[1]) < 6, `4 px of the finger move the sheet a little, not to the finger (${at0.map(Math.round)} → ${at1.map(Math.round)})`);

  // the toolbar at each edge: nothing lies on the row, nothing is out of the screen or cut
  for (const [place, lang] of [["top", "ru"], ["left", "ru"], ["right", "ru"], ["left", "es"]]) {
    await h.seed("octo.lang.v1", lang);
    await p.addInitScript((v) => localStorage.setItem("octo.mod.gutters.toolbar.v1", v), place); // (kept as it is, no JSON: h.seed is not for it)
    if (phone) await p.setViewportSize({ width: 375, height: 667 }); // the narrowest phone
    await fresh();
    await led(null);
    const check = async (what) => {
      const bad = await p.evaluate(() => {
        const see = (e) => e.getClientRects().length > 0, W = innerWidth, out = [];
        for (const b of document.querySelectorAll('[data-testid="draw-aim-row"] [role="button"], [data-testid="draw-actions"] [role="button"]')) {
          if (!see(b)) continue;
          const r = b.getBoundingClientRect(), name = b.textContent.trim() || b.getAttribute("aria-label");
          if (r.left < 0 || r.right > W) out.push(`${name}: out of the screen`);
          for (const tool of document.querySelectorAll('[data-testid="draw-tools-hold"], [data-testid^="draw-tool-"]')) { const q = tool.getBoundingClientRect(), x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (see(tool) && x > 0.5 && y > 0.5) out.push(`${name}: ${Math.round(x)} px over the toolbar`); }
          for (const k of [0.06, 0.5, 0.94]) { const e = document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2); if (!b.contains(e) && !e?.contains(b)) out.push(`${name}: covered by ${e?.closest("[data-testid]")?.dataset.testid}`); }
          for (const t of b.querySelectorAll("*")) if (!t.children.length && t.textContent && t.scrollWidth > t.clientWidth + 1) out.push(`${name}: cut`);
        }
        return out;
      });
      h.expect(!bad.length, `the toolbar at the ${place} (${lang}), ${what}: ${bad.join("; ")}`);
    };
    await check("a line led");
    await tid("draw-line-end").click(); // (while a line is led, a free end pressed comes under the aim; it is picked when none is)
    await settle(p);
    const b2 = await boxOf((await ids()).pop());
    await p.mouse.click(b2.x + b2.width * 0.4, b2.y + b2.height / 2);
    await tid("draw-actions").waitFor({ timeout: 4000 });
    await check("a part picked");
    await pastDoubleTap(p);
    const b3 = await boxOf((await ids()).pop());
    await p.mouse.click(b3.x, b3.y + b3.height / 2);
    await tid("draw-go-on").waitFor({ timeout: 4000 });
    await check("a free end picked");
    h.expect(/End Cap/.test(await tid("draw-delete").innerText()), `a part is named in English in any language (${lang})`);
  }
};
