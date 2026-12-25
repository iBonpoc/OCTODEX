/**
 * e2e 4161 — the compass turns the drawing round (#4161, founder 10.12: «кнопка, которая выравнивает север, юг, запад, восток… я на неё
 * нажимал, и оно постоянно чертеж крутило по кругу»; spec 33-gutters-windows «Компас крутит чертёж» С4). Every view.
 * - the compass stands as soon as there is a line, north on top;
 * - each press — the next side counter-clockwise: the toast and the button's name say «восток», «юг», «запад», then «север» again;
 * - after each press the whole drawing is on the canvas — its marks and its labels (lengths, «AAA», degrees) inside the canvas, under the
 *   header (both reviewers 11.12: the labels beside an upright gutter were cut by the edge);
 * - one toast for the series of presses, not a stack (both reviewers 11.12);
 * - the compass's corner kept as the header is: no line within 48 px left of it or below it, no label or mark within 16 px (#4244);
 * - the turn is the view's only: the stored drawing is the same.
 * Finds things by testID; waits on what it checks.
 */
const { settle } = require("../settle.cjs");
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  const runs = () => p.evaluate((k) => JSON.stringify(((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").map((e) => e.geom || e.attrs)), KEY);
  // #4210: the name is the action («Повернуть чертёж»), the side on top is its value (`aria-valuetext` on the web)
  const label = async () => { const bt = tid("draw-north").getByRole("button"); return `${(await bt.getAttribute("aria-label")) || ""} · ${(await bt.getAttribute("aria-valuetext")) || ""}`; };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-north").count()) === 0, "an empty canvas: nothing to turn, no compass");
  const b = await p.getByTestId("draw-surface").boundingBox();
  // an L: a long gutter across the top, a short one down
  const A = [b.x + b.width * 0.12, b.y + b.height * 0.3], B = [b.x + b.width * 0.85, b.y + b.height * 0.3], C = [b.x + b.width * 0.85, b.y + b.height * 0.5];
  await stroke(A, B);
  await stroke(B, C);
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.75);
  await tid("draw-north").waitFor({ timeout: 5000 });
  await settle(p); // the canvas has measured the compass's corner (its fit keeps clear of it)
  h.expect(/север/.test(await label()), `a line drawn: the compass stands, north on top («${await label()}»)`);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").length === 2, KEY, { timeout: 8000 });
  const stored = await runs();

  /** the canvas's turned layer (as e2e 4108): its angle, degrees */
  const layerDeg = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="draw-canvas"] > div')].find((x) => x.getClientRects().length > 0); const t = e ? getComputedStyle(e).transform : "none"; if (!t || t === "none") return 0; const m = new DOMMatrix(t); return (Math.atan2(m.b, m.a) * 180) / Math.PI; });
  const want = { восток: -90, юг: 180, запад: 90, север: 0 };
  for (const side of ["восток", "юг", "запад", "север"]) {
    await tid("draw-north").getByRole("button").click();
    await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.getClientRects().length > 0 && (e.textContent || "").includes(`Сверху: ${w}`)), side, { timeout: 5000 })
      .catch(() => h.expect(false, `the toast says «Сверху: ${side}»`));
    await p.waitForFunction((w) => { const e = [...document.querySelectorAll('[data-testid="draw-north"] [role="button"]')].find((x) => x.getClientRects().length > 0); return !!e && (e.getAttribute("aria-valuetext") || "").includes(w); }, side, { timeout: 5000 })
      .catch(async () => h.expect(false, `the button's value says ${side} on top («${await label()}»)`));
    // the turn has come (motion.durBase): the layer stands at the side's angle; then every mark of the drawing is on the canvas
    let at = null;
    for (let i = 0; i < 50; i++) { at = await layerDeg(); const d = Math.abs((((at - want[side]) % 360) + 540) % 360 - 180); if (d < 0.02) break; /* the end of the turn: half a degree short of it a line far from the middle stands 4 px off its place */ await p.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => r(true)))); }
    h.expect(Math.abs((((at - want[side]) % 360) + 540) % 360 - 180) < 0.5, `${side} on top: the canvas turned to ${want[side]}° (${at?.toFixed(1)}°)`);
    const out = await p.evaluate(() => {
      // the canvas itself (not its turned layer `draw-surface`: a turned box is bigger than the screen)
      const box = [...document.querySelectorAll('[data-testid="draw-canvas"]')].find((e) => e.getClientRects().length > 0).getBoundingClientRect();
      const head = [...document.querySelectorAll('[data-testid="draw-back"]')].find((e) => e.getClientRects().length > 0)?.getBoundingClientRect();
      const top = head ? head.bottom : box.top;
      return [...document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"], [data-testid="draw-svg"] [id^="cap-"], [data-testid="draw-svg"] [id^="lbl-"]')]
        .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
        .filter((r) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < top - 1 || r.bottom > box.bottom + 1).length;
    });
    h.expect(out === 0, `${side} on top: the whole drawing is on the canvas, labels too (${out} out)`);
    // #4246: the labels are laid out on the screen the turned canvas shows — none hides by the edge with room for it: both lengths
    const shown = await p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-"]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.id.replace(/^lbl-/, "").split(":")[0]).sort().join(","));
    const n = (k) => shown.split(",").filter((x) => x === k).length;
    h.expect(n("len") === 2 && n("corner") === 0, `${side} on top: both lengths are written; the right angle nobody holds is not (#5149) (${shown})`);
    // #4248: every length outside from the house (on its face line's side, DS §3.4) even by the edge; a downspout's word by its mark across
    // the gutter (outside first, taken — the other side), not past the end. The L is upright or level at every side: the thin side of a line's box is across it
    const wrong = await p.evaluate(() => {
      const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length > 0);
      const area = [...document.querySelectorAll('[data-testid="draw-canvas"]')].find((e) => e.getClientRects().length > 0).getBoundingClientRect();
      const mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
      const lines = [...svg.querySelectorAll("line:not([id])")].map((e) => e.getBoundingClientRect());
      const bad = [];
      for (const f of svg.querySelectorAll('[id^="face-"]')) {
        const id = f.id.slice(5), fr = f.getBoundingClientRect(), up = fr.height > fr.width, i = up ? 0 : 1, fm = mid(fr);
        const run = lines.filter((r) => (up ? r.height > r.width : r.width >= r.height)).sort((a, b) => Math.hypot(mid(a)[0] - fm[0], mid(a)[1] - fm[1]) - Math.hypot(mid(b)[0] - fm[0], mid(b)[1] - fm[1]))[0];
        if (!run) { bad.push(`no line of ${id}`); continue; }
        const outside = (el) => { const c = mid(el.getBoundingClientRect()); return Math.abs(c[i] - fm[i]) < Math.abs(c[i] - mid(run)[i]); };
        const len = svg.querySelector(`[id="lbl-len:${id}"]`);
        // (#5346: a numbered length, «№ 2 · 36′», goes to the house side where the edge leaves it no room outside)
        const lr = len?.getBoundingClientRect(), left = lr && (up ? (fm[0] < mid(run)[0] ? run.left - area.left : area.right - run.right) : Infinity);
        if (len && !outside(len) && !(/\d\D+\d+′/.test(len.textContent || "") && left < lr.width + 16)) bad.push(`len:${id} on the house side`);
        for (const m of svg.querySelectorAll('[id^="mark-"]')) {
          const mr = m.getBoundingClientRect(), mm = mid(mr);
          if (Math.abs(mm[i] - mid(run)[i]) > 4) continue; // a mark of another gutter
          const w = svg.querySelector(`[id="lbl-ds:${m.id.slice(5)}"]`);
          if (!w) continue;
          const wm = mid(w.getBoundingClientRect());
          // across its gutter by its mark (outside first; taken — the other side, DS §3.4), never slid along it past the end
          if (Math.abs(wm[1 - i] - mm[1 - i]) > 2) bad.push(`ds:${m.id.slice(5)} not beside its mark`);
        }
      }
      return bad.join("; ");
    });
    h.expect(wrong === "", `${side} on top: the lengths outside, the downspouts' words beside their marks (${wrong})`);
    // #4244: the compass's corner is kept as the header is — the lines 48 px off it (a cover's 16 and the labels' room 32); a label, a
    // downspout's mark, an end's cap (they stand out of the line's points, as under the header) — 16 px
    const under = await p.evaluate(() => {
      const n = [...document.querySelectorAll('[data-testid="draw-north"]')].find((e) => e.getClientRects().length > 0)?.getBoundingClientRect();
      if (!n) return "no compass";
      const near = (sel, g) => [...document.querySelectorAll(sel)].map((e) => ({ id: e.id || e.tagName, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 || r.height > 0)
        .filter(({ r }) => r.right >= n.left - g && r.top <= n.bottom + g).map(({ id, r }) => `${id} ${[r.left, r.top, r.right, r.bottom].map(Math.round)} by ${Math.round(n.left)},${Math.round(n.bottom)}`);
      const svg = '[data-testid="draw-svg"]';
      return [...near(`${svg} line:not([id^=halo])`, 48), ...near(`${svg} [id^="mark-"], ${svg} [id^="cap-"], ${svg} [id^="lbl-"]`, 16)].join("; ");
    });
    h.expect(under === "", `${side} on top: nothing of the drawing under the compass (${under})`);
    const toasts = await p.evaluate(() => [...document.querySelectorAll('[data-testid="toast"]')].filter((e) => e.getClientRects().length > 0 && /Сверху:/.test(e.textContent || "")).length);
    h.expect(toasts === 1, `${side} on top: one toast «Сверху: …», not a stack (${toasts})`);
    await h.shot(`top-${side === "восток" ? "e" : side === "юг" ? "s" : side === "запад" ? "w" : "n"}`);
  }
  h.expect((await runs()) === stored, "the turn is the view's only: the stored gutters are the same");
};
