/**
 * e2e 5372 — the header never lets two texts be read in one place (#5372 п.2, #5377 п.2), every view, by testID, frame by frame:
 * С1 ДАНО длинное название сметы КОГДА экран открывается ТОГДА ни в одном кадре «⌄» / «?» не лежат на буквах и, показавшись, не прыгают;
 * С2 ДАНО смета клиента без контактов и «Компания → Сметы и оплата» КОГДА страницу крутят (скачком и по шагам, с «Уменьшить движение»
 *    и без) ТОГДА ни в одном кадре два слова строки шапки не лежат друг на друге, и слово строки не читается поверх страницы под ней.
 */
const DB = "octo.db.v5";

/** every frame: what is drawn in the screen's header — kept in `window.__head` when it is wrong */
function watch() {
  const state = (window.__head = { bad: [], marks: [] });
  const opacity = (n) => {
    let o = 1;
    for (let e = n; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none") return 0;
      o *= Number(s.opacity);
    }
    return o;
  };
  // the drawn rects of the words under `root`, cut by every ancestor that clips
  const words = (root) => {
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let w;
    while ((w = walk.nextNode())) {
      if (!w.textContent.trim() || opacity(w.parentElement) < 0.05) continue;
      const range = document.createRange();
      range.selectNodeContents(w);
      const rects = Array.from(range.getClientRects(), (r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }));
      for (let e = w.parentElement; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.overflowX === "visible" && s.overflowY === "visible") continue;
        const box = e.getBoundingClientRect();
        for (const r of rects) Object.assign(r, { l: Math.max(r.l, box.left), r: Math.min(r.r, box.right), t: Math.max(r.t, box.top), b: Math.min(r.b, box.bottom) });
      }
      for (const r of rects) if (r.r - r.l > 1 && r.b - r.t > 1) out.push({ ...r, node: w, text: w.textContent.trim() });
    }
    return out;
  };
  // by more than a hair: line boxes of neighbours touch
  const meet = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 4;
  const shown = (sel) => [...document.querySelectorAll(sel)].filter((n) => n.getClientRects().length && opacity(n.parentElement) > 0.05);
  // a jump by a script: the header hears of it from the web's scroll event, and the page under the row is looked at from then on —
  // two more frames; a finger moves the page a few points a frame. The specs' frames are a timer of the fake clock, not the browser's
  // own: on a busy machine one runs between `scrollTop = to` and the scroll event, a frame no browser paints (CHECKS §9 №227).
  // `toldAt` — when the page last heard of a scroll, by its own `Date`: see `scroll` below
  let jumped = 0;
  let waited = 0;
  document.addEventListener("scroll", (e) => { e.target.__told = e.target.scrollTop; state.toldAt = Date.now(); jumped = 2; }, true);
  const tick = () => {
    // the page stands where no scroll event has said yet; `state.box` — the scroller the spec moves
    const untold = !!state.box && state.box.scrollTop !== (state.box.__told || 0);
    waited = untold ? waited + 1 : 0;
    if (waited === 120) state.bad.push(`no scroll event for ${waited} frames after the page moved to ${state.box.scrollTop}`);
    const settling = untold || jumped > 0;
    if (jumped > 0) jumped--;
    for (const title of shown('[data-testid="screen-title"]')) {
      let big = title;
      while (big && !big.querySelector('[aria-label^="Справка: "]')) big = big.parentElement;
      if (!big) continue;
      const marks = [...big.querySelectorAll('[aria-label^="Справка: "], [aria-expanded]')].filter((m) => opacity(m) > 0.05).map((m) => m.getBoundingClientRect());
      const letters = words(title);
      for (const m of marks) if (letters.some((r) => meet(r, { l: m.left, r: m.right, t: m.top, b: m.bottom }))) state.bad.push(`a mark on the letters of «${title.textContent.trim()}» at x ${Math.round(m.left)}`);
      if (marks.length && letters.length) state.marks.push(marks.map((m) => Math.round(m.left)).join(","));
    }
    for (const row of shown('[data-testid="screen-head"]')) {
      const inRow = words(row);
      for (let i = 0; i < inRow.length; i++)
        for (let j = i + 1; j < inRow.length; j++) if (inRow[i].node !== inRow[j].node && meet(inRow[i], inRow[j])) state.bad.push(`«${inRow[i].text}» over «${inRow[j].text}» in the row`);
      const holder = row.parentElement.parentElement;
      const plate = holder.querySelector(':scope > [data-testid="screen-head-plate"]');
      if (settling || !plate || opacity(plate) > 0.99) continue;
      const under = words(holder.parentElement).filter((r) => r.b > 0);
      for (const a of inRow)
        for (const b of under) {
          if (row.contains(b.node)) continue;
          if (meet(a, b)) state.bad.push(`«${a.text}» over the page's «${b.text}», the plate at ${opacity(plate).toFixed(2)}, the page at ${state.box?.scrollTop}`);
        }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

exports.run = async (h) => {
  const p = h.page;
  await h.go("/estimate/e1");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  const long = "Замена электрического щита на двести ампер с заземлением, новыми автоматами и разводкой во всём доме и гараже";
  raw.db.estimates = raw.db.estimates.map((e) => (e.id === "e1" ? { ...e, title: long } : e));
  raw.db.customers = raw.db.customers.map((c) => (c.id === "c3" ? { ...c, phone: "", email: "", people: [] } : c));
  await h.seed(DB, raw);
  await p.addInitScript(watch);
  const read = () => p.evaluate(() => window.__head);
  const fail = (bad, at) => h.expect(!bad.length, `${at}: ${[...new Set(bad)].slice(0, 4).join("; ")} (${bad.length} frames)`);

  // С1: from the first frame — not h.go alone, whose waits end after the text is measured; the watcher was already there
  await h.go("/estimate/e1");
  let seen = await read();
  fail(seen.bad, "С1, opening");
  const places = [...new Set(seen.marks)];
  h.expect(places.length === 1, `С1: «?» stands in one place from the moment it shows (${places.join(" → ")})`);
  await h.shot("long-name");

  // С2: the page is scrolled by a script — a jump and small steps; the header's swap is watched frame by frame
  // react-native-web hands on a `scroll` that comes within 16 ms of the last one only 100 ms later (`scrollEventThrottle`, the
  // trailing end). The fake clock's `Date` stands still between its ticks, so on a busy machine two of the spec's jumps fall in one
  // such «moment» and the header hears of the second 6 frames late (CHECKS §9 №229). A jump — only after 100 ms of quiet
  const scroll = (y) =>
    p.evaluate(
      (to) =>
        new Promise((done) => {
          const go = () => {
            if (Date.now() - (window.__head.toldAt ?? 0) <= 100) return requestAnimationFrame(go);
            const title = [...document.querySelectorAll('[data-testid="screen-title"]')].find((n) => n.getClientRects().length);
            let box = title;
            while (box && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
            // not `scrollTo`: react-native-web gives the node its own, with (y, x) the other way round
            window.__head.box = box;
            if (box) box.scrollTop = to;
            done();
          };
          go();
        }),
      y,
    );
  // drawn frames, not a sleep: longer than the header's fade (`durFast`)
  const frames = (n = 24) => p.evaluate((count) => new Promise((done) => { let i = 0; const next = () => (++i < count ? requestAnimationFrame(next) : done()); requestAnimationFrame(next); }), n);
  for (const motion of ["reduce", "no-preference"]) {
    await p.emulateMedia({ reducedMotion: motion });
    for (const [at, shot] of [["/estimate/e6", "estimate"], ["/company/documents", "settings"]]) {
      await h.go(at);
      await p.evaluate(() => (window.__head.bad.length = 0));
      for (const y of [300, 0, 76, 0]) {
        await scroll(y);
        if (y === 76) await h.shot(`${shot}-${motion}-76`);
        await frames();
      }
      for (let y = 8; y <= 136; y += 8) {
        await scroll(y);
        await frames(5);
      }
      await frames();
      seen = await read();
      fail(seen.bad, `С2 ${at}, motion ${motion}`);
    }
  }
};
