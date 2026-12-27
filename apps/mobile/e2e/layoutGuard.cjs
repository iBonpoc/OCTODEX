/**
 * #4803 этап 1 (founder 19.12: «чтобы везде были проверки, чтобы приложение выглядело аккуратно»): one layout guard for EVERY screen of
 * every spec. `h.go` (e2e/h.cjs) calls `after()` once the screen is quiet; the page is measured in the browser (`collect`, plain
 * measurements, no verdicts), and `verdict` — a pure function, tested on synthetic measurements (test/layoutGuard.test.ts) — turns them
 * into findings:
 *   hscroll     the page scrolls sideways, or a block reaches past the screen's side (#5087: the screen's own scroller cuts it off, so the
 *               page's scrollWidth does not change) — not the content of a horizontal scroller, nor what a box inside the screen clips
 *   ellipsis    a text cut with «…» (one line: text-overflow; several: line-clamp) — except the whitelist (testID + reason + task number)
 *   overlap     two buttons/links/fields cover each other (neither inside the other)
 *   underbar    after scrolling to the end, the last content sits under a bottom bar: the tab bar however it is positioned (#5087), a
 *               fixed/sticky bar, or an absolute one with something to press (the action bar of Screen `footer`)
 *   hit         a pressable whose VISIBLE size is under the smallest button (32): the touch zone 44 of a 40 button is a hitSlop the DOM does not show
 *   field       an input whose frame's height is not the token's (phone 44 / wide 40)
 *   (an element hidden by an ancestor's overflow — a folded card head, a sidebar scrolled inside its rail — is not measured; the tab bar and
 *    the sidebar are «fixed»; a textarea is not checked against the one-line field; the sidebar's labels are not «edge»: night of 20.12, #4803)
 *   edge        text closer to the screen's side than the rhythm's side padding (16)
 * Modes (E2E_LAYOUT): off (default; also on a PR) | report (the nightly: prints a summary by ROUTE, writes e2e/out/layout-report.json,
 * never fails; E2E_LAYOUT_STRICT=<kinds> makes those kinds throw from h.go even here) | strict (a finding throws from h.go). The numbers are the tokens' (size.hitMin, component.field, rhythm.screen):
 * test/layoutGuard.test.ts compares TOKENS below with packages/design-tokens (the .cjs cannot import the TS), like mirror.test.ts.
 */
const fs = require("node:fs");
const path = require("node:path");

const TOKENS = { hit: 44, fieldPhone: 44, fieldWide: 40, screenSide: 16, phoneMax: 819, visibleMin: 32 };
const KINDS = ["hscroll", "ellipsis", "overlap", "underbar", "hit", "field", "edge"];
const TOL = 1;

const mode = (env = process.env) => (["report", "strict"].includes(env.E2E_LAYOUT) ? env.E2E_LAYOUT : "off");

/** #4803 (night of 20.12, lead's decision): in `report` mode these kinds still FAIL the run (E2E_LAYOUT_STRICT=hscroll,underbar,field): they were 0 or ghosts only */
const strictKinds = (env = process.env) => String(env.E2E_LAYOUT_STRICT || "").split(",").map((k) => k.trim()).filter((k) => KINDS.includes(k));

/** the whitelist: every entry has a kind, a testId, a reason and a task number — an entry without them is an error */
function loadWhitelist(file = path.join(__dirname, "layoutWhitelist.json")) {
  const list = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const e of list) {
    if (!KINDS.includes(e.kind) || !e.testId || !String(e.reason || "").trim() || !Number.isInteger(e.task)) {
      throw new Error(`layoutWhitelist.json: an entry needs kind, testId, reason and task (a number): ${JSON.stringify(e)}`);
    }
  }
  return list;
}

/** the route of a url, ids folded: /clients/c12?x=1 → /clients/:id */
function routeOf(url) {
  let p;
  try { p = new URL(url).pathname; } catch { p = String(url); }
  return p.split("/").map((s) => (/^(?:[a-z]{0,3}[-_]?\d+[\w-]*|[0-9a-f]{8}-[0-9a-f-]{20,})$/i.test(s) ? ":id" : s)).join("/") || "/";
}

const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** raw measurements → findings [{kind, testId, text, detail}] (whitelisted ones are dropped) */
function verdict(m, whitelist = []) {
  const out = [];
  const allowed = (kind, testId) => whitelist.some((e) => e.kind === kind && e.testId === testId);
  const add = (kind, testId, text, detail) => { if (!allowed(kind, testId)) out.push({ kind, testId: testId || "", text: String(text || "").slice(0, 40), detail }); };
  if (m.scrollW > m.vw + TOL) add("hscroll", "", "", `the page is ${m.scrollW}px wide in ${m.vw}px`);
  for (const e of m.wide || []) add("hscroll", e.testId, e.text, `a block at ${Math.round(e.x)}…${Math.round(e.r)} of ${m.vw}`);
  for (const e of m.ellipsis || []) add("ellipsis", e.testId, e.text, "cut with «…»");
  const it = m.interactive || [];
  for (let i = 0; i < it.length; i++) {
    for (let j = i + 1; j < it.length; j++) {
      const a = it[i], b = it[j];
      if (a.contains.includes(j) || b.contains.includes(i)) continue;
      if (a.fixed !== b.fixed) continue; // a fixed bar / badge floats over scrolling content by design (the content under it is the «underbar» check)
      const area = inter(a, b);
      const small = Math.min(a.w * a.h, b.w * b.h);
      const large = Math.max(a.w * a.h, b.w * b.h);
      if (area >= 0.9 * small && large > 1.5 * small) continue; // a row-wide pressable under its own buttons (a stretched overlay): not a collision
      if (area > 4 && area > 0.1 * small) add("overlap", a.testId || b.testId, `${a.text} × ${b.text}`, `${Math.round(area)} px² overlap`);
    }
  }
  for (const a of it) {
    if (a.tag === "TEXTAREA") continue; // a multi-line field: its height is its rows, not the one-line field token (#4803, night of 20.12)
    if (a.field) {
      const want = m.vw <= TOKENS.phoneMax ? TOKENS.fieldPhone : TOKENS.fieldWide;
      const off = (a.fieldH ?? a.h) - want;
      // with the system's bigger text a field grows with its words (`minHeight`, DS §4.3): only a lower one is wrong
      if (m.bigText ? off < -TOL : Math.abs(off) > TOL) add("field", a.testId, a.text, `height ${Math.round(a.fieldH ?? a.h)} ≠ token ${want}`);
    } else if (Math.min(a.w, a.h) < TOKENS.visibleMin - TOL) add("hit", a.testId, a.text, `${Math.round(a.w)}×${Math.round(a.h)} visible < ${TOKENS.visibleMin} (zone ${TOKENS.hit})`);
  }
  if (m.underbar && m.underbar.lastBottom > m.underbar.barTop + TOL) add("underbar", m.underbar.barTestId, "", `the last content ends ${Math.round(m.underbar.lastBottom - m.underbar.barTop)} px under the bar`);
  for (const t of m.texts || []) {
    if (t.x < TOKENS.screenSide - TOL || t.r > m.vw - TOKENS.screenSide + TOL) add("edge", t.testId, t.text, `text at ${Math.round(t.x)}…${Math.round(t.r)} of ${m.vw}`);
  }
  return out;
}

/** runs in the page: plain measurements, no verdicts. `{ only: "wide" }` — just the width of the screen (08-layouts: no scrolling) */
async function collect(opts) {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0" && !el.closest('[aria-hidden="true"],[inert]');
  };
  // #4803 (night of 20.12: 64% of the findings were ghosts): the part of the element that an ancestor's overflow lets through. A folded card head
  // (height 0, overflow hidden), a sidebar list scrolled out of its rail — their elements have a rect but nobody sees them. A fixed element is
  // not clipped by its ancestors.
  const clipFrac = (el) => {
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    if (!area) return 0;
    if (getComputedStyle(el).position === "fixed") return 1;
    let x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom;
    for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const ox = cs.overflowX !== "visible", oy = cs.overflowY !== "visible";
      if (!ox && !oy) continue;
      const q = n.getBoundingClientRect();
      if (ox) { x1 = Math.max(x1, q.left); x2 = Math.min(x2, q.right); }
      if (oy) { y1 = Math.max(y1, q.top); y2 = Math.min(y2, q.bottom); }
    }
    return (Math.max(0, x2 - x1) * Math.max(0, y2 - y1)) / area;
  };
  const tid = (el) => (el.closest("[data-testid]") || {}).dataset?.testid || "";
  const lab = (el) => (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ");
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const inView = (r) => r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  // #5087: blocks that reach past the screen's side. Every Screen's scroller is overflow-x hidden, so such a block is cut off and the page
  // does not scroll. Excused: the content of a horizontal scroller, what a box that itself ends inside the screen clips (a card), and a box
  // that shows nothing (the measuring layer of FitText). Only the outermost block of a subtree is named.
  const past = (el, r, right) => {
    for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX === "visible") continue;
      if (cs.touchAction === "none") return false; // a pan surface (the drawing canvas): its content is meant to be larger and follows the finger
      // (CSS makes both axes auto when one is: a horizontal scroller is one that does not scroll down)
      if (/(auto|scroll)/.test(cs.overflowX) && (!/(auto|scroll)/.test(cs.overflowY) || n.scrollHeight <= n.clientHeight + 4)) return false;
      // a backdrop layer (the ground gradient, sized to the window, clipped to the screen beside the side menu): nothing to press either way
      if (cs.pointerEvents === "none" && getComputedStyle(el).pointerEvents === "none") return false;
      const q = n.getBoundingClientRect();
      if (right ? q.right < vw - 1 : q.left > 1) return false;
    }
    return right ? r.right > vw + 1 : r.left < -1;
  };
  // Wholly past the screen's side: a closed panel or a page beside is placed there (absolute / fixed / moved); what the layout itself
  // pushed there (a button at the end of a too wide row) is not.
  const parked = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const q = n.getBoundingClientRect();
      if (q.right > 0 && q.left < vw) return false;
      const cs = getComputedStyle(n);
      if (cs.position === "absolute" || cs.position === "fixed" || cs.transform !== "none") return true;
    }
    return false;
  };
  // Only what a person can see or press counts: an empty box that paints nothing (a measuring layer, a layout wrapper) cuts nothing off.
  const seen = (el) => {
    if (el.matches('button, a[href], [role="button"], input, textarea, select, img, svg, canvas, video, iframe')) return true;
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return true;
    const cs = getComputedStyle(el);
    return cs.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor) || ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs[`border${s}Width`]) > 0);
  };
  const wide = [];
  const wideEls = [];
  for (const el of document.querySelectorAll("body *")) {
    if (el.ownerSVGElement) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 && r.left >= -1) continue;
    if (r.bottom <= 0 || r.top >= vh || ((r.right <= 0 || r.left >= vw) && parked(el))) continue;
    if (!vis(el) || !seen(el) || wideEls.some((w) => w.contains(el)) || !(past(el, r, true) || past(el, r, false))) continue;
    wideEls.push(el);
    wide.push({ x: r.left, r: r.right, testId: tid(el), text: lab(el) });
  }
  if (opts && opts.only === "wide") return { vw, vh, scrollW: document.documentElement.scrollWidth, wide };
  const out = { vw, vh, scrollW: document.documentElement.scrollWidth, wide, ellipsis: [], interactive: [], texts: [], bigText: (globalThis.__octoFontScale || 1) > 1 };
  const leaf = [...document.querySelectorAll("body *")].filter((el) => el.children.length === 0 && el.textContent.trim() && vis(el) && clipFrac(el) >= 0.5);
  for (const el of leaf) {
    const cs = getComputedStyle(el);
    const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== "none";
    if ((cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) || (clamp && el.scrollHeight > el.clientHeight + 1)) out.ellipsis.push({ text: el.textContent.trim(), testId: tid(el) });
    const r = el.getBoundingClientRect();
    let sideScroller = false;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1) { sideScroller = true; break; }
    }
    if (inView(r) && !sideScroller && !el.closest('[data-testid="tab-bar"],[data-testid="side-nav"]')) out.texts.push({ x: r.left, r: r.right, text: el.textContent.trim(), testId: tid(el) });
  }
  const els = [...document.querySelectorAll('button, a[href], [role="button"], [role="link"], [role="tab"], [role="switch"], input:not([type="hidden"]), textarea, select')].filter((el) => vis(el) && inView(el.getBoundingClientRect()) && clipFrac(el) >= 0.9);
  out.interactive = els.map((el) => {
    const r = el.getBoundingClientRect();
    // #5481: the token is the FRAME's height; the app's input lies inside the frame's border (1 + 1), so the frame it fills is measured
    const box = el.parentElement, edge = box ? parseFloat(getComputedStyle(box).borderTopWidth) + parseFloat(getComputedStyle(box).borderBottomWidth) : 0;
    const frameH = box ? box.getBoundingClientRect().height : 0;
    const fieldH = el.tagName === "INPUT" && edge > 0 && Math.abs(frameH - edge - r.height) <= 1 ? frameH : undefined;
    return { x: r.x, y: r.y, w: r.width, h: r.height, fieldH, text: lab(el), testId: tid(el), field: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName), tag: el.tagName, fixed: !!el.closest('[data-testid="tab-bar"],[data-testid="side-nav"]') || (() => { for (let n = el; n && n !== document.body; n = n.parentElement) if (['fixed', 'sticky'].includes(getComputedStyle(n).position)) return true; return false; })(), contains: els.map((o, k) => (o !== el && el.contains(o) ? k : -1)).filter((k) => k >= 0) };
  });
  // the end of the longest scroll area against the bar at the bottom
  const boxed = (el) => ({ el, r: el.getBoundingClientRect() });
  const atBottom = (b) => b.r.bottom >= vh - 1 && b.r.height < vh / 3 && b.r.width > vw / 2;
  const all = [...document.querySelectorAll("body *")];
  const fixedBars = all.filter((el) => ["fixed", "sticky"].includes(getComputedStyle(el).position) && vis(el)).map(boxed).filter(atBottom);
  // #5087: the app's tab bar is `position: relative` in an absolute wrapper, and the action bar of Screen `footer` is absolute: neither is
  // fixed/sticky. The tab bar is named by its testID (with the queue's line beside it); its wrapper is left out (its top is a see-through
  // fade). An absolute bar counts only with something to press in it (a fade or a backdrop is not a bar).
  const tabBars = [...document.querySelectorAll('[data-testid="tab-bar"]')].filter(vis);
  const lines = tabBars.flatMap((t) => [...t.parentElement.querySelectorAll('[data-testid="queue-line"]')].filter(vis));
  const pressable = 'button, a[href], [role="button"], [role="tab"], input';
  const absoluteBars = all.filter((el) => getComputedStyle(el).position === "absolute" && vis(el) && !el.querySelector('[data-testid="tab-bar"]') && [...el.querySelectorAll(pressable)].some(vis));
  const laidBars = [...[...tabBars, ...lines].map(boxed).filter((b) => b.r.top > vh / 2 && b.r.width > vw / 2), ...absoluteBars.map(boxed).filter(atBottom)];
  const areas = all.filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4 && vis(el)).sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth);
  if (areas.length) {
    const area = areas[0];
    const q = area.getBoundingClientRect();
    const layer = (el) => el.closest('[aria-modal="true"]'); // a sheet's buttons are not a bar over the page under the sheet
    const bars = [...fixedBars, ...laidBars.filter((b) => !area.contains(b.el) && !b.el.contains(area) && layer(b.el) === layer(area) && b.r.left < q.right && b.r.right > q.left)].sort((a, b) => a.r.top - b.r.top);
    if (bars.length) {
      const before = area.scrollTop;
      area.scrollTop = area.scrollHeight;
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const bar = bars[0];
      // only what is seen, as everywhere in the guard (#4803): not a folded block, a card turned away in a carousel or a faded layer
      const faded = (el) => { for (let n = el; n && n !== area; n = n.parentElement) if (getComputedStyle(n).opacity === "0") return true; return false; };
      const inside = [...area.querySelectorAll("*")].filter((el) => el.children.length === 0 && el.textContent.trim() && vis(el) && !faded(el) && clipFrac(el) >= 0.5 && !bar.el.contains(el));
      const lastBottom = Math.max(0, ...inside.map((el) => el.getBoundingClientRect().bottom));
      out.underbar = { lastBottom, barTop: bar.r.top, barTestId: tid(bar.el) };
      area.scrollTop = before;
    }
  }
  return out;
}

const FOUND = [];

/** called from h.go after the screen is quiet; `label` is the spec run (file-width-theme) */
async function after(page, label, env = process.env) {
  const m = mode(env);
  if (m === "off") return [];
  let findings = [];
  try {
    const raw = await page.evaluate(collect);
    findings = verdict(raw, loadWhitelist());
    const route = routeOf(page.url());
    for (const f of findings) FOUND.push({ route, label, ...f });
  } catch (e) {
    FOUND.push({ route: "(guard)", label, kind: "error", testId: "", text: "", detail: String(e.message || e).slice(0, 120) });
  }
  const sk = strictKinds(env);
  const failing = m === "strict" ? findings : findings.filter((f) => sk.includes(f.kind));
  if (failing.length) throw new Error(`layout: ${failing.map((f) => `${f.kind} ${f.testId || f.text} (${f.detail})`).join("; ")}`);
  return findings;
}

/** the findings grouped by ROUTE with the count per kind (so the morning can hand a screen to its zone) */
function summarize(found = FOUND) {
  const routes = new Map();
  for (const f of found) {
    const r = routes.get(f.route) || { route: f.route, total: 0, kinds: {}, examples: new Set(), specs: new Set() };
    const key = `${f.kind}|${f.testId}|${f.text}`;
    if (!r.examples.has(key)) { r.examples.add(key); r.total++; r.kinds[f.kind] = (r.kinds[f.kind] || 0) + 1; }
    r.specs.add(f.label.split("-")[0]);
    routes.set(f.route, r);
  }
  return [...routes.values()].sort((a, b) => b.total - a.total || a.route.localeCompare(b.route)).map((r) => ({ route: r.route, total: r.total, kinds: r.kinds, specs: [...r.specs].slice(0, 5) }));
}

function lines(summary) {
  return summary.map((r) => `- \`${r.route}\` — ${r.total}: ${Object.entries(r.kinds).map(([k, n]) => `${k} ${n}`).join(", ")} (спеки: ${r.specs.join(", ")})`);
}

/** end of the run: stdout, e2e/out/layout-report.json, the run summary; never fails the run */
function report({ out, summaryFile, log = console.log } = {}, found = FOUND) {
  if (!found.length) return [];
  const s = summarize(found);
  const text = lines(s);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "layout-report.json"), JSON.stringify({ routes: s, findings: found }, null, 2));
  if (summaryFile) fs.appendFileSync(summaryFile, `\n### Раскладка экранов (#4803): ${s.length} маршрутов с находками\n${text.join("\n")}\n`);
  log(`\nlayout report: ${s.length} routes with findings`);
  for (const l of text.slice(0, 30)) log(l);
  return s;
}

module.exports = { TOKENS, KINDS, mode, strictKinds, loadWhitelist, routeOf, verdict, collect, after, summarize, lines, report, FOUND };
