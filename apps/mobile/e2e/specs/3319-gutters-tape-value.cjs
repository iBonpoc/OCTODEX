/**
 * e2e 3319 — founder 01.12.2026 (#3319): «не красная полосочка… значения сверху просто чтобы они краснели и становились жирными;
 * мы ничего на рулетку не дорисовываем». The tape after drawing a gutter: no red line over it (nothing stroked in the red), and
 * one label under the centre — red (`tape.value` = the theme's `status.bad.text`) and bold; a pull of one mark (1/16″) gives the
 * odd sixteenth its own red label («n/16»). Every view. Finds things by testID; waits on what it checks (no pauses).
 */
const { enableGutters } = require("../gutters.cjs");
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
      return { texts, red };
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
    return t ? t.s : "";
  };
  await check("on open");
  await h.shot("open");

  // one mark (16 px) to the left: 1/16″ more — the centre stands on another mark, its label red; an odd sixteenth says «n/16»
  const tb = await tid("quick-length-tape").boundingBox();
  const cx = tb.x + tb.width / 2, cy = tb.y + tb.height / 2;
  const before = await check("before the pull");
  const labels = [before];
  for (let i = 0; i < 2; i++) {
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    for (let j = 1; j <= 4; j++) await p.mouse.move(cx - 4 * j, cy);
    await p.mouse.up();
    await p.waitForFunction(
      ([w, prev]) => [...document.querySelectorAll('[data-testid="quick-length-tape"] svg text')].some((t) => getComputedStyle(t).fill === w && t.textContent !== prev),
      [want, labels[labels.length - 1]],
      { timeout: 3000 },
    );
    labels.push(await check(`after pull ${i + 1}`));
  }
  h.expect(labels.some((s) => /^\d+\/16$/.test(s)), `an odd sixteenth under the centre gets its own red «n/16»: ${labels.join(" → ")}`);
  await h.shot("pulled");
};
