/**
 * e2e 3442 — the corner measured on site (spec 77 §4.1, §7; founder 02.12: «как я его могу на объекте высчитать»). Every view.
 * - «Угол по замеру»: «Как мерили» — «Отметки на стенах» first; the mark is 3 ft from the corner on each wall (L = 3′ 0″), the
 *   hint says to mark and measure between the marks; an outside corner's hint — the extension of wall A;
 * - С1: between the marks c (an inside corner) → the corner's angle 2·arcsin(c / 2L), the cut half the turn;
 * - С2: the other kind (outside, from the extension of wall A) — the same c is a turn: the angle 180° − it;
 * - С5: c = 80″ at L = 36″ → «не сходится», the angle stays;
 * - «Угломер»: 87.3 → 87.3°, the cut 46.4°.
 * Finds things by testID; waits on what it checks.
 */
const { doubleTap, canvasAt, pickAttr, winSave, enableGutters, pickTool } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what, tries = 300) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const stroke = async (a, b) => {
    await canvasAt(p, a[0], a[1]);
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const skip = async () => {
    // the length window of a new gutter: keep the drawn length
    if (await tid("quick-length").count()) {
      await tid("quick-length-apply").getByRole("button").click();
      await waitFor(async () => (await tid("quick-length").count()) === 0, "the length window closes");
    }
  };
  const angleNow = async () => Number(((await tid("corner-cut-angle").first().innerText()).match(/([\d.]+)°/) || [])[1]);
  /** c in inches: whole feet and inches, the fraction to an eighth from its menu */
  const typeC = async (inches) => {
    await tid("tri-c").locator("input").first().fill(String(Math.floor(inches / 12)));
    const e8 = Math.round((inches % 12) * 8);
    await tid("tri-c").locator("input").nth(1).fill(String(Math.floor(e8 / 8)));
    await pickAttr(p, "tri-c-frac", String((e8 % 8) * 2));
    return Math.floor(inches / 12) * 12 + e8 / 8;
  };
  const deg1 = (x) => Math.round(x * 10) / 10;
  const fromMarks = (L, c, outside) => { const a = (2 * Math.asin(c / (2 * L)) * 180) / Math.PI; return deg1(outside ? 180 - a : a); };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.4;
  const y0 = b.y + b.height * 0.25, y1 = b.y + b.height * 0.45;
  await stroke([x0, y0], [x1, y0]);
  await skip();
  const cap = await p.getByTestId("draw-svg").first().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const end = cap.sort((a, c) => c[0] - a[0])[0];
  await stroke(end, [end[0], end[1] + (y1 - y0)]);
  await skip();

  const corner = await p.getByTestId("draw-svg").first().locator('[id^="c:"]').boundingBox();
  await canvasAt(p, corner.x + corner.width / 2, corner.y + corner.height / 2);
  await doubleTap(p, corner.x + corner.width / 2, corner.y + corner.height / 2);
  await tid("corner-sheet").waitFor({ timeout: 5000 });
  await tid("corner-sec-tri").click();
  await tid("tri-way").waitFor({ timeout: 3000 });

  // «Отметки на стенах» first, 3 ft by default; the hint says what to do on site
  h.expect(/Отметки на стенах/.test(await tid("tri-way").innerText()), `«Как мерили» — «Отметки на стенах» first (${(await tid("tri-way").innerText()).replace(/\s+/g, " ")})`);
  const Lf = tid("tri-l").locator("input");
  h.expect((await Lf.first().inputValue()) === "3" && (await Lf.nth(1).inputValue()) === "0", "L = 3′ 0″ by default");
  const kind = (await tid("corner-kind").locator('[aria-checked="true"]').innerText()).trim();
  const outside = kind === "Outside";
  const hint = await tid("tri-hint").innerText();
  h.expect(outside ? /продолжении стены A/.test(hint) : /по 3 фута от угла на каждой стене/.test(hint), `the hint for ${kind} (${hint})`);
  await h.shot("marks");

  // С1 / С2: between the marks (an eighth): the angle from the marks, the outside one from the extension of wall A
  const c = await typeC(66.5);
  await tid("tri-count").getByRole("button").click();
  const want = fromMarks(36, c, outside);
  await waitFor(async () => Math.abs((await angleNow()) - want) < 0.051, `${kind}: c = ${c}″ at L = 36″ → ${want}° (${await angleNow()}°)`);
  h.expect(new RegExp(`${want}°`).test(await tid("tri-result").innerText()), `the result says ${want}°`);

  // the other kind: the hint changes; the same c is read the other way (С2 / С1)
  const kind1 = outside ? "Inside" : "Outside";
  await tid("corner-kind").getByRole("radio", { name: kind1, exact: true }).click();
  await waitFor(async () => (await tid("corner-kind").locator('[aria-checked="true"]').innerText()).trim() === kind1, `${kind1} picked`);
  await waitFor(async () => (kind1 === "Outside" ? /продолжении стены A/ : /по 3 фута от угла на каждой стене/).test(await tid("tri-hint").innerText()), `the hint follows ${kind1}`);
  await typeC(66.5);
  await tid("tri-count").getByRole("button").click();
  const want1 = fromMarks(36, c, kind1 === "Outside");
  await waitFor(async () => Math.abs((await angleNow()) - want1) < 0.051, `${kind1}: the same c → ${want1}° (${await angleNow()}°)`);

  // С5: c = 80″ at L = 36″ — no triangle, the angle stays
  const before = await angleNow();
  await typeC(80);
  await tid("tri-count").getByRole("button").click();
  await tid("tri-bad").waitFor({ timeout: 3000 });
  h.expect((await angleNow()) === before, `С5: the angle stays (${before}° → ${await angleNow()}°)`);

  // «Угломер»: as typed, to 0.1°; the cut is half the turn
  await pickAttr(p, "tri-way", "finder");
  await tid("tri-deg").waitFor({ timeout: 3000 });
  await tid("tri-deg").locator("input").first().fill("87.3");
  await tid("tri-count").getByRole("button").click();
  await waitFor(async () => (await angleNow()) === 87.3, `the angle finder: 87.3° (${await angleNow()}°)`);
  h.expect((await p.locator('[data-testid="cut-miter"]:visible').allInnerTexts()).every((x) => x.trim() === "46.4°"), "87.3°: the cut 46.4° for each piece");
  await h.shot("finder");
  await winSave(p);
};
