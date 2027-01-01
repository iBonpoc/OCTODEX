const { pressEscUntilClosed } = require("./sheet.cjs");
const { settle, appReady } = require("./settle.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("./docView.cjs");
/** the Gutters module's own page (#3314): its status and «Подключить» are only there */
const MODULE_PAGE = "/company/modules/gutters";
// Gutters canvas: right after a gutter is drawn the «Длина желоба» sheet opens (feet focused, the drawn length in the
// fields). Tests that do not check the length press «Применить» — the drawn length stays («Отменить» takes the gutter away).
/** a downspout's mark on the canvas (#4157): a square or a disc by its kind — no longer a <circle>; the painter names it `mark-<id>` */
const DS_MARK = '[id^="mark-"]';

async function skipLength(p) {
  const skip = p.getByTestId("quick-length-apply").locator("visible=true").first();
  try {
    await skip.waitFor({ timeout: 2000 });
  } catch {
    return; // nothing was drawn (a stroke too short, a corner drag, read-only)
  }
  await skip.click();
  await p.getByTestId("quick-length").locator("visible=true").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await sheetGone(p);
}

// the sheet's own layer (the modal over the screen) is gone too — not only what was in it (GitHub 09.11: a stroke right
// after a sheet closed landed on the leaving sheet)
async function sheetGone(p) {
  await p.waitForFunction(() => ![...document.querySelectorAll('[aria-modal="true"]')].some((e) => e.getBoundingClientRect().height > 0), null, { timeout: 5000 }).catch(() => {});
}

// A downspout just put opens its menu by itself (founder 09.11): on the phone a sheet over the canvas — tests that go on
// drawing close it (the panel beside the canvas on 820/1280 does not cover it).
async function closeDsMenu(p) {
  const panel = p.getByTestId("attr-panel").locator("visible=true").first();
  try {
    await panel.waitFor({ timeout: 2000 });
  } catch {
    return;
  }
  if ((p.viewportSize()?.width ?? 0) > 390) return;
  // the window's own «Сохранить» (DS §7.3, #2412 PR3): what was picked in it stays; nothing picked — «Сохранить» is dimmed (#3830 п.2)
  // and «Закрыть» closes it without asking
  const save = p.getByTestId("attr-win-save").locator("visible=true").first().getByRole("button");
  const off = (await save.getAttribute("aria-disabled", { timeout: 5000 })) === "true";
  await (off ? p.getByTestId("attr-win-close").locator("visible=true").first().getByRole("button") : save).click();
  await panel.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await sheetGone(p);
}

// A sheet just closed may still lie over the canvas for a moment (slow machines, GitHub 09.11: a drag or a tap right
// after it landed on the leaving sheet). Waits until the point (page px) is the canvas itself — what the next tap needs.
async function canvasAt(p, x, y, timeout = 5000) {
  try {
    await p.waitForFunction(
      ([px, py]) => {
        const el = document.elementFromPoint(px, py);
        return !!el && !!el.closest('[data-testid="draw-surface"]');
      },
      [x, y],
      { timeout },
    );
  } catch (e) {
    // say WHAT lies there (#1382: «Timeout 5000ms exceeded» named nothing): the layers at the point and the window
    const at = await p.evaluate(([px, py]) => [...document.elementsFromPoint(px, py)].slice(0, 5).map((q) => `${q.getAttribute("data-testid") || q.tagName}/${q.closest("[data-testid]")?.getAttribute("data-testid") || "-"}`), [x, y]).catch(() => ["?"]);
    throw new Error(`canvasAt: the canvas is not at (${Math.round(x)}, ${Math.round(y)}) after ${timeout} ms; there: ${at.join(" ; ")}; window ${JSON.stringify(p.viewportSize())}`);
  }
}


/** an element where it stays: the same box twice in a row */
async function stands(el) {
  let box = null;
  for (let i = 0; i < 40; i++) {
    const now = await el.boundingBox();
    if (now && box && now.x === box.x && now.y === box.y && now.width === box.width && now.height === box.height) return;
    box = now;
    await el.page().waitForTimeout(100);
  }
}

// «Готово» (#698): the drawing saved → «Просмотр замера»; waits until the review is up AND has stopped sliding in — the
// next press on it (a «Сделать смету», a «PDF», «Править чертёж») is cancelled while it moves (167, 152, 222; CHECKS §9 п.11)
// #4677, #4787: with an estimate to make / update / open, the header's main button is the estimate's and there is no «Готово»: the review opens by
// the plate's figures (`done()`: the drawing is written first, `from=draw`). A drawing with no downspout yet has no such plate (it is the downspout
// tool, #4819) — the review is then opened by its address, as the list of measurements does
// #4793 (director 20.12): on the phone the plate of a PICKED gutter / downspout opens its window, not the review — a tap on an empty
// place of the canvas puts the pick down first (the plate then shows the totals and opens «Просмотр замера»; with no downspout yet it is
// the downspout tool). On 820/1280 the plate of a picked one is no button (its column is the window). Nothing picked — nothing done
async function unpick(p) {
  const picked = await p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.getClientRects().length > 0));
  if (!picked) return;
  const at = await p.evaluate(() => {
    const s = [...document.querySelectorAll('[data-testid="draw-surface"]')].find((e) => e.getClientRects().length > 0);
    if (!s) return null;
    const b = s.getBoundingClientRect();
    const busy = [...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"], [data-testid="draw-svg"] [id^="mark-"], [data-testid="draw-svg"] [id^="c:"]')].map((e) => e.getBoundingClientRect());
    for (let fy = 0.3; fy <= 0.8; fy += 0.05)
      for (let fx = 0.1; fx <= 0.9; fx += 0.1) {
        const x = b.x + b.width * fx, y = b.y + b.height * fy;
        const el = document.elementFromPoint(x, y);
        if (!el || !el.closest('[data-testid="draw-surface"]')) continue;
        if (busy.every((r) => x < r.left - 48 || x > r.right + 48 || y < r.top - 48 || y > r.bottom + 48)) return [x, y];
      }
    return null;
  });
  if (!at) throw new Error("unpick: no empty place on the canvas");
  await pastDoubleTap(p); // a tap on the canvas just before would make this one a double tap («весь рисунок»)
  await p.mouse.click(at[0], at[1]);
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 3000 });
}

async function openView(p) {
  const done = p.getByTestId("draw-done").locator("visible=true").first();
  await headMain(p).waitFor({ timeout: 8000 });
  if (await done.count()) await done.getByRole("button").click();
  else {
    await unpick(p);
    await p.getByTestId("draw-summary").locator("visible=true").first().click();
    const opened = await p.getByTestId("view-screen").locator("visible=true").first().waitFor({ timeout: 2500 }).then(() => true, () => false);
    if (!opened) {
      const m = new URL(p.url()).searchParams.get("m");
      await p.goto(new URL(`/module/gutters/view?m=${encodeURIComponent(m)}&from=draw`, p.url()).href);
    }
  }
  const view = p.getByTestId("view-screen").locator("visible=true").first();
  await view.waitFor({ timeout: 8000 });
  await stands(view);
}

// #4677: the canvas header's main button — «Готово», or the estimate's step («Сделать / Обновить / Открыть смету»)
const headMain = (p) => p.locator('[data-testid="draw-done"], [data-testid^="draw-estimate-"]').locator("visible=true").first();

// a button where it stays: a screen that has just come in can still be sliding, and a press on a button that moves under
// the finger is cancelled (no press at all — 152 / 222 on GitHub and under load, about 1 run in 40). Wait for two equal
// boxes in a row, then press.
async function pressWhenStill(btn) {
  await stands(btn);
  await btn.click();
}

// «Править чертёж» on the review → back on the canvas
// «Править чертёж» (#2995): on the measurement's own screen it is in «⋯» (the object frame); the 1280 panel of «Замеры» keeps its button
async function editDrawing(p) {
  const btn = p.getByTestId("view-edit").locator("visible=true").first();
  // the body's wrapper (a View around the Button) or, beside the step in «Сейчас» (founder 29.11), the button itself
  if (await btn.count()) return pressWhenStill((await btn.getAttribute("role")) === "button" ? btn : btn.getByRole("button"));
  await pressWhenStill(p.getByTestId("view-more").locator("visible=true").first().getByRole("button"));
  await p.getByRole("menuitem", { name: "Править чертёж", exact: true }).click();
}
/** «Править чертёж» is offered (its button, or the item of «⋯» — the menu is opened and closed again) */
async function canEditDrawing(p) {
  if (await p.getByTestId("view-edit").locator("visible=true").count()) return true;
  await pressWhenStill(p.getByTestId("view-more").locator("visible=true").first().getByRole("button"));
  const item = p.getByRole("menuitem", { name: "Править чертёж", exact: true });
  const has = await item.waitFor({ timeout: 3000 }).then(() => true, () => false);
  await pressEscUntilClosed(p);
  return has;
}

async function backToCanvas(p) {
  await editDrawing(p);
  await p.getByTestId("draw-surface").locator("visible=true").first().waitFor({ timeout: 8000 });
  await p.getByTestId("view-screen").locator("visible=true").first().waitFor({ state: "detached", timeout: 8000 });
}

// the total is on the review now, not under the drawing (#700): «Готово», read it, «Править чертёж» — the canvas again.
// #4331: the card says a caption and then the sum in whole dollars («$1,234») — only when every line has a price; a line without one →
// no sum at all («У позиций нет цены: N»): `total` is then null (as it is with no card — a technician)
async function viewTotal(p) {
  await openView(p);
  const tot = p.getByTestId("view-total").locator("visible=true");
  await tot.first().waitFor({ timeout: 3000 }).catch(() => {});
  const sum = (await tot.count()) ? /\$([\d,]+(?:\.\d+)?)/.exec(await tot.first().innerText()) : null;
  const total = sum ? Number(sum[1].replace(/,/g, "")) : null;
  const test = (await p.getByTestId("view-test-prices").locator("visible=true").count()) > 0;
  await backToCanvas(p);
  return { total, test };
}

/** the drawing is saved into the phone's copy (#1274: the cloud mark is gone — nothing is shown when all is saved, so a spec waits on the data itself) */
const savedOnce = (p, timeout = 8000) => p.waitForFunction(() => { const g = (JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db?.moduleData?.gutters; return !!g && (g.elements || []).some((e) => !e.deletedAt); }, null, { timeout });

// «Свойства» of the picked one on the phone (#1273): the button is gone from the toolbar — a double tap on the picked gutter (or its downspout)
// opens them; wider, the panel is beside the canvas already. The tool is «Желоб» first (with «Водосток» a tap on a gutter puts a downspout).
async function openProps(p, { force = false } = {}) {
  if (!force && (p.viewportSize()?.width ?? 0) > 390) return; // wider: the panel is beside the canvas already (a phone on its side asks with force)
  // the spec may have tapped «Желоб» just before — the tool is picked here only when it is not (a press on the chosen one opens «Для новых желобов», #4793)
  await pastDoubleTap(p);
  await pickTool(p, "line"); // #4793: a press on the CHOSEN tool would open «Для новых желобов»
  const at = await p.evaluate(() => {
    const dots = [...document.querySelectorAll('[data-testid="draw-svg"] [id^="mark-"]')].map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width / 2]; });
    // never a downspout's mark: that would open ITS menu (#5234: the mark is wider with its length inside, «D1 · 10′»)
    const clear = (q) => dots.every((d) => Math.hypot(d[0] - q[0], d[1] - q[1]) > Math.max(24, d[2] + 4));
    const halo = document.querySelector('[data-testid="draw-svg"] [id^="halo-"]');
    if (halo) {
      const r = halo.getBoundingClientRect();
      const horizontal = r.width >= r.height;
      for (const k of [0.75, 0.3, 0.55, 0.2, 0.9]) {
        const q = horizontal ? [r.x + r.width * k, r.y + r.height / 2] : [r.x + r.width / 2, r.y + r.height * k];
        if (clear(q)) return q;
      }
      return horizontal ? [r.x + r.width * 0.75, r.y + r.height / 2] : [r.x + r.width / 2, r.y + r.height * 0.75];
    }
    if (dots.length) return dots[0]; // a downspout is what is picked: its own mark
    // nothing is picked: take the first gutter — the tap below picks it, the second opens its properties
    const line = document.querySelector('[data-testid="draw-svg"] line:not([id^="halo"]):not([id^="grid"])');
    if (!line) return null;
    const r = line.getBoundingClientRect();
    return r.width >= r.height ? [r.x + r.width * 0.75, r.y + r.height / 2] : [r.x + r.width / 2, r.y + r.height * 0.75];
  });
  if (!at) throw new Error("openProps: no gutter on the canvas");
  await canvasAt(p, at[0], at[1]);
  // the second tap on the same object inside motion.doubleTapMs; tried again if the page took the two as single taps
  await doubleTapUntil(p, at[0], at[1], { fn: () => [...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getBoundingClientRect().height > 0) }, "the properties did not open");
}

// two quick taps on one point: a double tap (motion.doubleTapMs, #1273)
async function doubleTap(p, x, y) {
  await p.mouse.click(x, y);
  await p.mouse.click(x, y);
}

// A double tap that is SEEN: the page measures the window `motion.doubleTapMs` when it handles the taps, so on a loaded page (CI) two clicks the
// spec sent a few ms apart can be handled more than that apart and are two single taps (#1382). Tries again until `done` is true — each time after
// the window is over, so the retry is a first tap + a second one, never the second half of the failed pair.
async function doubleTapUntil(p, x, y, done, what, tries = 4) {
  for (let i = 0; i < tries; i++) {
    if (i) await pastDoubleTap(p);
    await p.mouse.click(x, y);
    await p.mouse.click(x, y);
    try {
      await p.waitForFunction(done.fn, done.arg, { timeout: 1500 });
      return;
    } catch {
      /* the next try */
    }
  }
  throw new Error(`a double tap at (${Math.round(x)}, ${Math.round(y)}) did nothing in ${tries} tries: ${what}`);
}

// the window of a double tap is over (motion.doubleTapMs + a margin): the next tap is a FIRST tap again — waits on the clock, not a pause
async function pastDoubleTap(p) {
  await p.waitForFunction((t0) => Date.now() - t0 > 400, Date.now(), { polling: 50, timeout: 3000 });
}

// The downspout's menu (#1563, founder 14.11): it no longer opens by itself when one is put, nor on one tap with «Водосток» — two taps on its
// mark open it, as on anything else. `near` (page px): the mark nearest to it (the one just put); none — the last mark drawn.
async function openDsMenu(p, near) {
  await editing(p);
  await pastDoubleTap(p); // the tap that put it is not the first half of these two
  const marks = await p.getByTestId("draw-svg").first().locator(DS_MARK).evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  if (!marks.length) throw new Error("openDsMenu: no downspout mark on the drawing");
  const at = near ? marks.sort((u, v) => Math.hypot(u[0] - near[0], u[1] - near[1]) - Math.hypot(v[0] - near[0], v[1] - near[1]))[0] : marks[marks.length - 1];
  const open = { fn: () => [...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getClientRects().length > 0), arg: null };
  await doubleTapUntil(p, at[0], at[1], open, "the downspout's menu opens on two taps");
}

// «Весь рисунок» (#4750): a button under the compass while the view is away from the whole drawing (it was a row of «⋯», #1273);
// the view already whole — nothing to press
async function fitAll(p) {
  const btn = p.getByTestId("draw-fit").locator("visible=true").getByRole("button");
  if (await btn.count()) await btn.first().click();
  await sheetGone(p);
  // the menu picks AFTER it has closed, and the view then settles into place: wait until the drawing stops moving, so the next
  // pinch is not fighting the settle (#1273: «вписать» is a row now, it was a button in the header)
  await p.waitForFunction(() => {
    const el = document.querySelector('[data-testid="draw-svg"] [id^="run-"], [data-testid="draw-svg"] line');
    if (!el) return true;
    const w = Math.round(el.getBoundingClientRect().width);
    const same = globalThis.__fitW === w;
    globalThis.__fitW = w;
    return same;
  }, null, { polling: 120, timeout: 5000 });
  await p.evaluate(() => { delete globalThis.__fitW; });
}

// The fields of the gutter's / downspout's window (#2412 G1): every value is a SelectField — the field `<id>`, its button
// `<id>-button` (shows the value), a menu at it (items `<id>-<key>`) or a list over the sheet (rows `<id>-picker-<key>`).
/** «Ещё» of the window open (every width has it; a no-op when it is open already) */
async function openAttrMore(p) {
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  if (await tid("attr-ds-more").count()) await dsMore(p); // spec 72 §4: a downspout just set down — unfold its window first
  if (await tid("attr-more").count()) {
    await tid("attr-more-toggle").first().click();
    await tid("attr-more-open").first().waitFor({ timeout: 5000 });
  }
}

/**
 * A field of tiles (the downspout's kind, the gutter's profile — founder 27.11, #2980 / #2986): no button, the tiles are `<id>-<key>`
 * radios. The helpers below read and pick them the same way as a menu field.
 */
async function isTiles(p, id) {
  return (await p.getByTestId(`${id}-button`).locator("visible=true").count()) === 0 && (await p.getByTestId(id).locator("visible=true").count()) > 0;
}
const tileSel = (id) => `[data-testid^="${id}-"][role="radio"]`;
async function tileIds(p, id) {
  return p.getByTestId(id).locator("visible=true").first().locator(tileSel(id)).evaluateAll((es) => es.map((e) => [e.getAttribute("data-testid"), e.getAttribute("aria-checked") === "true", e.getAttribute("aria-label") || e.innerText]));
}

/**
 * #3051 (founder 27.11: «проверь, чтобы плитки были одинаковые»): the tiles of a field are one width and one height (±1 px), and
 * none of their words is cut. Returns a line saying what is wrong, or "" when all is well.
 */
async function tilesEven(p, id) {
  return p.getByTestId(id).locator("visible=true").first().evaluate((root, x) => {
    const tiles = [...root.querySelectorAll(`[data-testid^="${x}-"][role="radio"]`)];
    if (tiles.length < 2) return `${x}: ${tiles.length} tile(s)`;
    const r = tiles.map((t) => t.getBoundingClientRect());
    const w = r.map((b) => Math.round(b.width)), h = r.map((b) => Math.round(b.height));
    const cut = tiles.filter((t) => [t, ...t.querySelectorAll("*")].some((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)).map((t) => t.getAttribute("data-testid"));
    const bad = [];
    if (Math.max(...w) - Math.min(...w) > 1) bad.push(`widths ${w.join("/")}`);
    if (Math.max(...h) - Math.min(...h) > 1) bad.push(`heights ${h.join("/")}`);
    // #495 а: a second row of the same group (`OptionTiles` `more`, «Rain Chain») — under the first, from its left edge; otherwise one row
    const tops = [...new Set(r.map((b) => Math.round(b.top)))].sort((a, b) => a - b);
    const second = root.querySelector(`[data-testid="${x}-more"]`);
    if (tops.length > (second ? 2 : 1)) bad.push("not one row");
    if (second && tops.length === 2 && Math.abs(Math.min(...r.filter((b) => Math.round(b.top) === tops[1]).map((b) => b.left)) - Math.min(...r.map((b) => b.left))) > 1) bad.push("the second row is not on the left");
    if (cut.length) bad.push(`cut: ${cut.join(",")}`);
    return bad.length ? `${x}: ${bad.join("; ")}` : "";
  }, id);
}

/**
 * #3051: two fields in one row (Размер · Цвет, Низ · Верх, Материал · Толщина) stand side by side on one line, neither runs over the
 * other, and neither value is cut («…»). Returns a line saying what is wrong, or "".
 */
async function pairFits(p, a, b) {
  return p.evaluate(([x, y]) => {
    // a menu field's button, or a typed field's input (#4158: «Этаж · Своя высота» in one row)
    const btn = (id) => [...document.querySelectorAll(`[data-testid="${id}-button"], [data-testid="${id}"] input`)].find((e) => e.getClientRects().length > 0);
    const A = btn(x), B = btn(y);
    if (!A || !B) return `${x} · ${y}: a field is missing`;
    const ra = A.getBoundingClientRect(), rb = B.getBoundingClientRect();
    // the words and the input, not the boxes around them: a 40 field from 820 has an unseen 44 hit area that sticks out (#5481)
    const words = (n) => n.tagName === "INPUT" || [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    const cut = (e) => [e, ...e.querySelectorAll("*")].some((n) => words(n) && n.scrollWidth > n.clientWidth + 1);
    const bad = [];
    if (Math.abs(ra.top - rb.top) > 1) bad.push("not one line");
    if (ra.right > rb.left + 0.5) bad.push("they overlap");
    if (cut(A)) bad.push(`${x} cut («${A.innerText.trim()}»)`);
    if (cut(B)) bad.push(`${y} cut («${B.innerText.trim()}»)`);
    return bad.length ? `${x} · ${y}: ${bad.join("; ")}` : "";
  }, [a, b]);
}

/**
 * #4154: a drawn line's profile and size live on the page «Вид gutter» behind «Сменить вид ›» (the «Для новых» windows and the sheet of a
 * new drawing keep them in sight). A field of that page is asked for — the page is opened; another field of the window — the page is left
 * («‹ Назад»: the sheet's head on 390, the column's own on 820/1280). Nothing to do when the field is in sight already.
 */
/** the fields on a page behind «Сменить вид ›»: a gutter's (#4154) and a downspout's (#4158) — the row that opens it, the page */
const KIND_PAGES = { "attr-profile": ["attr-kind-open", "attr-kind-page"], "attr-size": ["attr-kind-open", "attr-kind-page"], "attr-ds-kind": ["attr-ds-kind-open", "attr-ds-kind-page"], "attr-ds-size": ["attr-ds-kind-open", "attr-ds-kind-page"] };
const KIND_FIELDS = new Set(Object.keys(KIND_PAGES));
async function kindFor(p, id) {
  const seen = (x) => p.evaluate((t) => [...document.querySelectorAll(`[data-testid="${t}"]`)].some((e) => e.getClientRects().length > 0), x);
  if (await seen(id)) return;
  const page = (await seen("attr-kind-page")) ? "attr-kind-page" : (await seen("attr-ds-kind-page")) ? "attr-ds-kind-page" : null;
  const [openId, pageId] = KIND_PAGES[id] ?? [];
  if (KIND_FIELDS.has(id) && !page && (await seen(openId))) {
    await p.getByTestId(openId).locator("visible=true").first().getByRole("button").click();
    await p.getByTestId(pageId).locator("visible=true").first().waitFor({ timeout: 5000 });
  } else if (!KIND_FIELDS.has(id) && page) {
    const col = p.getByTestId("attr-kind-back").locator("visible=true");
    await ((await col.count()) ? col.first().getByRole("button") : p.getByTestId("sheet-panel").locator("visible=true").last().getByRole("button", { name: /^(Назад|Back|Atrás)$/ }).first()).click();
    await p.getByTestId(page).locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 });
    // the window is laid out anew: a field under «Ещё» — «Ещё» unfolded again
    if (!(await seen(id)) && (await seen("attr-more")) && !(await seen("attr-more-open"))) await openAttrMore(p);
  }
}

/** what a field shows (its button's text; a tile field — the chosen tile's name) */
async function attrShown(p, id) {
  await kindFor(p, id);
  if (await isTiles(p, id)) return ((await tileIds(p, id)).find((x) => x[1])?.[2] ?? "").replace(/\s+/g, " ").trim();
  return (await p.getByTestId(`${id}-button`).locator("visible=true").first().innerText()).trim();
}

/** the keys a field offers: opens its menu or list, reads the items, closes it (attrClose) */
async function attrKeys(p, id) {
  await kindFor(p, id);
  if (await isTiles(p, id)) return (await tileIds(p, id)).map((x) => x[0].slice(id.length + 1));
  const button = p.getByTestId(`${id}-button`).locator("visible=true").first();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const items = p.locator(`[data-testid^="${id}-"]:not([data-testid="${id}-button"]):not([data-testid="${id}-picker"]):not([data-testid^="${id}-picker-search"])`).locator("visible=true");
  await items.first().waitFor({ timeout: 5000 });
  const ids = await items.evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")));
  await attrClose(p, id);
  return ids.map((t) => t.slice(id.length + 1).replace(/^picker-/, ""));
}

/** the key a field's MENU marks as chosen (read as selected): opens it, reads, closes it (attrClose) */
async function attrChosen(p, id) {
  await kindFor(p, id);
  if (await isTiles(p, id)) {
    const on = (await tileIds(p, id)).filter((x) => x[1]);
    return on.length === 1 ? on[0][0].slice(id.length + 1) : null;
  }
  const button = p.getByTestId(`${id}-button`).locator("visible=true").first();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const items = p.getByRole("menu").locator(`[data-testid^="${id}-"]`).locator("visible=true");
  await items.first().waitFor({ timeout: 5000 });
  // the chosen item: read as selected, or (the web does not always say it) its check — the mark in the item's first place
  const on = await items.evaluateAll((es) => es.filter((e) => e.getAttribute("aria-selected") === "true" || !!e.firstElementChild?.querySelector("svg")).map((e) => e.getAttribute("data-testid")));
  await attrClose(p, id);
  return on.length === 1 ? on[0].slice(id.length + 1) : null;
}

/** the open menu or list of a field closed by Esc (again while it stays: an Esc in its first frames is lost), then gone */
async function attrClose(p, id) {
  if (await isTiles(p, id)) return; // tiles open nothing
  const picker = p.getByTestId(`${id}-picker`).locator("visible=true");
  // a list (the colour field's, G1 PR2) is a sheet of its own over the window's: never Esc (on 390 it may reach the window under it,
  // and its backdrop is still moving); a menu — Esc
  if (await picker.count()) {
    // the chosen row again: the list closes, the value stays (the same value is no edit)
    const rows = p.locator(`[data-testid^="${id}-picker-"]:not([data-testid^="${id}-picker-search"])`).locator("visible=true");
    const i = await rows.evaluateAll((es) => Math.max(0, es.findIndex((e) => !!e.querySelector('[aria-selected="true"]') || e.getAttribute("aria-selected") === "true")));
    await rows.nth(i).click();
  } else await pressEscUntilClosed(p, p.getByRole("menu").first());
  await attrShut(p, id);
}

// the field's menu or list is gone (not only its items: the menu's own layer takes touches while it goes out)
async function attrShut(p, id) {
  await p.waitForFunction((x) => {
    const shown = (sel) => [...document.querySelectorAll(sel)].some((e) => e.getClientRects().length > 0);
    const b = [...document.querySelectorAll(`[data-testid="${x}-button"]`)].find((e) => e.getClientRects().length > 0);
    return !!b && b.getAttribute("aria-expanded") !== "true" && !shown('[role="menu"]') && !shown(`[data-testid="${x}-picker"]`);
  }, id, { timeout: 5000 });
}

/** pick `key` in a field: opens its menu or list, taps the item, waits until it is gone; returns the item's name */
async function pickAttr(p, id, key) {
  await kindFor(p, id);
  if (await isTiles(p, id)) {
    const tile = p.getByTestId(id).locator("visible=true").first().locator(`[data-testid="${id}-${key}"]`);
    await tile.scrollIntoViewIfNeeded();
    const name = ((await tile.getAttribute("aria-label")) || (await tile.innerText())).replace(/\s+/g, " ").trim();
    await tile.click();
    await p.waitForFunction(([x, k]) => [...document.querySelectorAll(`[data-testid="${x}-${k}"]`)].some((e) => e.getClientRects().length > 0 && e.getAttribute("aria-checked") === "true"), [id, key], { timeout: 5000 });
    return name;
  }
  const button = p.getByTestId(`${id}-button`).locator("visible=true").first();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  const item = p.locator(`[data-testid="${id}-${key}"], [data-testid="${id}-picker-${key}"]`).locator("visible=true").first();
  await item.waitFor({ timeout: 5000 });
  const name = ((await item.getAttribute("aria-label")) || (await item.innerText())).trim();
  await item.click();
  await item.waitFor({ state: "hidden", timeout: 5000 });
  await attrShut(p, id);
  return name;
}

/** the open downspout's kind (its menu is open): a field on top (#2412 G1); `key` — rectPlain, rectRibbed, roundPlain, roundRibbed */
async function pickDsKind(p, key) {
  await p.getByTestId("attr-panel").locator("visible=true").first().waitFor({ timeout: 5000 });
  if (await p.getByTestId("attr-ds-more").locator("visible=true").count()) await dsMore(p); // spec 72 §4: just set down — unfold first
  await pickAttr(p, "attr-ds-kind", key); // tiles (#2980): pickAttr waits until the tile is checked
  // #4158: a drawn downspout's kind is on «Вид downspout» — back in the window, where the spec goes on
  if (await p.getByTestId("attr-ds-kind-page").locator("visible=true").count()) await kindFor(p, "attr-bottom");
}

// «Отменить» of a toast (DS, #2086): the word ignores a tap until it is armed (`aria-busy` false, motion.toastArmMs after the toast
// showed) — waits for that, then presses. A stack of up to three toasts, the NEWEST ON TOP (first in the page; the old
// `getByRole("button", { name: "Отменить" }).last()` took the oldest — «Уже не отменить» of another action). `text` — the newest toast
// with that text; none — the newest one.
async function pressUndo(p, text) {
  const all = p.getByTestId("toast").locator("visible=true");
  const toast = (text ? all.filter({ hasText: text }) : all).first();
  const undo = toast.getByTestId("toast-undo");
  await undo.waitFor({ timeout: 5000 });
  await p.waitForFunction((el) => el.getAttribute("aria-busy") !== "true", await undo.elementHandle(), { timeout: 5000 });
  await undo.click();
}

/**
 * The gutter / downspout window's own buttons (DS §7.3, #2412 PR3): «Сохранить» keeps its edits (as one step of «Назад»),
 * «Закрыть» closes it (with edits it asks «Сохранить изменения?» first). Waits until the window — and on 390 its sheet — has left.
 */
// «Закрыть | Сохранить» of the part's window (#3300). On 820/1280 the column on the right keeps the selected gutter's window while a
// corner's or an end cap's window opens over it: the window opened last is the one to press.
async function winSave(p) {
  let btn = p.getByTestId("attr-win-save").locator("visible=true").last().getByRole("button");
  // #3830 п.2: with no edit «Сохранить» is dimmed — nothing to keep, the window's «Закрыть» closes it (it does not ask)
  if ((await btn.getAttribute("aria-disabled", { timeout: 30000 })) === "true") btn = p.getByTestId("attr-win-close").locator("visible=true").last().getByRole("button");
  const el = await btn.elementHandle({ timeout: 30000 });
  await btn.click();
  // the pressed window is gone
  await p.waitForFunction((e) => !e.isConnected || e.getClientRects().length === 0, el, { timeout: 5000 });
  await sheetGone(p);
}
async function winClose(p) {
  await p.getByTestId("attr-win-close").locator("visible=true").last().getByRole("button").click();
}

// «Документы бригады» (#2989): the cut and the shop drawings left the card's «Документы» — they are in «⋯ → Документы бригады». `docsFor` makes
// the button `id` reachable: the crew's ones — that sheet open; the card's own («Чертёж», «Заказ материалов») — that sheet closed
const shownNow = (p, id) => p.evaluate((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id);
// #3028: the measurement's own screen has sections — «Документы» stand on «Сметы», the photos on «Фото», the drawing and the parts on «Обзор».
// A section is opened when what is asked for is not on the screen (the 1280 panel has no sections: nothing to press there)
async function showSection(p, id) {
  // the screen may still be coming in: wait until the thing asked for or the measurement's frame is there
  await p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="${x}"], [data-testid="view-head"], [data-testid="list-panel"]`)].some((e) => e.getClientRects().length > 0), id, { timeout: 8000 }).catch(() => {});
  if (await shownNow(p, id)) return;
  const name = /^view-(docs|doc-|pdf-|estimates)/.test(id) ? /^Сметы/ : /^view-photo/.test(id) ? /^Фото/ : /^view-hist/.test(id) ? /^История/ : /^Обзор/;
  const tab = p.getByRole("tab", { name }).locator("visible=true").first();
  // the bottom bar's tabs are tabs too: wait for the section's own one a moment (none on the 1280 panel — then nothing to press)
  await tab.waitFor({ timeout: 4000 }).catch(() => {});
  if (!(await tab.count())) return;
  // a screen sliding in drops a press on a moving tab: pressed when it stands, once more if the section did not come
  for (let i = 0; i < 3; i++) {
    await stands(tab);
    await tab.click();
    const ok = await p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), id, { timeout: 2500 }).then(() => true, () => false);
    if (ok) return;
  }
}
async function docsFor(p, id) {
  const crew = /^view-(pdf|doc)-(crew|shop)$/.test(id);
  const open = await shownNow(p, "view-crew-docs");
  if (crew && !open) {
    await p.getByTestId("view-more").locator("visible=true").first().getByRole("button").click();
    await p.getByRole("menuitem", { name: "Документы бригады", exact: true }).click();
    await p.getByTestId("view-crew-docs").locator("visible=true").first().waitFor({ timeout: 5000 });
  } else if (!crew && open) {
    await pressEscUntilClosed(p);
    await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="view-crew-docs"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  }
  if (!crew) await showSection(p, id);
}

// #4331: the drawing on the measurement's overview is folded to one line («Чертёж · gutters: N · …»): opened, the sheet is built for the
// width it gets — waits for the sheet itself
async function openDrawing(p, root = p) {
  const fold = root.getByTestId("view-drawing-fold").locator("visible=true").first();
  await fold.waitFor({ timeout: 8000 });
  if ((await fold.getAttribute("aria-expanded")) !== "true") await pressWhenStill(fold);
  await root.getByTestId("view-svg").locator("visible=true").first().waitFor({ timeout: 8000 });
}

// #4331: the crew's numbers (along the wall / the face, the corners, the downspouts with their bottoms, the outlets, the parts) left the
// overview — they are in the crew's PDF («⋯ → Документы бригады» → «Открыть»). The PDF opens in the document view (#4821); returns its
// text (rows of the tables one per line, no-break spaces as spaces) and its HTML, nothing printed; the view is closed again
async function crewPdf(p) {
  await docsFor(p, "view-pdf-crew");
  await watchPrint(p);
  await p.getByTestId("view-pdf-crew").locator("visible=true").first().getByRole("button").click();
  const html = await openedDoc(p, "<svg", 10000);
  const text = await p.evaluate(() => document.querySelector('[data-testid="doc-view-frame"]').contentDocument.body.innerText);
  if ((await printCount(p)) !== 0) throw new Error("crewPdf: the crew's PDF printed by itself");
  await closeDoc(p);
  return { html, text: text.replace(/\u00a0/g, " ") };
}

/** #3027: a lead with nothing open of its own — its «Готово» makes a NEW estimate (a lead with an open one gets the drawing in it, e2e 3027 B) */
function freeLead(d) {
  const free = (l) => !d.estimates.some((e) => e.status !== "declined" && ((e.leadId && e.leadId === l.id) || (l.propertyId && e.propertyId === l.propertyId)));
  return d.leads.find((l) => free(l) && l.propertyId && !["won", "lost", "declined"].includes(l.status)) || d.leads.find((l) => free(l) && !["won", "lost", "declined"].includes(l.status));
}

/**
 * #3027 (founder 26.11, #3047 А): after «Готово» the estimate comes by itself — its id, waited for in the phone's data; `edit` — then into
 * the estimate's editor, where «Сделать смету» used to go.
 */
async function autoEstimateOf(p, mid, edit = true) {
  const id = await p.waitForFunction((m) => {
    const d = (JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db;
    const e = (d?.estimates || []).find((x) => (x.doc?.options || []).some((o) => o.lines.some((l) => l.source && l.source.module === "gutters" && l.source.measurementId === m)));
    return e ? e.id : null;
  }, mid, { timeout: 8000 }).then((h) => h.jsonValue());
  if (edit) {
    await p.goto(new URL(`/estimate/new?id=${encodeURIComponent(id)}`, p.url()).toString());
    await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  }
  return id;
}

/**
 * #3615: the demo opens with Gutters switched on (ModuleDef.demo; the runner's mark keeps it on for a gutter spec, without the example).
 * On «Компания → Модули»: «Подключить» only while the module is not on yet (a spec that switched it off, a non-gutter spec) — both are fine.
 */
/**
 * spec 72 §4 (#3300): a downspout just set down opens its height only, with «Ещё свойства ›» — the rest of its window one row away.
 * Waits for the window and unfolds it (a window opened another way is whole already — nothing to press).
 */
async function dsMore(p) {
  const more = p.getByTestId("attr-ds-more").locator("visible=true");
  // the full window: «Сменить вид ›» of a drawn one (#4158), or the kind's tiles of the «Новые downspout» window
  const full = ["attr-ds-kind-open", "attr-ds-kind"];
  await p.waitForFunction((ids) => ids.some((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0)), ["attr-ds-more", ...full], { timeout: 8000 });
  if (await more.count()) await more.first().getByRole("button").click();
  await p.waitForFunction((ids) => ids.some((id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0)), full, { timeout: 5000 });
}

/**
 * Gutters on in the demo company. The module's status and «Подключить» live on its own page `/company/modules/gutters` since #3314:
 * the helper opens that page itself, so a spec that still goes to the old list `/company/modules` first (or anywhere) does not break
 * (#3837 — the second red `main` of 03.12 from the same cause after #3832: 2988, 3300, then 3678, 3673, 3449). Waits like `h.go`.
 */
async function enableGutters(p) {
  const here = new URL(p.url());
  if (here.origin === "null") throw new Error("enableGutters: open the app first (h.go), the page is still blank");
  if (here.pathname !== MODULE_PAGE) {
    await p.goto(`${here.origin}${MODULE_PAGE}`);
    await appReady(p);
    await settle(p);
  }
  await p.getByTestId("module-gutters-status").locator("visible=true").first().waitFor({ timeout: 8000 });
  const enable = p.getByTestId("module-gutters-enable").locator("visible=true");
  if (await enable.count()) await enable.first().getByRole("button").click();
}

/** #4463: a page of the module's settings (gutter, downspout, hangers, measure, estimate, more) — by its address; the root's rows open the same */
async function openSetPage(h, part) {
  await h.go(`/module/gutters/settings-${part}`);
  await h.page.getByTestId(`gset-page-${part}`).locator("visible=true").waitFor({ timeout: 8000 });
}
/** a value of a settings field (SelectField): its menu up to 6 values (`<field>-<key>`), its list past 6 (`<field>-picker-<key>`) — DS Б0 */
async function setPick(p, field, key) {
  await p.getByTestId(`${field}-button`).locator("visible=true").click();
  const opt = p.locator(`[data-testid="${field}-${key}"], [data-testid="${field}-picker-${key}"]`).locator("visible=true");
  await opt.first().click();
  // the menu / the list closes by itself (a field inside a sheet keeps that sheet open)
  await p.waitForFunction((f) => ![...document.querySelectorAll(`[data-testid^="${f}-"]`)].some((e) => e.getAttribute("data-testid") !== `${f}-button` && e.getAttribute("data-testid") !== `${f}-warn` && e.getBoundingClientRect().height > 0), field, { timeout: 5000 }).catch(() => {});
}
/** what a settings field (SelectField) shows */
const setShown = async (p, field) => (await p.getByTestId(`${field}-button`).locator("visible=true").innerText()).replace(/\s+/g, " ").trim();

/**
 * #4793 (founder 19.12): a press on the tool that is ALREADY chosen opens the window of the new ones — so a spec that only wants the tool picked presses it
 * when it is not (`aria-pressed`) and leaves a chosen one alone.
 */
async function pickTool(p, tool) {
  const cell = (id) => p.getByTestId(`draw-tool-${id}`).locator("visible=true").getByRole("button"), b = cell(tool);
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
  // #5523: a downspout goes the way the gutter does — under the aim, where the canvas opens with it; a spec that puts it by a tap takes the pencil first
  if (tool !== "ds" || !(await p.getByTestId("draw-aim").locator("visible=true").count())) return;
  await cell("line").click();
  await b.click();
}

/** #5559: «Эт» folds the storeys out in the toolbar — storey `n` chosen there (the second of two quick taps is not taken on what has just come under the finger) */
async function pickStory(p, n) {
  await pastDoubleTap(p);
  await p.getByTestId("draw-story").locator("visible=true").getByRole("button").click();
  const at = p.getByTestId(`fold-story-${n}`).locator("visible=true");
  await at.waitFor({ timeout: 4000 });
  await pastDoubleTap(p);
  await at.click();
  await p.getByTestId("toolbar-fold").waitFor({ state: "detached", timeout: 4000 });
}

/** #5559: the window «Для новых …»: the tool put on, pressed once more — its kinds fold out — and «Размер, цвет», on the same place, pressed */
async function openToolWindow(p, tool) {
  await pastDoubleTap(p);
  await pickTool(p, tool);
  await pastDoubleTap(p);
  const b = await p.getByTestId(`draw-tool-${tool}`).locator("visible=true").boundingBox();
  const at = [b.x + b.width / 2, b.y + b.height / 2];
  await p.mouse.click(...at);
  await p.getByTestId("fold-head").locator("visible=true").waitFor({ timeout: 4000 });
  await p.mouse.click(...at);
  await p.getByTestId("draw-new-defaults").locator("visible=true").first().waitFor({ timeout: 5000 });
}

/**
 * #5546: a ready drawing opens in «Смотреть», where a tap picks nothing and a finger only moves the drawing — a spec that picks, opens or moves a part
 * switches to «Gutter» first. Another tool already on — left as it is (a press on the chosen one opens «Для новых», #4793).
 */
async function editing(p) {
  const view = p.getByTestId("draw-tool-view").locator("visible=true").getByRole("button");
  await view.waitFor({ timeout: 8000 });
  if ((await view.getAttribute("aria-pressed")) !== "true") return;
  await pickTool(p, "line");
  await p.getByTestId("draw-frame").locator("visible=true").waitFor({ timeout: 4000 });
}

/** #5511: «Привязать» on a client asks for the address, one or many — his address is pressed */
async function linkToClient(p, clientId, placeId) {
  const row = (id) => p.getByTestId(id).locator("visible=true").first();
  await row(`link-client-${clientId}`).getByRole("button").click();
  await row(`link-place-${placeId}`).waitFor({ timeout: 5000 });
  await row(`link-place-${placeId}`).getByRole("button").click();
}

/** #5523: the bin stands in the row over the toolbar, and only while something it can take is picked */
const binOn = async (p) => (await p.getByTestId("draw-delete").locator("visible=true").count()) > 0;

/** #5523: into the volume by «⋯ → Показать в 3D»; from it by «План» in its corner */
async function toggle3(p) {
  const back = p.getByTestId("draw-3d-toggle").locator("visible=true");
  if (await back.count()) return back.first().getByRole("button").first().click();
  await p.getByTestId("draw-who").locator("visible=true").first().getByRole("button").click();
  await p.getByTestId("draw-who-3d").locator("visible=true").first().click();
}

/** #5523: the view turned to the next side — «Повернуть на 90°» from 820; on a phone by two fingers about the middle (they snap to the quarter) */
async function turnView(p, deg = -90) {
  const btn = p.getByTestId("draw-turn").locator("visible=true");
  if (await btn.count()) return btn.first().getByRole("button").click();
  const b = await p.getByTestId("draw-canvas").locator("visible=true").first().boundingBox();
  const mid = [b.x + b.width / 2, b.y + b.height / 2], r = 90;
  const at = (d) => { const a = (d * Math.PI) / 180; return [{ x: mid[0] - r * Math.cos(a), y: mid[1] - r * Math.sin(a), id: 1 }, { x: mid[0] + r * Math.cos(a), y: mid[1] + r * Math.sin(a), id: 2 }]; };
  const cdp = await p.context().newCDPSession(p);
  const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [at(0)[0]]);
  await send("touchStart", at(0));
  for (let i = 1; i <= 30; i++) await send("touchMove", at(((deg + Math.sign(deg) * 10) * i) / 30)); // the first 10° are the fingers making up their mind
  await send("touchEnd", []);
}

/** the pointer stays down that long: the hold is the gesture itself, not a wait for the screen (as `pastDoubleTap`) */
const heldFor = (p, ms) => p.waitForFunction(([t0, n]) => Date.now() - t0 > n, [Date.now(), ms], { polling: 50, timeout: ms + 3000 });

/** #5523: the toolbar taken up to be carried — by its grip from 820, on a phone by a hold on the plate itself (then a few px, so that it is in the hand); returns where the pointer is */
async function takeToolbar(p) {
  const grip = p.getByTestId("draw-grip").locator("visible=true");
  const held = !(await grip.count());
  const g = await (held ? p.getByTestId("draw-toolbar").locator("visible=true") : grip).first().boundingBox();
  const at = [g.x + g.width / 2, g.y + g.height / 2];
  await p.mouse.move(...at);
  await p.mouse.down();
  if (held) {
    await heldFor(p, 850); // the long press itself (`motion.longPressMs` 500, and the moment the cell says its name)
    await p.mouse.move(at[0] + 8, at[1] - 8);
    await p.mouse.move(at[0] + 16, at[1] - 16);
  }
  return at;
}

/** #5523: «⋯ → Фото под чертежом» — the one window of the photo; `what` — its button: «Заменить» or «Убрать» */
async function photoPlate(p, what) {
  await p.getByTestId("draw-who").locator("visible=true").first().getByRole("button").click();
  await p.getByTestId("draw-who-plan-dim").locator("visible=true").first().click();
  await p.getByTestId("draw-photo-dim").locator("visible=true").first().waitFor({ timeout: 5000 });
  if (what) await p.getByTestId(what === "Заменить" ? "draw-plan-other" : "draw-who-plan-off").locator("visible=true").first().click();
}

module.exports = {
  heldFor, binOn, toggle3, turnView, takeToolbar, photoPlate,
  linkToClient,
  unpick,
  pickTool,
  pickStory,
  openToolWindow,
  editing,
  headMain,
  openSetPage, setPick, setShown,
  DS_MARK, kindFor, dsMore, enableGutters, docsFor, tilesEven, pairFits, winSave, winClose, pressUndo, pickDsKind, pickAttr, attrShown, attrKeys, attrChosen, attrClose, attrShut, openAttrMore, openDsMenu, openProps, fitAll, doubleTap, doubleTapUntil, pastDoubleTap, savedOnce, skipLength, closeDsMenu, canvasAt, sheetGone, openView, backToCanvas, viewTotal, pressWhenStill, stands, editDrawing, canEditDrawing, showSection, freeLead, autoEstimateOf, openDrawing, crewPdf };
