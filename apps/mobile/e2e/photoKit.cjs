/**
 * A picture of a roof on the canvas of Gutters and what is drawn over it (#3557): the steps the specs 3560–3562 share.
 * `photoKit(h, shot)` — finders by testID, waits on a condition, a stroke between two points of the PICTURE (its own pixels, 240×520), the length window.
 */
const { heldFor, sheetGone, canvasAt, pickAttr, photoPlate } = require("./gutters.cjs");
const { settle } = require("./settle.cjs");
const { roofPng } = require("./roofPng.cjs");
const KEY = "octo.db.v5";
const ROOF = { name: "roof.png", mimeType: "image/png", buffer: roofPng() }; // the house: (50, 90)–(190, 200)

exports.KEY = KEY;
exports.photoKit = (h, SHOT = ROOF) => {
  const p = h.page;
  let cdpOf = null;
  let pic = { x: 0, y: 0, w: SHOT.px?.[0] ?? 240, h: SHOT.px?.[1] ?? 520 };
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const g = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  const els = async () => (await g()).elements.filter((e) => !e.deletedAt);
  const runs = async (mid) => (await els()).filter((e) => e.kind === "run" && (!mid || e.measurementId === mid));
  const len = (e) => e.geom.lengthIn ?? Math.hypot(e.geom.b[0] - e.geom.a[0], e.geom.b[1] - e.geom.a[1]);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const newCanvas = async () => {
    await tid("draw-ask").waitFor({ timeout: 8000 });
    for (const [id, key] of [["profile", "k"], ["size", "6"], ["color", "white"], ["ds-kind", "rectPlain"], ["ds-size", "2x3"], ["ds-color", "@run"]]) await pickAttr(p, `open-${id}`, key);
    await tid("draw-ask-start").getByRole("button").click();
    await sheetGone(p);
    await tid("draw-plan-start").waitFor({ timeout: 8000 });
  };
  /** a picture picked by `press` */
  const choose = async (press, shot = SHOT) => { const [chooser] = await Promise.all([p.waitForEvent("filechooser"), press()]); await chooser.setFiles(shot); };
  /** the crop: `pull` — how far each part goes, px of the screen ({ b: [0, -100] }); then «Готово». What is left of the picture is what `where` counts from */
  const crop = async (pull = {}) => {
    await tid("photo-crop-frame").waitFor({ timeout: 8000 });
    const whole = await tid("photo-crop-photo").boundingBox();
    for (const [part, [dx, dy]] of Object.entries(pull)) {
      const b = await tid(`photo-crop-${part}`).boundingBox();
      await finger([b.x + b.width / 2, b.y + b.height / 2], [b.x + b.width / 2 + dx, b.y + b.height / 2 + dy]);
    }
    // the last step of the pull is drawn a frame later: read the frame once it has stood still for a few
    await p.waitForFunction(() => { const b = document.querySelector('[data-testid="photo-crop-frame"]').getBoundingClientRect(), k = [b.x, b.y, b.width, b.height].join(); const w = (window.__crop = window.__crop?.k === k ? { k, n: window.__crop.n + 1 } : { k, n: 0 }); return w.n >= 6; }, null, { timeout: 5000 });
    const f = await tid("photo-crop-frame").boundingBox();
    const [W, H] = SHOT.px ?? [240, 520];
    pic = { x: ((f.x - whole.x) / whole.width) * W, y: ((f.y - whole.y) / whole.height) * H, w: (f.width / whole.width) * W, h: (f.height / whole.height) * H };
    await tid("photo-crop-done").getByRole("button").click();
    await tid("photo-crop").waitFor({ state: "detached", timeout: 15000 });
    return pic;
  };
  const pickShot = async (pull) => {
    await choose(() => tid("draw-plan-start").getByRole("button").click());
    await crop(pull);
    await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is on the canvas at once");
  };
  /** «⋯ → Фото под чертежом → Заменить» (#5523), the crop as it is */
  const otherPhoto = async () => { await choose(() => photoPlate(p, "Заменить")); await crop(); };
  /** a point of the picture (its own pixels, 240×520) on the screen */
  const where = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, box = el.parentElement.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44;
    return [box.x + (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w, box.y + (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w];
  }, [((x - pic.x) / pic.w) * 1000, ((y - pic.y) / pic.h) * 1000]);
  const stands = async (what = "the view stands") => { let was = null; await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === was; was = w; return ok; }, what); };
  const stroke = async (s, e) => {
    await canvasAt(p, ...s);
    await p.mouse.move(...s);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(s[0] + ((e[0] - s[0]) * i) / 12, s[1] + ((e[1] - s[1]) * i) / 12);
    await p.mouse.up();
  };
  /** a finger: down at `s`, to `e` if there is one, `during` — what is looked at while it is still down */
  const finger = async (s, e, during, /** stands first, ms: a finger draws only then (#5707) */ stand = 0) => {
    const cdp = (cdpOf ??= await p.context().newCDPSession(p));
    const send = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1 }] : [] });
    await send("touchStart", s);
    if (stand) await heldFor(p, stand);
    if (e) for (let i = 1; i <= 14; i++) await send("touchMove", [s[0] + ((e[0] - s[0]) * i) / 14, s[1] + ((e[1] - s[1]) * i) / 14]);
    if (during) await during();
    await send("touchEnd");
  };
  /** a point of the picture under the aim that stands (#5523): the photo is moved by a mouse, a little at a time */
  const bring = async (x, y) => {
    const sight = p.locator('[data-testid="draw-aim"]:visible [data-testid="draw-sight"], [data-testid="draw-ruler-aim"]:visible [data-testid="draw-sight"]').first();
    for (let i = 0; i < 14; i++) {
      const b = await sight.boundingBox(), s = [b.x + b.width / 2, b.y + b.height / 2], w = await where(x, y), d = [s[0] - w[0], s[1] - w[1]], n = Math.hypot(...d), lim = (v) => Math.max(-110, Math.min(110, v));
      if (n < 1.5) return;
      const c = await p.getByTestId("draw-canvas").locator("visible=true").first().boundingBox(), from = [c.x + c.width / 2, c.y + c.height * 0.5];
      // (a pull this short is a tap: the photo goes aside first, then all the way back)
      const go = n < 20 ? [d[0] + 40, d[1] + 40] : [lim(d[0]), lim(d[1])];
      await p.mouse.move(...from);
      await p.mouse.down();
      for (let k = 1; k <= 12; k++) await p.mouse.move(from[0] + (go[0] * k) / 12, from[1] + (go[1] * k) / 12);
      await p.mouse.up();
      await settle(p);
    }
    throw new Error(`the point ${x}, ${y} of the picture does not come under the aim`);
  };
  /** the ruler's two points: each brought under the aim, the button puts it */
  const rule = async (a, b) => {
    if (await tid("draw-point-back").count()) { await tid("draw-point-back").click(); await settle(p); } // «Отмена» of the length left the first point
    for (const q of [a, b]) { await bring(...q); await tid("draw-point").first().click(); await settle(p); }
  };
  const waits = async () => (await p.locator('[data-testid="draw-ruler-aim"]:visible').count()) > 0;
  /** a line from one point of the picture to the other: over a photo that waits — its ruler, by the aim; then a wall, by the finger */
  const trace = async (a, b) => ((await waits()) ? rule(a, b) : stroke(await where(...a), await where(...b)));
  const win = () => tid("quick-length").waitFor({ timeout: 8000 });
  /** the window has come in (its fade over) */
  const stillWin = () => p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="quick-length"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  const winGone = () => tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  const enter = async (ft) => { await win(); await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await winGone(); };
  const labels = () => p.getByTestId("draw-surface").evaluate((el) => el.textContent || "");
  /** the middle of a label of the canvas */
  /** the gutters' words on the canvas and where the one of `id` is */
  const lens = () => p.getByTestId("draw-surface").evaluate((el) => [...el.querySelectorAll('[id^="lbl-len:"]')].map((n) => { const b = n.getBoundingClientRect(); return { id: n.id.slice(8), at: [b.x + b.width / 2, b.y + b.height / 2] }; }));
  const lenAt = async (id) => (await lens()).find((l) => l.id === id)?.at;
  const label = (re) => p.getByTestId("draw-surface").evaluate((el, src) => { const n = [...el.querySelectorAll("text")].filter((x) => new RegExp(src).test(x.textContent || "")).pop(); const b = n && n.getBoundingClientRect(); return b ? [b.x + b.width / 2, b.y + b.height / 2] : null; }, re.source);
  const pressRuler = async () => { const at = await label(/Линейка/); h.expect(!!at, "the ruler says its length"); await p.mouse.click(...at); await win(); };
  /** a row of «⋯» */
  const menu = async (name) => { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name, exact: true }).click(); };
  const layers = async () => { await menu("Слои…"); await tid("draw-plan-show").waitFor({ timeout: 5000 }); };
  return { p, tid, db, g, els, runs, len, waitFor, newCanvas, choose, crop, pickShot, otherPhoto, where, stands, stroke, finger, bring, rule, waits, trace, win, stillWin, winGone, enter, labels, lens, lenAt, label, pressRuler, menu, layers };
};
