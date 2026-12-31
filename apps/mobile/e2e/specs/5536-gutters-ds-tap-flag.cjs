/**
 * e2e 5536 — what a touch of a part does on the drawing (#5546, the founder 30.12: «у меня пропали некоторые настройки… удалить downspout, но оставить outlet… меню какое-то
 * попропадало»; «при перетаскивании downspout появляется увеличительное стекло… это не надо»). Every view:
 * - two taps on a downspout or an outlet — its mark or its word, though the word moves as it is picked — open its window, where «Убрать downspout, оставить outlet» is; 820/1280: the column, nothing over it;
 * - a drag right after the tap is a drag: no window comes over it; the two taps press nothing in the window;
 * - a downspout or an outlet in the hand is a flag on a stick («он должен становиться флажком… на палочке»): the mark keeps its size, over the finger — its name and how far it is
 *   from both ends of its gutter; whole on the screen, by the top edge too; gone when the finger lets go;
 * - a gutter with both ends in corners: its window turns the face side, the toast's «Вернуть» puts it back.
 */
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { enableGutters, pressUndo, pastDoubleTap, canvasAt, sheetGone, editing, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5536";

exports.run = async (h) => {
  const p = h.page, wide = h.layout.width >= 820;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [36, 0], [36, 30], [0, 30]], attrs = { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.slice(0, 3).map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[i + 1].map((x) => x * 12) }, attrs: { story: 1 }, confidence: "drawn" })),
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
  await load();

  const middle = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const part = (id) => p.evaluate(([k, q]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === q && !x.deletedAt), [KEY, id]);
  const says = async (re) => { const s = tid("attr-panel").first(); await s.waitFor({ timeout: 4000 }); const t = (await s.innerText()).replace(/\s+/g, " "); h.expect(re.test(t), `the window has ${re} (${t.slice(0, 160)})`); };
  const close = async () => { if (!wide) { await pressEscUntilClosed(p); } await pastDoubleTap(p); };

  // two taps: the mark, the word
  for (const [id, re, what] of [[`mark-${M}-d0`, /оставить outlet/, "a downspout's mark"], [`lbl-ds:${M}-d0`, /оставить outlet/, "a downspout's word"], [`mark-${M}-o0`, /Поставить downspout/, "an outlet's mark"], [`lbl-out:${M}-o0`, /Поставить downspout/, "an outlet's word"]]) {
    await load(); // nothing is picked
    const at = await middle(id);
    await canvasAt(p, ...at);
    // one tap picks: no window, and the part and its word stand where they stood; two — the window (#5521)
    const word = (id.startsWith("lbl-") ? id : id.replace("mark-", id.endsWith("o0") ? "lbl-out:" : "lbl-ds:")), rows = () => p.evaluate((q) => { const e = [...document.querySelectorAll(`[data-testid="draw-svg"] [id="${q}"] text`)].find((x) => x.getClientRects().length && /^[DO]\d/.test(x.textContent)); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, word), was = await rows();
    await p.mouse.click(...at);
    await tid("draw-selected").first().waitFor({ timeout: 4000 });
    await pastDoubleTap(p);
    if (!wide) h.expect((await tid("attr-panel").count()) === 0, `${what}: one tap opens nothing`);
    const now = await rows();
    h.expect(Math.hypot(now[0] - was[0], now[1] - was[1]) < 2, `${what}: its word stands where it stood (${was} → ${now})`);
    await p.mouse.click(...at);
    await p.mouse.click(...at);
    await says(re);
    if (wide) h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, `${what}: the column beside the canvas, nothing over it`);
    await settle(p);
    await h.shot(`tap-${id.split("-")[0]}-${id.slice(-2)}`);
    await close();
  }

  // two taps: once, and nothing in the window is pressed by them
  await load();
  { const at = await middle(`lbl-out:${M}-o0`); await canvasAt(p, ...at); await p.mouse.click(...at); await p.mouse.click(...at); }
  await says(/Поставить downspout/);
  await settle(p);
  h.expect((await part(`${M}-o0`)).attrs.outletOnly === true && (await tid("toast").count()) === 0, "two taps on «O1» open its window — no downspout is put by them");
  await close();

  // a drag right after the tap: a drag
  await load();
  { const at = await middle(`mark-${M}-d0`), was = (await part(`${M}-d0`)).geom.atIn;
    await canvasAt(p, ...at);
    await p.mouse.click(...at);
    await p.mouse.move(...at); await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(at[0] + i * 6, at[1]);
    await p.mouse.up();
    await tid("toast").first().waitFor({ timeout: 4000 });
    h.expect(/D1 сдвинут/.test(await tid("toast").first().innerText()), "it went with the finger");
    await pastDoubleTap(p); await settle(p);
    if (!wide) h.expect((await tid("attr-panel").count()) === 0, "no window came over the drag");
    await p.waitForFunction(([k, q, v]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === q).geom.atIn !== v, [KEY, `${M}-d0`, was], { timeout: 5000 });
  }

  // in the hand: the flag
  const box = (l) => l.first().evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; });
  const inHand = async (id, name, dx, dy, shot) => {
    const at = await middle(`mark-${M}-${id}`), size = (await box(p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-${id}"]`))).w;
    await canvasAt(p, ...at);
    await p.mouse.move(...at); await p.mouse.down();
    await tid("draw-ds-flag").waitFor({ timeout: 4000 }); // held — before any move
    for (let i = 1; i <= 8; i++) await p.mouse.move(at[0] + (dx * i) / 8, at[1] + (dy * i) / 8);
    await settle(p);
    const f = p.locator('[data-testid^="draw-ds-flag-"]:visible'), b = await box(f), says = (await f.first().innerText()).split(/\n+/), finger = [at[0] + dx, at[1] + dy];
    h.expect(says[0] === name, `the flag says ${name}: ${says}`);
    const feet = says.slice(1).map((x) => { const m = x.match(/(?:(\d+)′)?\s*(?:(\d+)″)?/g).join(" "); return (Number((m.match(/(\d+)′/) || [])[1]) || 0) * 12 + (Number((m.match(/(\d+)″/) || [])[1]) || 0); });
    h.expect(feet.length === 2 && feet[0] + feet[1] === 36 * 12, `both ends, together 36′: ${says}`);
    const now = (await box(p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-${id}"]`))).w;
    h.expect(Math.abs(now - size) < 1, `the mark is as big as it was: ${size} → ${now}`);
    const top = (await box(tid("draw-who"))).b;
    h.expect(b.x >= 0 && b.r <= h.layout.width && b.y >= top - 1, `the flag is whole on the screen, under the header: ${JSON.stringify(b)}`);
    h.expect(!(b.x < finger[0] + 22 && b.r > finger[0] - 22 && b.y < finger[1] + 22 && b.b > finger[1] - 22), `the finger is not on it: ${JSON.stringify(b)} at ${finger}`);
    h.expect((await p.getByTestId("draw-loupe").count()) === 0, "no loupe");
    await h.shot(shot);
    await p.mouse.up();
    await tid("draw-ds-flag").waitFor({ state: "detached", timeout: 4000 });
    await tid("toast").first().waitFor({ timeout: 4000 });
    return b;
  };
  await load();
  const upper = await inHand("d0", "D1", 40, 6, "flag");
  h.expect(upper.b < (await middle(`mark-${M}-d0`))[1], "it stands over the mark");
  await load();
  await inHand("o0", "O1", -30, 6, "flag-outlet");
  // by the top edge: the drawing is moved up under the header
  await load();
  { const at = await middle(`mark-${M}-d0`), low = (await box(tid("draw-who"))).b, up = at[1] - low - 70, x = at[0] + 30, y = at[1] - 60; // inside the house: under it, on a wide screen, the plate stands (#5559)
    await pickTool(p, "view"); // an empty place draws with «Gutter», moves the drawing here
    await canvasAt(p, x, y);
    await p.mouse.move(x, y); await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(x, y - (up * i) / 10);
    await p.mouse.up(); await editing(p); await settle(p); }
  await inHand("d0", "D1", 20, 4, "flag-top");

  // the face side of a gutter with both ends in corners
  await load();
  /** the strokes to the house stand left (-1) or right (1) of the gutter */
  const houseAt = async () => Math.sign((await middle(`house-${M}-w1`))[0] - (await middle(`run-${M}-w1`))[0]);
  const house = async (side) => { for (let i = 0; i < 40 && (await houseAt()) !== side; i++) await settle(p, { quietMs: 100, maxMs: 400 }); return (await houseAt()) === side; };
  { const [x, y] = await middle(`run-${M}-w1`); await canvasAt(p, x, y + 30); await p.mouse.click(x, y + 30); }
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  if (!wide) { await pastDoubleTap(p); const [x, y] = await middle(`run-${M}-w1`); await p.mouse.click(x, y + 30); await p.mouse.click(x, y + 30); }
  await says(/Повернуть лицевую сторону/);
  await tid("attr-face-flip").scrollIntoViewIfNeeded();
  await settle(p);
  await h.shot("gutter-face");
  const face0 = await houseAt();
  await tid("attr-face-flip").click();
  await sheetGone(p);
  await tid("toast").first().waitFor({ timeout: 4000 });
  h.expect(/Лицевая сторона повёрнута/.test(await tid("toast").first().innerText()), "the toast says it");
  h.expect(await house(-face0), "the house is on the other side");
  await h.shot("face-turned");
  await pressUndo(p, "Лицевая сторона");
  h.expect(await house(face0), "«Вернуть»: as it was");
};
