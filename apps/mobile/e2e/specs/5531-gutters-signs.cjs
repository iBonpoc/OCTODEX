/**
 * e2e 5531 — the signs of the drawing (#5521, the founder 28.12: «сильно большой значок… получается сильно какое-то пятно»; of the mock-up — «мне очень нравится»).
 * Every view. A house with a guard, an old gutter to take off, an inside corner with a splash guard and two downspouts side by side:
 * - each thing has its own sign: the strokes to the house (#5537), the mesh, the old line with crosses, the inside and the outside corner, the splash guard;
 * - the whole house on the screen, a downspout's mark is small (≤ 12 px on the phone) and its word stands beside it; two too near to tell apart are one «2 DS», nearer — two marks;
 * - as it opens and at each step of the zoom no word lies on a word, a mark or a gutter;
 * - the small mark is still easy to hit: a tap 14 px aside picks it.
 * - #5537: over a dark roof and over a light yard the strokes to the house are seen — 3 : 1 to what is under them.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pickTool, editing } = require("../gutters.cjs");
const { photoKit } = require("../photoKit.cjs");
const { halvesPng } = require("../roofPng.cjs");
const KEY = "octo.db.v5", M = "e2e5531";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [50, 0], [50, 30], [30, 30], [30, 20], [0, 20]], attrs = [{ guardsIn: 600 }, { tearOff: true }, {}, {}, {}, {}];
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[(i + 1) % 6].map((x) => x * 12) }, attrs: attrs[i], confidence: "drawn" })),
    ...[[0, 6], [1, 15], [5, 12], [5, 13]].map(([w, at], i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${w}`, atIn: at * 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" }))];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 2, null, { timeout: 6000 });
  await editing(p); // a drawing opened is for looking (#5546)
  await settle(p);

  const count = (sel) => p.locator(`[data-testid="draw-svg"]:visible ${sel}`).count();
  /** what lies on what: the words with each other, with the marks and with the gutters (all of the walls are level or upright: their boxes are the lines) */
  const clashes = () => p.evaluate(() => {
    const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length > 0), box = (sel) => [...svg.querySelectorAll(sel)].map((e) => ({ id: e.id || e.textContent, r: e.getBoundingClientRect() })).filter(({ r }) => r.width + r.height > 0);
    const words = box("text"), rest = [...box('[id^="mark-"]'), ...box('[id^="run-"]'), ...box('[id^="splash-"]')], hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return words.flatMap((w, i) => [...words.slice(i + 1), ...rest].filter((o) => hit(w.r, { left: o.r.left - 1, right: o.r.right + 1, top: o.r.top - 1, bottom: o.r.bottom + 1 })).map((o) => `${w.id} × ${o.id}`));
  });
  for (const [sel, n, what] of [['[id^="house-"]', 6, "the strokes to the house by every gutter"], ['[id^="guard-"]', 1, "the guard's mesh"], ['[id^="old-"]', 1, "the old gutter"], ['[id^="in-c:"]', 1, "the inside corner"], ['[id^="splash-c:"]', 1, "its splash guard"], ['[id^="out-c:"]', 5, "the outside corners"]])
    h.expect((await count(sel)) === n, `${what}: ${n} (${await count(sel)})`);
  h.expect((await clashes()).length === 0, `the whole house: nothing on anything (${(await clashes()).join("; ")})`);
  const mark = await p.locator(`[id="mark-${M}-d0"]`).first().boundingBox();
  h.expect(Math.max(mark.width, mark.height) <= (h.layout.width === 390 ? 12 : 16), `a downspout's mark is small (${mark.width.toFixed(1)})`);
  if (h.layout.width === 390) h.expect(((await p.locator(`[data-testid="draw-svg"]:visible [id^="lbl-group:"]`).first().textContent()) || "").replace(/\u00a0/g, " ").trim() === "2 DS", "two downspouts a foot apart say «2 DS» together");
  await h.shot("house");

  // easy to hit: 14 px off the mark, across its gutter
  await p.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2 + 14);
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  h.expect(/D1/.test(await tid("draw-selected").first().innerText()), `a tap beside the small mark picks it (${await tid("draw-selected").first().innerText()})`);
  await p.waitForFunction((ms) => { const w = (globalThis.__t5531 ??= performance.now()); return performance.now() - w > ms; }, 700, { timeout: 4000 });
  if (h.layout.width === 390) h.expect((await tid("attr-panel").count()) === 0, "…and only picks it: «D1» beside the mark opens no window at the first tap");
  await h.shot("picked");

  // a new gutter from the handle of a picked one, the finger on the handle's far side: it starts at the corner itself (review of PR A)
  const wall = await p.locator(`[data-testid="draw-svg"]:visible [id="run-${M}-w3"]`).first().boundingBox();
  await p.mouse.click(wall.x + wall.width / 2, wall.y + wall.height * 0.35);
  await p.locator('[data-testid="draw-svg"]:visible [id^="handle-"]').first().waitFor({ timeout: 4000 });
  await p.waitForFunction((ms) => { const w = (globalThis.__u5531 ??= performance.now()); return performance.now() - w > ms; }, 700, { timeout: 4000 });
  const runsNow = () => p.evaluate(([k, m]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m && e.kind === "run" && !e.deletedAt).map((e) => ({ id: e.id, a: e.geom.a, b: e.geom.b })), [KEY, M]);
  const before = (await runsNow()).map((r) => r.id), grip = await p.locator(`[data-testid="draw-svg"]:visible [id^="handle-"] rect`).last().boundingBox();
  await pickTool(p, "line");
  const from = [grip.x + grip.width - 1, grip.y + grip.height - 1];
  await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(from[0] - 20, from[1] - 25, { steps: 4 }); await p.mouse.move(from[0] - 45, from[1] - 60, { steps: 6 }); await p.mouse.up();
  await p.waitForFunction(([k, m, n]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((e) => e.measurementId === m && e.kind === "run" && !e.deletedAt).length > n, [KEY, M, before.length], { timeout: 4000 });
  const made = (await runsNow()).find((r) => !before.includes(r.id)), corners = pts.map((q) => q.map((x) => x * 12).join());
  h.expect(!!made && [made.a, made.b].some((q) => corners.includes(q.join())), `a gutter drawn from the edge of a handle starts at the corner (${JSON.stringify(made)})`);
  await h.shot("from-handle");
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 2, null, { timeout: 6000 });
  await settle(p);

  // nearer and nearer to the two side by side: never a heap, and in the end two marks with their own words
  const at = async () => { const q = await p.locator(`[id="mark-${M}-d2"], [data-testid="draw-svg"]:visible path[id^="group:"]`).first().boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2]; };
  await p.mouse.move(...(await at()));
  for (let i = 0; i < 24 && !((await count('[id^="lbl-ds:e2e5531-d2"]')) && (await count('[id^="lbl-ds:e2e5531-d3"]'))); i++) {
    await p.keyboard.down("Control"); await p.mouse.wheel(0, -60); await p.keyboard.up("Control");
    await settle(p);
    const bad = await clashes();
    h.expect(bad.length === 0, `zoom ${i + 1}: nothing on anything (${bad.join("; ")})`);
  }
  h.expect((await count('[id^="lbl-ds:e2e5531-d2"]')) === 1 && (await count('[id^="lbl-ds:e2e5531-d3"]')) === 1 && (await count('[id^="lbl-group:"]')) === 0, "nearer, the two downspouts are told apart");
  h.expect((await count('[id^="lbl-len:"]')) > 0, "…and the gutter says its length");
  await h.shot("near");

  // #5537: the strokes to the house over a photo — the left half a dark roof, the right one a light yard; one gutter across both
  const k = photoKit(h, { name: "halves.png", mimeType: "image/png", buffer: halvesPng([52, 40, 36], [232, 226, 212]) });
  await h.go("/module/gutters/draw");
  await k.tid("draw-plan-start").waitFor({ timeout: 8000 });
  await k.pickShot();
  await k.stands();
  await k.trace([50, 120], [190, 120]); // the ruler: the first line over a photo
  await k.enter("60");
  await k.stands();
  await k.trace([50, 260], [190, 260]);
  await k.waitFor(async () => (await count('[id^="house-"]')) === 1, "the gutter over the photo has its strokes");
  await settle(p);
  const png = (await p.screenshot()).toString("base64");
  const seen = await p.evaluate(async (b64) => {
    const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
    const cv = Object.assign(document.createElement("canvas"), { width: im.width, height: im.height }), g = cv.getContext("2d"), kx = im.width / innerWidth; g.drawImage(im, 0, 0);
    const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length > 0), path = svg.querySelector('[id^="house-"]'), m = path.getScreenCTM(), n = path.getAttribute("d").match(/-?[\d.]+/g).map(Number);
    const lum = (d) => { const [r, q, b] = [0, 1, 2].map((i) => { const x = d[i] / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * q + 0.0722 * b; };
    const out = [];
    for (let i = 0; i < n.length; i += 4) {
      const mid = [(n[i] + n[i + 2]) / 2, (n[i + 1] + n[i + 3]) / 2], [x, y] = [m.a * mid[0] + m.c * mid[1] + m.e, m.b * mid[0] + m.d * mid[1] + m.f];
      const box = g.getImageData(Math.round((x - 4) * kx), Math.round((y - 3) * kx), Math.round(8 * kx), Math.round(6 * kx)).data, l = []; for (let j = 0; j < box.length; j += 4) l.push(lum(box.slice(j, j + 3)));
      out.push({ x, light: Math.max(...l), dark: Math.min(...l) });
    }
    return out.sort((a, b) => a.x - b.x);
  }, png);
  h.expect(seen.length > 6, `strokes along the whole gutter (${seen.length})`);
  const poor = seen.filter((q) => (q.light + 0.05) / (q.dark + 0.05) < 3);
  h.expect(poor.length === 0, `each stands out by 3 : 1, over the roof and over the yard (${JSON.stringify(poor)})`);
  await h.shot("photo");
};
