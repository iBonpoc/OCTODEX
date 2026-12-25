/**
 * A picture of a roof on the canvas of Gutters and what is drawn over it (#3557): the steps the specs 3560–3562 share.
 * `photoKit(h, shot)` — finders by testID, waits on a condition, a stroke between two points of the PICTURE (its own pixels, 240×520), the length window.
 */
const { sheetGone, canvasAt, setPick } = require("./gutters.cjs");
const { settle } = require("./settle.cjs");
const { roofPng } = require("./roofPng.cjs");
const KEY = "octo.db.v5";
const ROOF = { name: "roof.png", mimeType: "image/png", buffer: roofPng() }; // the house: (50, 90)–(190, 200)

exports.KEY = KEY;
exports.photoKit = (h, SHOT = ROOF) => {
  const p = h.page;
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
    await setPick(p, "draw-ask-size-pick", "6");
    await tid("draw-ask-start").getByRole("button").click();
    await sheetGone(p);
    await tid("draw-plan-start").waitFor({ timeout: 8000 });
  };
  /** a picture picked by `press` */
  const choose = async (press, shot = SHOT) => { const [chooser] = await Promise.all([p.waitForEvent("filechooser"), press()]); await chooser.setFiles(shot); };
  const pickShot = async () => {
    await choose(() => tid("draw-plan-start").getByRole("button").click());
    await waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the picture is on the canvas at once");
  };
  /** a point of the picture (its own pixels, 240×520) on the screen */
  const where = (x, y) => p.getByTestId("draw-plan").locator("img").first().evaluate((i, q) => {
    const el = i.parentElement.parentElement, box = el.parentElement.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
    const w = m.m14 * q[0] + m.m24 * q[1] + m.m44;
    return [box.x + (m.m11 * q[0] + m.m21 * q[1] + m.m41) / w, box.y + (m.m12 * q[0] + m.m22 * q[1] + m.m42) / w];
  }, [(x / 240) * 1000, (y / 520) * 1000]);
  const stands = async (what = "the view stands") => { let was = null; await waitFor(async () => { const w = (await where(50, 90)).join(); const ok = w === was; was = w; return ok; }, what); };
  const stroke = async (s, e) => {
    await canvasAt(p, ...s);
    await p.mouse.move(...s);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(s[0] + ((e[0] - s[0]) * i) / 12, s[1] + ((e[1] - s[1]) * i) / 12);
    await p.mouse.up();
  };
  const trace = async (a, b) => stroke(await where(...a), await where(...b));
  const win = () => tid("quick-length").waitFor({ timeout: 8000 });
  /** the window has come in (its fade over) */
  const stillWin = () => p.waitForFunction(() => { for (let e = document.querySelector('[data-testid="quick-length"]'); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false; return true; }, null, { timeout: 5000 });
  const winGone = () => tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  const enter = async (ft) => { await win(); await tid("quick-length-ft").locator("input").fill(ft); await tid("quick-length-apply").click(); await winGone(); };
  const labels = () => p.getByTestId("draw-surface").evaluate((el) => el.textContent || "");
  /** the middle of a label of the canvas */
  const label = (re) => p.getByTestId("draw-surface").evaluate((el, src) => { const n = [...el.querySelectorAll("text")].filter((x) => new RegExp(src).test(x.textContent || "")).pop(); const b = n && n.getBoundingClientRect(); return b ? [b.x + b.width / 2, b.y + b.height / 2] : null; }, re.source);
  const pressRuler = async () => { const at = await label(/Линейка/); h.expect(!!at, "the ruler says its length"); await p.mouse.click(...at); await win(); };
  /** a row of «⋯» */
  const menu = async (name) => { await tid("draw-who").getByRole("button").click(); await p.getByRole("menuitem", { name, exact: true }).click(); };
  const layers = async () => { await menu("Слои…"); await tid("draw-plan-remove").waitFor({ timeout: 5000 }); };
  return { p, tid, db, g, els, runs, len, waitFor, newCanvas, choose, pickShot, where, stands, stroke, trace, win, stillWin, winGone, enter, labels, label, pressRuler, menu, layers };
};
