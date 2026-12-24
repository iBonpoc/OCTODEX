/**
 * e2e 5132 — the sheet comes in and the ordinary launch goes (DS §14.2, §14.5, §18.2; #5132), every view, frame by frame:
 * - animations on: the phone sheet rises from its own height (never from the window's), over several frames, never seen at its place
 *   before it starts; from 820 the window does not ride in: it dissolves in at its place and shrinks to its size; opened a
 *   second time — the same;
 * - animations on: a menu from 820 grows to its width, on the phone it keeps its width;
 * - animations on, an ordinary launch: the dot does not bounce, the mark does not grow, the leaving layer takes no taps and fades;
 * - reduced motion: the sheet, the question and the launch layer dissolve over several frames, and nothing shifts;
 *   the question's answer is given at the press — no way out is waited for.
 *
 * The rest of the motion audit (`rest`, below):
 * - the tape is not drawn again while the finger moves between two marks: the strip is moved, its shapes are untouched (DS §1.4 п.6);
 *   animations on — a tap on a division glides there over several frames;
 * - reduced motion keeps the dissolve (DS §14.5): the drawer of the menu and the menu of a choice come in over several frames,
 *   and the drawer does not travel.
 */
const { enableGutters } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h, { BASE }) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const phone = h.layout.width < 820;
  // a dissolve that ran has frames between «whole» and «gone»; a cut has none (their number depends on how busy the machine is)
  const dissolved = (a) => a.some((o) => o > 0 && o < 1);

  // every frame from the press on: how far the panel stands from its place, and its opacity
  const watch = (testID) =>
    p.evaluate((id) => {
      const w = (window.__in = { f: [], stop: false });
      const tick = () => {
        const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].pop();
        if (el) {
          const r = el.getBoundingClientRect();
          // what is seen: its own opacity and that of every layer it stands in
          let o = 1;
          for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          w.f.push({ top: r.top, h: r.height, o });
        }
        if (!w.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, testID);
  // it stands still and whole for 5 frames
  const frames = async () => {
    await p.waitForFunction(() => {
      const f = window.__in.f.slice(-5);
      return f.length === 5 && f.every((x) => x.o === 1 && x.top === f[0].top);
    }, null, { timeout: 5000 });
    return p.evaluate(() => { window.__in.stop = true; return window.__in.f; });
  };
  const openFit = async () => {
    await watch("sheet-panel");
    await vis("showcase-sheet-fit").getByRole("button").first().click();
    const f = await frames();
    await vis("sheet-close").click();
    await p.getByTestId("sheet-panel").waitFor({ state: "detached", timeout: 5000 });
    return f;
  };
  const windows = async () => {
    await h.go("/settings/design-system/windows");
    await vis("showcase-windows").waitFor({ timeout: 8000 });
  };

  /* ---------- animations on ---------- */
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await windows();
  for (const nth of ["first", "second"]) {
    const f = await openFit();
    const end = f[f.length - 1];
    if (!phone) {
      const shown = f.filter((x) => x.o > 0);
      h.expect(dissolved(shown.map((x) => x.o)), `the ${nth} opening: the window dissolves in (${shown.slice(0, 12).map((x) => x.o.toFixed(2))})`);
      // the scale alone moves its top: half of what it is bigger by
      h.expect(shown.every((x) => x.h >= end.h - 1 && x.h <= end.h * 1.06 + 1 && Math.abs(x.top + x.h / 2 - (end.top + end.h / 2)) <= 1), `the ${nth} opening: stays at its place (${shown.slice(0, 8).map((x) => [Math.round(x.top - end.top), Math.round(x.h - end.h)].join("/"))})`);
      h.expect(shown.some((x) => x.h > end.h + 1), `the ${nth} opening: it shrinks to its size (${shown.slice(0, 8).map((x) => Math.round(x.h))} → ${Math.round(end.h)})`);
      continue;
    }
    const seen = f.filter((x) => x.o > 0).map((x) => Math.round(x.top - end.top));
    const limit = end.h;
    h.expect(new Set(seen).size >= 3, `the ${nth} opening: it slides over several frames (${seen.slice(0, 12)})`);
    h.expect(seen[0] > 1, `the ${nth} opening: not seen at its place before it starts (${seen.slice(0, 4)})`);
    h.expect(Math.max(...seen) <= limit + 1, `the ${nth} opening: from ${Math.round(limit)} at most (${Math.max(...seen)})`);
    h.expect(seen.every((v, i) => i === 0 || v <= seen[i - 1] + 1), `the ${nth} opening: only up, no jump back (${seen.slice(0, 12)})`);
  }

  // the window crosses 820 (a rotation, a resize) under an open sheet: it stays — it does not come in again
  await vis("showcase-sheet-fit").getByRole("button").first().click();
  await watch("sheet-panel");
  await frames();
  await watch("sheet-panel");
  const size = p.viewportSize();
  const wasWide = (await p.getByTestId("sheet-panel").boundingBox()).width;
  await p.setViewportSize({ width: phone ? 900 : 390, height: size.height });
  await p.waitForFunction((w) => document.querySelector('[data-testid="sheet-panel"]').getBoundingClientRect().width !== w, wasWide, { timeout: 5000 });
  const kept = (await frames()).map((x) => x.o);
  h.expect(kept.length > 0 && kept.every((o) => o === 1), `the open sheet stays whole across 820 (${kept.filter((o) => o !== 1).slice(0, 8)})`);
  await p.setViewportSize(size);
  await vis("sheet-close").click();
  await p.getByTestId("sheet-panel").waitFor({ state: "detached", timeout: 5000 });

  // an ordinary launch (the device is marked by the first goto): every frame of the launch layer
  h.expect((await p.evaluate(() => localStorage.getItem("octo.brand.seen.v1"))) !== null, "the device is marked: the next launch is ordinary");
  await p.addInitScript(() => {
    const w = (window.__boot = { ids: [], leave: [], seen: false });
    // the layer was on the screen (told by the page itself, not by a frame: a busy machine may give it none)
    new MutationObserver((_, o) => {
      if (document.querySelector('[data-testid="boot-layer"],[data-testid="boot-leaving"]')) {
        w.seen = true;
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
    const tick = () => {
      const brand = document.querySelector('[data-testid="boot-brand"]');
      if (brand) for (const e of brand.querySelectorAll('[data-testid^="boot-"]')) if (!w.ids.includes(e.dataset.testid)) w.ids.push(e.dataset.testid);
      const l = document.querySelector('[data-testid="boot-leaving"]');
      if (l) {
        const mark = l.querySelector('[data-testid="boot-still"],[data-testid="boot-wait"]');
        w.leave.push({ o: Number(getComputedStyle(l).opacity), pe: getComputedStyle(l).pointerEvents, h: mark ? mark.getBoundingClientRect().height : 0 });
      } else if (w.leave.length) return;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const launch = async () => {
    await p.goto(new URL("/today", BASE).toString(), { waitUntil: "commit" });
    // the layer has come and gone; a way out that no frame caught leaves `leave` empty — the next launch is tried
    await p.waitForFunction(() => window.__boot && window.__boot.seen && !document.querySelector('[data-testid="boot-layer"],[data-testid="boot-leaving"]'), null, { timeout: 15000 });
    return p.evaluate(() => window.__boot);
  };
  // on the web the fade shares its thread with the first screen's own work, which can swallow its frames in one launch:
  // the fade must be seen in one of five; everything else — in every one
  const faded = async (each) => {
    const seen = [];
    for (let i = 0; i < 5; i++) {
      const b = await launch();
      each(b);
      seen.push(b.leave.map((x) => x.o.toFixed(2)).join(" "));
      if (dissolved(b.leave.map((x) => x.o))) return { ok: true, seen };
    }
    return { ok: false, seen };
  };
  const normal = await faded((b) => {
    h.expect(!b.ids.includes("boot-bounce") && !b.ids.includes("boot-first"), `an ordinary launch: nothing is played (${b.ids})`);
    h.expect(b.leave.every((x) => x.pe === "none"), "the leaving layer takes no taps");
    h.expect(b.leave.every((x) => Math.abs(x.h - 56) <= 0.5), `the mark does not grow (${[...new Set(b.leave.map((x) => x.h))]})`);
  });
  h.expect(normal.ok, `it fades over several frames (${normal.seen.join(" | ")})`);

  /* ---------- reduced motion: the dissolves run, nothing moves ---------- */
  await p.emulateMedia({ reducedMotion: "reduce" });
  const still = await faded(() => {});
  h.expect(still.ok, `reduced motion: the launch layer fades (${still.seen.join(" | ")})`);
  await windows();
  const r = await openFit();
  h.expect(dissolved(r.map((x) => x.o)), `reduced motion: the sheet dissolves in (${r.slice(0, 12).map((x) => x.o.toFixed(2))})`);
  h.expect(new Set(r.map((x) => Math.round(x.top))).size === 1, "reduced motion: the sheet does not shift");
  await watch("confirm-dialog");
  await vis("showcase-confirm").getByRole("button").first().click();
  const d = await frames();
  h.expect(dissolved(d.map((x) => x.o)), `reduced motion: the question dissolves in (${d.slice(0, 12).map((x) => x.o.toFixed(2))})`);
  // the answer is given at the press (DS §14.2): with timers and frames held, nothing that waits for a way out can answer
  h.expect((await p.getByTestId("showcase-confirm-answer").count()) === 0, "no answer before the press");
  const answered = await p.evaluate(async () => {
    const own = { t: window.setTimeout, f: window.requestAnimationFrame };
    window.setTimeout = () => 0;
    window.requestAnimationFrame = () => 0;
    try {
      const b = document.querySelector('[data-testid="showcase-confirm-back"]');
      (b.matches('[role="button"]') ? b : b.querySelector('[role="button"]')).click();
      // turns of the message queue (React's own), no time and no frame
      for (let i = 0; i < 20 && !document.querySelector('[data-testid="showcase-confirm-answer"]'); i++)
        await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
      return !!document.querySelector('[data-testid="showcase-confirm-answer"]');
    } finally {
      window.setTimeout = own.t;
      window.requestAnimationFrame = own.f;
    }
  });
  h.expect(answered, "the answer is given at the press: no timer, no animation is waited for");

  await rest(h);
};

const rest = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  /** a gutter drawn on the canvas: the length window with its tape */
  const openTape = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * 0.3;
    await p.mouse.move(b.x + b.width * 0.08, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.08 + (0.32 * i) / 12), y);
    await p.mouse.up();
    await tid("quick-length-tape").waitFor({ timeout: 5000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="quick-length-tape"] svg text').length > 0, null, { timeout: 5000 });
    await settle(p);
  };
  // animations on: read by the app as it loads, so set before the page is opened
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await openTape();
  const tape = tid("quick-length-tape");

  /* the finger moves inside one mark */
  const tick = Number(await tape.getAttribute("data-tick"));
  const tb = await tape.boundingBox();
  const cx = tb.x + tb.width * 0.7, cy = tb.y + tb.height / 2;
  const first = () => tape.evaluate((el) => el.querySelector("svg text").getBoundingClientRect().left);
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  // one mark out: the tape holds a mark under the centre; from there — a few px to the side of it
  await p.mouse.move(cx - tick, cy, { steps: 4 });
  await settle(p);
  const at = await first();
  await tape.evaluate((el) => {
    window.__drawn = 0;
    window.__watch = new MutationObserver((m) => (window.__drawn += m.length));
    for (const s of el.querySelectorAll("svg")) window.__watch.observe(s, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const by = Math.floor(tick / 3);
  for (let i = 1; i <= by; i++) await p.mouse.move(cx - tick - i, cy);
  await p.waitForFunction(([x, d]) => Math.abs(x - document.querySelector('[data-testid="quick-length-tape"] svg text').getBoundingClientRect().left - d) < 1, [at, by], { timeout: 3000 });
  const drawn = await p.evaluate(() => (window.__watch.disconnect(), window.__drawn));
  h.expect(drawn === 0, `the finger moved ${by} px inside one mark: the strip moved, nothing was drawn again (${drawn} changes)`);
  await p.mouse.up();
  await settle(p);

  /* a tap on a division — the strip glides to it */
  const before = await tape.getAttribute("data-value");
  await tape.evaluate((el) => {
    const w = (window.__glide = { x: [], stop: false });
    const t = () => {
      const l = el.querySelector("svg line");
      if (l) w.x.push(Math.round(l.getBoundingClientRect().left * 10) / 10);
      if (!w.stop) requestAnimationFrame(t);
    };
    requestAnimationFrame(t);
  });
  const tbox = await tape.boundingBox();
  await p.mouse.click(tbox.x + tbox.width / 2 + 4 * tick, tbox.y + tbox.height / 2);
  await p.waitForFunction((v) => document.querySelector('[data-testid="quick-length-tape"]').getAttribute("data-value") !== v, before, { timeout: 4000 });
  await p.waitForFunction(() => {
    const x = window.__glide.x.slice(-5);
    return x.length === 5 && x.every((v) => v === x[0]) && x[0] !== window.__glide.x[0];
  }, null, { timeout: 5000 });
  const xs = await p.evaluate(() => ((window.__glide.stop = true), window.__glide.x));
  h.expect(new Set(xs).size >= 3, `the tap glides over several frames (${[...new Set(xs)].slice(0, 8)})`);

  const watch = (testID) =>
    p.evaluate((id) => {
      const w = (window.__in = { f: [], stop: false });
      const t = () => {
        const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].pop();
        if (el) {
          let o = 1;
          for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          const r = el.getBoundingClientRect();
          w.f.push({ o, x: Math.round(r.left), w: r.width });
        }
        if (!w.stop) requestAnimationFrame(t);
      };
      requestAnimationFrame(t);
    }, testID);
  const came = async (what) => {
    await p.waitForFunction(() => {
      const f = window.__in.f.slice(-5);
      return f.length === 5 && f.every((x) => x.o === 1);
    }, null, { timeout: 5000 });
    const f = await p.evaluate(() => ((window.__in.stop = true), window.__in.f));
    h.expect(f.some((x) => x.o > 0 && x.o < 1), `reduced motion: ${what} dissolves in (${f.slice(0, 8).map((x) => x.o.toFixed(2))})`);
    return f;
  };
  /* animations on: the menu of the unit's choice grows from 820, the phone's keeps its width */
  await openTape();
  await watch("menu-items");
  await tid("quick-length-unit").click();
  await p.waitForFunction(() => {
    const f = window.__in.f.slice(-5);
    return f.length === 5 && f.every((x) => x.o === 1 && x.w === f[0].w);
  }, null, { timeout: 5000 });
  const m = (await p.evaluate(() => ((window.__in.stop = true), window.__in.f))).filter((x) => x.o > 0);
  const whole = m[m.length - 1].w;
  if (h.layout.width < 820) h.expect(m.every((x) => Math.abs(x.w - whole) <= 0.5), `the phone's menu does not scale (${m.slice(0, 8).map((x) => x.w)} → ${whole})`);
  else h.expect(m.some((x) => x.w < whole - 1) && m.every((x) => x.w >= whole * 0.96 - 1 && x.w <= whole + 0.5), `the menu grows to its width (${m.slice(0, 8).map((x) => x.w.toFixed(1))} → ${whole})`);

  /* reduced motion: the dissolves run, nothing travels */
  await p.emulateMedia({ reducedMotion: "reduce" });
  await openTape();
  // the menu of the unit's choice, over the length window
  await watch("menu-items");
  await tid("quick-length-unit").click();
  await came("the menu of a choice");

  // 820: the side menu opened over the screen is a drawer (a phone's menu is a page, 1280's opens in place)
  if (h.layout.width !== 820) return;
  await h.go("/clients");
  await watch("menu-drawer");
  await p.getByTestId("side-toggle").click();
  const f = await came("the drawer");
  h.expect(new Set(f.filter((x) => x.o > 0).map((x) => x.x)).size === 1, `reduced motion: the drawer does not travel (${[...new Set(f.map((x) => x.x))]})`);
};
