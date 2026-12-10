/**
 * e2e 3319 — founder 01.12.2026 (#3319): «не красная полосочка… значения сверху просто чтобы они краснели и становились жирными;
 * мы ничего на рулетку не дорисовываем». The tape after drawing a gutter: no red line over it (nothing stroked in the red), and
 * one label under the centre — red (`tape.value` = the theme's `status.bad.text`) and bold; a pull of one mark (1/16″) gives the
 * odd sixteenth its own red label («n/16»). Every view. Finds things by testID; waits on what it checks (no pauses).
 */
const { enableGutters } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
/** `tape.value` per theme (packages/design-tokens: status.bad.text) and the old needle's red (must be gone) */
const VALUE = { dark: "rgb(240, 154, 144)", light: "rgb(154, 44, 34)" };
const NEEDLE = ["rgb(255, 69, 58)", "rgb(215, 0, 21)"];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  /** what the tape draws: the red texts (content, x against the centre, bold) and anything stroked in the old red */
  const read = () =>
    tid("quick-length-tape").evaluate((el, needle) => {
      const svg = el.querySelector("svg");
      const box = svg.getBoundingClientRect();
      const col = (n, a) => getComputedStyle(n)[a] || n.getAttribute(a);
      const texts = [...svg.querySelectorAll("text")].map((t) => {
        const r = t.getBoundingClientRect();
        return { s: t.textContent, fill: col(t, "fill"), dx: r.x + r.width / 2 - (box.x + box.width / 2), font: t.getAttribute("font-family") || getComputedStyle(t).fontFamily, l: r.left, r: r.right, t: r.top, b: r.bottom };
      });
      const red = [...svg.querySelectorAll("line,path,rect")].filter((n) => needle.includes(col(n, "stroke")) || needle.includes(col(n, "fill"))).length;
      return { texts, red, box: { l: box.left, r: box.right } };
    }, NEEDLE);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await stroke([b.x + b.width * 0.08, y], [b.x + b.width * 0.4, y]);
  await tid("quick-length-tape").waitFor({ timeout: 5000 });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="quick-length-tape"] svg text'), null, { timeout: 5000 });

  const want = VALUE[h.layout.theme];
  const check = async (when) => {
    const r = await read();
    h.expect(r.red === 0, `${when}: no red line on the tape (${r.red} shapes in the old needle's red)`);
    const red = r.texts.filter((t) => t.fill === want);
    h.expect(red.length === 1, `${when}: one red label (${want}) — got ${red.length}: ${red.map((t) => t.s).join(", ")}`);
    const t = red[0];
    h.expect(!!t && Math.abs(t.dx) <= 2, `${when}: the red label stands under the centre (off by ${t && t.dx.toFixed(1)} px)`);
    h.expect(!!t && /bold/i.test(t.font), `${when}: the red label is bold (${t && t.font})`);
    // no other label touches it (design-review #3319: «1/16» touched «⅛»)
    const touch = t ? r.texts.filter((o) => o !== t && o.l < t.r + 1 && o.r > t.l - 1 && o.t < t.b && o.b > t.t).map((o) => o.s) : [];
    h.expect(touch.length === 0, `${when}: no label touches the red «${t && t.s}»: ${touch.join(", ")}`);
    // #3916: the whole length, never cut by the tape's edges
    h.expect(!!t && t.l >= r.box.l && t.r <= r.box.r, `${when}: the red «${t && t.s}» stands inside the tape (${t && t.l.toFixed(0)}–${t && t.r.toFixed(0)} in ${r.box.l.toFixed(0)}–${r.box.r.toFixed(0)})`);
    return t ? t.s : "";
  };
  await check("on open");
  // #3918: one record of fractions in the window — the tape's marks in digits («3/8», «1/2»), never a glyph («⅜», «½»)
  const fr = (await read()).texts.map((t) => t.s);
  h.expect(!fr.some((s) => /[¼½¾⅛⅜⅝⅞]/.test(s)), `the tape's fractions are digits, no glyphs: ${fr.join(" | ")}`);
  h.expect(fr.some((s) => /^\d\/[248]$/.test(s)), `the tape writes its eighths in digits («3/8»): ${fr.join(" | ")}`);
  // С6 (#3319 v3): the focus in the feet, its number selected; no «Далее» button in the row; nothing drawn over the centre (no triangle, #3882)
  await p.waitForFunction(() => document.activeElement?.tagName === "INPUT" && !!document.activeElement.closest('[data-testid="quick-length-ft"]'), null, { timeout: 5000 }).catch(async () => { throw new Error("С6: the feet field has no focus: " + (await p.evaluate(() => document.activeElement?.outerHTML?.slice(0, 160)))); });
  const active = await p.evaluate(() => { const el = document.activeElement; const root = el && el.closest("[data-testid]"); return { id: root ? root.getAttribute("data-testid") : "", tag: el ? el.tagName : "" }; });
  h.expect(active.tag === "INPUT" && active.id === "quick-length-ft", `the feet field has the focus (${JSON.stringify(active)})`);
  h.expect((await tid("quick-length-next").count()) === 0, "no «Далее» button in the row of fields");
  const shapes = await tid("quick-length-tape").evaluate((el) => el.querySelectorAll("svg polygon").length);
  h.expect(shapes === 0, `no triangle over the centre (${shapes} polygons)`);

  await h.shot("open");

  // one mark: 1/16″ more — the centre stands on another mark, its label red; an odd sixteenth says «n/16»
  const before = await check("before the pull");
  const labels = [before];
  for (let i = 0; i < 2; i++) {
    // exactly one mark (1/16″): the key → on the tape (#3917: no arrows) — a mouse drag runs on by its speed, 1 to 5 marks by the view
    await tid("quick-length-tape").focus();
    await p.keyboard.press("ArrowRight");
    await p.waitForFunction(
      ([w, prev]) => [...document.querySelectorAll('[data-testid="quick-length-tape"] svg text')].some((t) => getComputedStyle(t).fill === w && t.textContent !== prev),
      [want, labels[labels.length - 1]],
      { timeout: 3000 },
    );
    await settle(p); // the tape glides to its mark: measure where it stops (off by 2.2 px mid-glide under load)
    labels.push(await check(`after pull ${i + 1}`));
  }
  // #3916: under the centre the WHOLE length in red in every unit (ft+in too) — an odd sixteenth ends it: «15′ 4 1/16″»
  h.expect(labels.every((s) => /^\d+′ \d+( \d+\/\d+)?″$/.test(s)), `the red label is the whole length (ft′ in″): ${labels.join(" → ")}`);
  h.expect(labels.some((s) => / \d+\/16″$/.test(s)), `an odd sixteenth under the centre ends the red length «… n/16″»: ${labels.join(" → ")}`);
  await h.shot("pulled");

  // #3916: the longest length fits the tape on every view (390 too) — 99′ 11 15/16″, and in inches
  const pick = async (name) => {
    await tid("quick-length-unit").click();
    const item = p.getByRole("menuitem", { name, exact: true });
    await item.waitFor({ timeout: 3000 });
    await item.click();
    await item.waitFor({ state: "hidden", timeout: 3000 });
  };
  for (const [f, v] of [["ft", "99"], ["in", "11"], ["frac", "15/16"]]) await tid(`quick-length-${f}`).locator("input").fill(v);
  await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="quick-length-tape"] svg text')].some((t) => getComputedStyle(t).fill === w && t.textContent === "99′ 11 15/16″"), want, { timeout: 3000 });
  await settle(p);
  h.expect((await check("99′ 11 15/16″")) === "99′ 11 15/16″", "the longest ft+in length under the centre");
  await pick("дюймы");
  await tid("quick-length-in").waitFor({ timeout: 3000 });
  await settle(p);
  const inches = await check("in inches");
  h.expect(/^1199 15\/16″$/.test(inches), `in inches the whole length in red: «${inches}»`);
  await h.shot("longest-inches");
  await pick("фут + дюйм");
  await tid("quick-length-ft").waitFor({ timeout: 3000 });

  // С7б (#3881, А): «Отменить» takes the new gutter away — «Gutter удалён · Вернуть» for 5 s; «Вернуть» puts it back
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length, KEY);
  // a length typed before the window went (crm-review №1): «Вернуть» brings the gutter back WITH it — 30′ (the inches touched by the tape stay), nothing typed is lost
  await tid("quick-length-ft").locator("input").fill("30");
  // #3929: the unit changed after typing — the typed length lives on in the new unit and «Вернуть» still brings it (not the drawn one)
  await tid("quick-length-unit").click();
  const metres = p.getByRole("menuitem", { name: "м", exact: true });
  await metres.waitFor({ timeout: 3000 });
  await metres.click();
  await metres.waitFor({ state: "hidden", timeout: 3000 });
  await tid("quick-length-m").waitFor({ timeout: 3000 });
  await tid("quick-length-cancel").getByRole("button").click();
  await tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  const undo = p.getByRole("button", { name: "Вернуть" }).locator("visible=true").first();
  await undo.waitFor({ timeout: 3000 });
  h.expect(/Gutter удалён/.test(await p.locator("body").innerText()), "the toast says «Gutter удалён»");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 0, KEY, { timeout: 5000 }).catch(async () => { throw new Error(`С7б: the gutter is still in the store (${await runs()})`); });
  await h.shot("cancelled");
  await undo.click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 1, KEY, { timeout: 5000 }).catch(async () => { throw new Error(`С7б: «Вернуть» did not bring it back (${await runs()})`); });
  h.expect((await runs()) === 1, "«Вернуть»: the gutter is back");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt && Math.floor((e.geom?.lengthIn ?? 0) / 12) === 30), KEY, { timeout: 5000 }).catch(async () => { throw new Error("С7б: «Вернуть» lost the typed 30′: " + JSON.stringify(await p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run").map((e) => [e.deletedAt || "live", e.geom?.lengthIn]), KEY))); });
};
