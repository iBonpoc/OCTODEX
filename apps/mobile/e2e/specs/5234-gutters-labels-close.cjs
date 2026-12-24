/**
 * e2e 5234 (#5149, the founder 24.12: «чтобы в процессе чертёж не был бы захламлён… и всё читалось нормально»). Every view, and 375 for the phone.
 * A two-storey house, one storey inside the other, 14 downspouts: «эт 1» is not written; a word stands by its own line or mark — else it is hidden,
 * and comes back when its part is tapped or the drawing is zoomed in; a downspout's length is in its mark's colour, a wall's is not; the text is
 * inside its plate. A picked downspout beside «Проверить N»: the word is whole on the screen.
 */
const { settle } = require("../settle.cjs");
const { enableGutters } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");
const KEY = "octo.db.v5", M = "e2e5234";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const low = [[0, 0], [56, 0], [56, 26], [64, 34], [64, 52], [30, 52], [30, 40], [0, 40]], up = [[8, 8], [44, 8], [44, 32], [8, 32]];
  const ds = [["0-0", 3], ["0-0", 53], ["0-1", 22], ["0-3", 3], ["0-4", 3], ["0-4", 31], ["0-6", 4], ["0-7", 4], ["1-0", 3], ["1-0", 33], ["1-1", 12], ["1-2", 4], ["1-2", 30], ["1-3", 12]];
  const all = (m, list) => [
    ...[low, up].flatMap((r, s) => r.map((a, i) => ({ id: `${m}-${s}-${i}`, measurementId: m, kind: "run", geom: { a: a.map((x) => x * 12), b: r[(i + 1) % r.length].map((x) => x * 12) }, attrs: { story: s + 1 }, confidence: "drawn" }))),
    ...list.map(([run, at], i) => ({ id: `${m}-d${i}`, measurementId: m, kind: "downspout", geom: { runId: `${m}-${run}`, atIn: at * 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" })),
  ];
  const row = (id) => ({ id, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() });
  g.measurements = [...g.measurements, row(M), row(`${M}few`)];
  g.elements = [...g.elements, ...all(M, ds), ...all(`${M}few`, ds.slice(0, 1))];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  const labels = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-"]')].filter((e) => e.getClientRects().length).map((e) => ({
    id: e.id.slice(4), text: e.textContent.replace(/\u00a0/g, " "), fill: e.querySelector("text").getAttribute("fill"),
    fits: Math.max(...[...e.querySelectorAll("text")].map((x) => x.getComputedTextLength())) <= +e.querySelector("rect").getAttribute("width"),
  })));
  const has = (id) => waited(p.waitForFunction((i) => [...document.querySelectorAll(`[id="lbl-${i}"]`)].some((e) => e.getClientRects().length), id, { timeout: 4000 }));
  const open = async (m) => { await h.go(`/module/gutters/draw?m=${m}`); await tid("draw-surface").waitFor({ timeout: 8000 }); await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 2, null, { timeout: 6000 }); };

  await open(M);
  const ls = await labels();
  h.expect(!ls.some((l) => /эт\s?1/.test(l.text)), `«эт 1» is not written (${ls.map((l) => l.text)})`);
  h.expect(ls.every((l) => l.fits), `every word is inside its plate (${ls.filter((l) => !l.fits).map((l) => l.text)})`);
  const fills = (k) => new Set(ls.filter((l) => l.id.startsWith(k)).map((l) => l.fill));
  h.expect(fills("len:").size === 1 && ![...fills("ds:")].some((f) => fills("len:").has(f)), `a downspout's length is not in the colour of a wall's (${[...fills("len:")]} / ${[...fills("ds:")]})`);
  await h.shot("two-storeys");

  // hidden for want of room: said when its part is picked (its mark, or its line past the marks)
  const parts = [...ds.map((_, i) => ({ id: `ds:${M}-d${i}`, mark: `mark-${M}-d${i}` })), ...[low, up].flatMap((r, s) => r.map((_, i) => ({ id: `len:${M}-${s}-${i}` })))];
  const box = await tid("draw-surface").first().boundingBox();
  // far out: words have no room
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const zoom = async (by, n) => { await p.keyboard.down("Control"); for (let i = 0; i < n; i++) { await p.mouse.wheel(0, by); await settle(p, { quietMs: 40, maxMs: 1000 }); } await p.keyboard.up("Control"); await settle(p); };
  let far = new Set();
  for (let i = 0; i < 8; i++) { await zoom(60, 2); far = new Set((await labels()).map((l) => l.id)); if (parts.some((x) => !far.has(x.id))) break; }
  const hidden = parts.filter((x) => !far.has(x.id));
  h.expect(hidden.length > 0, `zoomed out, some words are hidden (${parts.length - hidden.length} of ${parts.length} shown)`);
  await h.shot("far");
  // the one a finger takes for sure: farthest from the other marks
  const marks = await p.evaluate((ids) => ids.map((i) => { const b = document.getElementById(i).getBoundingClientRect(); return { i, x: b.x + b.width / 2, y: b.y + b.height / 2 }; }), parts.filter((x) => x.mark).map((x) => x.mark));
  const room = (x) => { const m = marks.find((q) => q.i === x.mark); return Math.min(...marks.filter((q) => q !== m).map((q) => Math.hypot(q.x - m.x, q.y - m.y))); };
  const gone = hidden.filter((x) => x.mark).sort((a, b) => room(b) - room(a))[0];
  h.expect(!!gone, "a downspout's length is among the hidden");
  const mk = await p.locator(`[id="${gone.mark}"]`).first().boundingBox();
  // (the first click after Ctrl + wheel may be the end of the zoom: the second one picks)
  for (let i = 0; i < 2 && !(await tid("draw-selected").count()); i++) { await p.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2); await waited(tid("draw-selected").first().waitFor({ timeout: 1500 })); }
  h.expect(await has(gone.id), `picked, it says its length (${gone.id})`);
  await h.shot("far-picked");
  await open(M);

  // zoomed in on a part, its word is there
  const seen0 = new Set((await labels()).map((l) => l.id));
  const small = parts.filter((x) => !seen0.has(x.id));
  // (nearer to a downspout on its wall: the middle of the screen may be empty)
  const spot = await p.evaluate((b) => [...document.querySelectorAll('[id^="mark-"]')].map((m) => m.getBoundingClientRect()).map((m) => ({ x: m.x + m.width / 2, y: m.y + m.height / 2 })).sort((q, r) => Math.hypot(q.x - b.x - b.width / 2, q.y - b.y - b.height / 2) - Math.hypot(r.x - b.x - b.width / 2, r.y - b.y - b.height / 2))[0], box);
  await p.mouse.move(spot.x, spot.y);
  await zoom(-60, 6);
  const near = await labels();
  h.expect(near.some((l) => l.id.startsWith("len:")), "zoomed in: the walls on the screen say their lengths");
  const lost = await p.evaluate(({ ids, b }) => ids.filter((i) => { const m = document.getElementById(`mark-${i.slice(3)}`)?.getBoundingClientRect(); return m && m.x > b.x + 60 && m.right < b.x + b.width - 60 && m.y > b.y + 140 && m.bottom < b.y + b.height - 200 && !document.getElementById(`lbl-${i}`); }), { ids: parts.filter((x) => x.mark).map((x) => x.id), b: box });
  h.expect(lost.length === 0, `zoomed in: every downspout on the screen says its length (${lost}; hidden before: ${small.map((x) => x.id)})`);
  await h.shot("near");

  // «Проверить N» beside a picked downspout
  const width = p.viewportSize().width, sizes = width === 390 ? [390, 375] : [width];
  for (const w of sizes) {
    if (w !== width) await p.setViewportSize({ width: w, height: 667 });
    await open(`${M}few`);
    await tid("draw-checks").first().waitFor({ timeout: 5000 });
    const m0 = await p.locator(`[id="mark-${M}few-d0"]`).first().boundingBox();
    await p.mouse.click(m0.x + m0.width / 2, m0.y + m0.height / 2);
    await tid("draw-selected").first().waitFor({ timeout: 5000 });
    const [a, s, t] = [await tid("draw-checks").first().boundingBox(), await tid("draw-selected").first().boundingBox(), (await tid("draw-selected").first().innerText()).trim()];
    h.expect(a.x >= 0 && a.x + a.width <= w && s.x + s.width <= a.x + 1, `${w}: «Проверить N» is whole on the screen, nothing over it (${JSON.stringify([a, s])})`);
    if (w < 700) h.expect(t.replace(/\u00a0/g, " ") === "D1 · 2×3 · эт 1", `${w}: beside it the downspout is short (${t})`);
    await h.shot(`checks-${w}`);
  }
};
