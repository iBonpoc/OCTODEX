/**
 * e2e 5537 — a touch picks the very part, and it lights red once (#5521, founder 30.12.2026: «когда я нажимаю на эндкапы… выбирается Gutters, а именно эндкапа не выбирается»; «каким-нибудь
 * красным морганием… что именно выбралось»; then «слишком долго моргает и красный сильно яркий цвет»). Every view: a downspout, an outlet, a corner, a gutter, an end with its cap — a thin muted red
 * outline round it at once, gone in half a second, nothing opened; an end: the ring is round the end, its gutter is not picked; 🗑 takes the End Cap alone, the bare end stays picked and 🗑 is off;
 * reduced motion — no flash, the frame at once.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pastDoubleTap, canvasAt, editing } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5537", RED = { dark: "rgb(214, 91, 85)", light: "rgb(181, 67, 62)" };

exports.run = async (h) => {
  const p = h.page;
  await p.emulateMedia({ reducedMotion: "no-preference" }); // (the runner asks for less motion)
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [36, 0], [36, 30], [0, 30]], attrs = { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.slice(0, 3).map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[i + 1].map((x) => x * 12) }, attrs: { story: 2 }, confidence: "drawn" })),
    { id: `${M}-d0`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w0`, atIn: 14 * 12 }, attrs, confidence: "drawn" },
    { id: `${M}-o0`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w2`, atIn: 14 * 12 }, attrs: { ...attrs, outletOnly: true }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const load = async () => {
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 });
    await editing(p); // a drawing opened is for looking (#5546)
    await settle(p);
  };
  const middle = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  /** every flash as it came: its middle, its ink, whether it is filled, how long it was there (kept by the page: it is gone in a third of a second) */
  const watch = () => p.evaluate(() => {
    window.__lit = [];
    new MutationObserver(() => {
      const e = [...document.querySelectorAll('[data-testid="draw-pick-flash"] rect')].pop(), last = window.__lit[window.__lit.length - 1];
      if (e && !(last && !last.gone)) { const b = e.getBoundingClientRect(), s = getComputedStyle(e); window.__lit.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, ink: s.stroke, fill: s.fill, at: performance.now() }); }
      else if (!e && last && !last.gone) last.gone = performance.now();
    }).observe(document.body, { childList: true, subtree: true });
  });
  const corner = await (async () => { await load(); return p.evaluate(() => document.querySelector('[data-testid="draw-svg"] [id^="zone-corner:"]')?.id ?? document.querySelector('[data-testid="draw-svg"] [id^="zone-"]:not([id*="cap:"])').id); })();

  for (const [what, id, off] of [["downspout", `mark-${M}-d0`], ["outlet", `mark-${M}-o0`], ["corner", corner], ["gutter", `run-${M}-w1`, [0, 30]], ["end", `bar-cap:${M}-w0:0`]]) {
    await load();
    const mid = await middle(id), at = [mid[0] + (off?.[0] ?? 0), mid[1] + (off?.[1] ?? 0)];
    await canvasAt(p, ...at);
    await watch();
    await p.mouse.click(...at);
    await p.waitForFunction(() => window.__lit[0]?.gone, null, { timeout: 4000 }).catch(() => h.expect(false, `${what}: it lit and went out`));
    const [s, ...more] = await p.evaluate(() => window.__lit);
    h.expect(more.length === 0 && s.ink === RED[h.layout.theme] && s.fill === "none" && Math.hypot(s.x - mid[0], s.y - mid[1]) <= 3, `${what}: one muted red outline round it (${JSON.stringify([s, ...more])}; ${mid})`);
    h.expect(s.gone - s.at < 1000, `${what}: short (${Math.round(s.gone - s.at)} ms)`);
    await pastDoubleTap(p);
    h.expect(!(await p.locator('[aria-modal="true"]').locator("visible=true").count()), `${what}: one tap opens nothing`);
    if (what !== "end") continue;
    // the end alone: its ring, the gutter's own look as it was; 🗑 — the End Cap, then nothing more
    const ring = await middle("ring-end");
    h.expect(Math.hypot(ring[0] - mid[0], ring[1] - mid[1]) <= 2, `the ring is round the end (${ring} / ${mid})`);
    h.expect((await tid("draw-selected").first().innerText()).includes("End cap"), "a screen reader hears the End Cap");
    await settle(p);
    await h.shot("end-picked");
    const el = (q) => p.evaluate(([k, x]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((e) => e.id === x && !e.deletedAt), [KEY, q]);
    await tid("draw-delete").getByRole("button").click();
    await p.waitForFunction((x) => !document.querySelector(`[data-testid="draw-svg"] [id="bar-cap:${x}-w0:0"]`), M, { timeout: 4000 });
    h.expect(!!(await el(`${M}-w0`)), "🗑 took the End Cap, not the gutter");
    h.expect(!!(await middle("ring-end")) && (await tid("draw-delete").getAttribute("aria-disabled")) === "true", "the bare end stays picked, 🗑 is off");
    await h.shot("end-bare");
  }

  await p.emulateMedia({ reducedMotion: "reduce" });
  await load();
  const at = await middle(`mark-${M}-d0`);
  await canvasAt(p, ...at);
  await watch();
  await p.mouse.click(...at);
  await p.locator(`[id="ring-${M}-d0"]:visible`).first().waitFor({ timeout: 3000 });
  await pastDoubleTap(p);
  h.expect((await p.evaluate(() => window.__lit.length)) === 0, "reduced motion: the frame at once, no flash");
};
