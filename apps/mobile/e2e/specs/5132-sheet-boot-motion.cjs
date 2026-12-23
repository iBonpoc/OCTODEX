/**
 * e2e 5132 — the sheet comes in and the ordinary launch goes (DS §14.2, §14.5, §18.2; #5132), every view, frame by frame:
 * - animations on: the phone sheet rises from its own height (never from the window's), over several frames, never seen at its place
 *   before it starts; from 820 the window comes from under the bottom edge; opened a second time — the same;
 * - animations on, an ordinary launch: the dot does not bounce, the mark does not grow, the leaving layer takes no taps and fades;
 * - reduced motion: the sheet, the question and the launch layer dissolve over several frames, and nothing shifts;
 *   the question's answer is given at the press — no way out is waited for.
 */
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
    const seen = f.filter((x) => x.o > 0).map((x) => Math.round(x.top - end.top));
    const limit = phone ? end.h : p.viewportSize().height - end.top;
    h.expect(new Set(seen).size >= 3, `the ${nth} opening: it slides over several frames (${seen.slice(0, 12)})`);
    h.expect(seen[0] > 1, `the ${nth} opening: not seen at its place before it starts (${seen.slice(0, 4)})`);
    h.expect(Math.max(...seen) <= limit + 1, `the ${nth} opening: from ${Math.round(limit)} at most (${Math.max(...seen)})`);
    h.expect(seen.every((v, i) => i === 0 || v <= seen[i - 1] + 1), `the ${nth} opening: only up, no jump back (${seen.slice(0, 12)})`);
  }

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
};
