/**
 * e2e 5530 — a touch picks the very part, and it lights red (#5521, founder 30.12.2026: «когда я нажимаю на эндкапы… выбирается Gutters, а именно эндкапа не выбирается»; «каким-нибудь красным
 * морганием подсвечивался… что именно выбралось»). Every view: a downspout, an outlet, a corner, a gutter, an end with its cap — a red ring (along the gutter — a red line) round it at once, gone in a
 * second, the usual frame stays; an end: the ring is round the end, its gutter is not picked; 🗑 takes the End Cap alone, the bare end stays picked and 🗑 is off.
 */
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { enableGutters, pastDoubleTap, canvasAt } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5530";

exports.run = async (h) => {
  const p = h.page;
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
    await settle(p);
  };
  const middle = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  /** what is lit: the red shape's middle and its colour (null — nothing) */
  const lit = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="draw-pick-flash"] rect, [data-testid="draw-pick-flash"] line')].pop(); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, ink: getComputedStyle(e).stroke, tag: e.tagName }; });
  const corner = await (async () => { await load(); return p.evaluate(() => document.querySelector('[data-testid="draw-svg"] [id^="zone-corner:"]')?.id ?? document.querySelector('[data-testid="draw-svg"] [id^="zone-"]:not([id*="cap:"])').id); })();

  for (const [what, id, off] of [["downspout", `mark-${M}-d0`], ["outlet", `mark-${M}-o0`], ["corner", corner], ["gutter", `run-${M}-w1`, [0, 30]], ["end", `bar-cap:${M}-w0:0`]]) {
    await load();
    const mid = await middle(id), at = [mid[0] + (off?.[0] ?? 0), mid[1] + (off?.[1] ?? 0)];
    await canvasAt(p, ...at);
    await p.mouse.click(...at);
    await p.getByTestId("draw-pick-flash").first().waitFor({ state: "attached", timeout: 2000 });
    const s = await lit();
    h.expect(s && s.ink === "rgb(255, 0, 0)" && Math.hypot(s.x - mid[0], s.y - mid[1]) <= 3 && s.tag === (what === "gutter" ? "line" : "rect"), `${what}: red, round it (${JSON.stringify(s)}; ${mid})`);
    await h.shot(`lit-${what}`);
    await p.getByTestId("draw-pick-flash").first().waitFor({ state: "detached", timeout: 3000 });
    if (what !== "end") continue;
    // the end alone: its ring, the gutter's own look as it was; 🗑 — the End Cap, then nothing more
    if (await waitSheet(p)) { await pressEscUntilClosed(p); await sheetGone(p); }
    await pastDoubleTap(p);
    const ring = await middle("ring-end");
    h.expect(Math.hypot(ring[0] - mid[0], ring[1] - mid[1]) <= 2, `the ring is round the end (${ring} / ${mid})`);
    h.expect((await tid("draw-selected").first().innerText()).includes("End cap"), "the plate says the End Cap");
    await settle(p);
    await h.shot("end-picked");
    const el = (q) => p.evaluate(([k, x]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((e) => e.id === x && !e.deletedAt), [KEY, q]);
    await tid("draw-delete").getByRole("button").click();
    await p.waitForFunction((x) => !document.querySelector(`[data-testid="draw-svg"] [id="bar-cap:${x}-w0:0"]`), M, { timeout: 4000 });
    h.expect(!!(await el(`${M}-w0`)), "🗑 took the End Cap, not the gutter");
    h.expect(!!(await middle("ring-end")) && (await tid("draw-delete").getAttribute("aria-disabled")) === "true", "the bare end stays picked, 🗑 is off");
    await h.shot("end-bare");
  }
};
/** the end's window comes a moment after the tap (#5535) */
const waitSheet = (p) => p.locator('[aria-modal="true"]').first().waitFor({ state: "visible", timeout: 3000 }).then(() => true, () => false);
