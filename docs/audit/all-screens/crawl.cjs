/**
 * Автоматический обход демо-приложения: нажимает всё нажимаемое от каждого раздела и снимает новые экраны и окна.
 * Сборка: cd apps/mobile && npx expo export -p web
 *   node docs/audit/all-screens/crawl.cjs [--minutes=9.5] [--workers=2]   # куском; повторный запуск продолжает
 *   node docs/audit/all-screens/crawl.cjs --role=tech|dispatcher          # после владельца: только отличия мастера / офиса
 *   node docs/audit/all-screens/crawl.cjs --report                        # map.csv, coverage.md, inventory-match.csv
 * Итог — crawl/ (снимки NNNN.png, map.csv, coverage.md, inventory-match.csv). Состояние — crawl/state.json.
 * Опись для сверки читается из git: origin/claude/5151-inventory:docs/audit/one-look/*.csv
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ROOT = path.resolve(__dirname, "../../..");
const E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { settle, appReady } = require(path.join(E2E, "settle.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
const MINUTES = Number(opt("minutes", 9.5));
const WORKERS = Number(opt("workers", 2));
const OUT = path.join(__dirname, "crawl");
// владелец — полный обход (state.json); мастер и офис (--role=tech|dispatcher) — только отличия от владельца
const ROLE = opt("role", "director");
const ROLE_RU = { director: "владелец", tech: "мастер", dispatcher: "офис" };
const stateFile = (r) => path.join(OUT, r === "director" ? "state.json" : `state-${r}.json`);
const STATE = stateFile(ROLE);
const LIMIT = { depth: ROLE === "director" ? 9 : 6, states: ROLE === "director" ? 3000 : 900, bytes: 300e6, perRoute: ROLE === "director" ? 70 : 25, perGroup: 4 };
const W = 390, H = 844;

const ROOTS = [
  ["glavnaya", "/"], ["kalendar", "/plan"], ["klienty", "/clients"], ["dengi", "/invoice"], ["lidy", "/leads?tab=leads"], ["eshche", "/more"],
  ["soobshcheniya", "/messages"], ["raboty", "/jobs"], ["zadachi", "/tasks"], ["smety", "/estimates"], ["katalog", "/catalog"],
  ["zakupki", "/purchase-orders"], ["oplaty", "/payments"], ["otchety", "/reports"], ["rashody", "/money"], ["komanda", "/team"],
  ["kompaniya", "/company"], ["profil", "/settings/profile"], ["pomoshch", "/help"], ["gutters", "TAB:tab-module-gutters-list"],
];

// ---------- в странице ----------
function scan() {
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0 || a.getAttribute("aria-hidden") === "true" || a.inert) return false;
    }
    return true;
  };
  document.querySelectorAll("[data-crawl]").forEach((e) => e.removeAttribute("data-crawl"));
  const overlays = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')].filter(visible);
  const top = overlays.length ? overlays[overlays.length - 1] : null;
  const scope = top || document.body;
  const ROLE = /^(button|tab|switch|checkbox|radio|link|menuitem|menuitemradio|menuitemcheckbox|combobox|option|slider)$/;
  const all = [...scope.querySelectorAll("*")];
  const toast = [...document.querySelectorAll('[data-testid="toast"]')].filter(visible);
  toast.forEach((t) => { if (!scope.contains(t)) all.push(...t.querySelectorAll("*")); });
  const isClick = (e) => {
    const role = e.getAttribute("role");
    if (role && ROLE.test(role)) return true;
    if (e.tagName === "BUTTON" || (e.tagName === "A" && e.getAttribute("href"))) return true;
    if (e.tagName === "INPUT" && (e.readOnly || /checkbox|radio|button/.test(e.type))) return true;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) return e.tagName === "SELECT";
    if (getComputedStyle(e).cursor !== "pointer") return false;
    if (e.parentElement && getComputedStyle(e.parentElement).cursor === "pointer") return false;
    if (e.closest('button,[role="button"],[role="tab"],[role="link"],[role="switch"],[role="checkbox"],[role="radio"],[role="menuitem"]')) return false;
    return true;
  };
  const els = [];
  let i = 0;
  for (const e of all) {
    if (!isClick(e) || !visible(e)) continue;
    // контейнер с ролью, внутри которого свои кнопки и нет своего действия (radiogroup и т.п.), ролью не ловится
    const r = e.getBoundingClientRect();
    let occluded = false;
    const pts = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5]];
    const inView = r.left + r.width / 2 >= 0 && r.left + r.width / 2 <= innerWidth && r.top + r.height / 2 >= 0 && r.top + r.height / 2 <= innerHeight;
    if (inView) occluded = !pts.some(([fx, fy]) => { const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); return hit && (e === hit || e.contains(hit) || hit.contains(e)); });
    const id = i++;
    e.setAttribute("data-crawl", String(id));
    els.push({
      id, occluded,
      role: e.getAttribute("role") || e.tagName.toLowerCase(),
      tid: e.getAttribute("data-testid") || "",
      name: (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim().slice(0, 200),
      text: (e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 120),
      disabled: e.getAttribute("aria-disabled") === "true" || !!e.disabled,
      on: e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-checked") === "true",
      expanded: e.getAttribute("aria-expanded"),
    });
  }
  const line = (n) => (n.innerText || "").split("\n").map((x) => x.trim()).find(Boolean) || "";
  const titles = overlays.map((o) => {
    const h = o.querySelector('[role="heading"], h1, h2, h3');
    return (o.getAttribute("aria-label") || (h && line(h)) || line(o)).slice(0, 60);
  });
  const heading = [...scope.querySelectorAll('[role="heading"], h1, h2')].filter(visible)[0];
  const testids = [...new Set([...document.querySelectorAll("[data-testid]")].filter(visible).map((e) => e.getAttribute("data-testid")))];
  return {
    els, titles, heading: heading ? line(heading).slice(0, 60) : line(scope).slice(0, 60),
    text: (scope.innerText || "").slice(0, 8000),
    toast: toast.map((t) => t.innerText.replace(/\s+/g, " ").slice(0, 100)).join(" "),
    testids,
    placeholders: [...scope.querySelectorAll("input,textarea")].filter(visible).map((e) => e.getAttribute("placeholder") || e.getAttribute("aria-label") || "").filter(Boolean),
    env: ["lang", "role", "theme"].map((k) => localStorage.getItem(`octo.${k}.v1`)).join(" "),
  };
}

// ---------- ключи ----------
const STATUS = /не оплачен|частично|просроч|черновик|отправлен|одобрен|отклон[её]н|оплачен|запланирован|в пути|на месте|в работе|заверш[её]н|готов|отмен[её]н|ждёт|без мастера|опаздывает|в архиве|должн|без чека|аннулирован|подписан|получен|заказан|доставлен|потерян|выигран|новый|новая|оценк|VIP|лид|выезд|смета|сч[её]т|работа|заказ|клиент/gi;
const idless = (s) => s.split(/[-_:]/).map((p) => (/\d/.test(p) || /^[0-9a-f]{8,}$/i.test(p) ? "*" : p)).join("-");
function norm(name) {
  let s = name.replace(/\d+([.,:]\d+)*/g, "#");
  if (/[а-яё]/i.test(s) || /#/.test(s)) s = s.replace(/[A-Za-z][A-Za-z'’.]*([ ,]+[A-Za-z][A-Za-z'’.]*)*/g, "N");
  return s;
}
function elKey(e) {
  const base = e.tid ? idless(e.tid) : e.role;
  let label = norm(e.name);
  if (label.length > 45) label = [...new Set((e.name.match(STATUS) || []).map((x) => x.toLowerCase()))].sort().join("+") || label.slice(0, 20);
  return `${base}|${label}`;
}
const routeOf = (url) => {
  const u = new URL(url);
  const p = u.pathname.split("/").map((x, i) => (i > 1 && (/\d/.test(x) || x.length > 20) ? ":id" : x)).join("/") || "/";
  const q = [...u.searchParams].map(([k, v]) => `${k}=${/\d/.test(v) ? ":" : v}`).filter((x) => x.startsWith("tab=")).sort().join("&");
  return p + (q ? `?${q}` : "");
};
const isGlobal = (e) => /^(tab-|hdr-search|hdr-avatar|home-profile|home-bell|back-|hdr-parent|sheet-close|tabbar)/.test(e.tid) || /^(Закрыть|Отмена|Назад)$/.test(e.name);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
function describe(snap, url) {
  const route = routeOf(url);
  const titles = snap.titles.map(norm).join(">");
  const sel = snap.els.filter((e) => e.on && e.role === "tab" && !e.tid.startsWith("tab-")).map(elKey).sort().join(",");
  const place = titles && !/(^|>)N/.test(titles) ? "окно" : route;
  const ctx = `${place}§${titles}§${sel ? hash(sel) : ""}`;
  const keys = [...new Set(snap.els.map((e) => `${elKey(e)}${e.on ? "+" : ""}${e.disabled ? "x" : ""}`))].sort().join(";");
  const sig = hash(`${place}§${titles}§${keys}§${snap.toast ? norm(snap.toast) : ""}`);
  return { route, ctx, sig };
}

// ---------- состояние обхода ----------
fs.mkdirSync(OUT, { recursive: true });
let S = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : null;
if (!S) S = { queue: (ROLE === "director" ? ROOTS : ROOTS.filter(([n]) => ["glavnaya", "lidy", "klienty", "kalendar", "gutters", "smety", "raboty", "eshche"].includes(n))).map(([section, url], i) => ({ section, si: i, root: url, path: [], from: null })), states: [], sigs: {}, claimed: {}, found: {}, rows: [], bytes: 0, seconds: 0, stopped: "" };
const save = (running) => { fs.writeFileSync(`${STATE}.tmp`, JSON.stringify({ ...S, queue: [...running, ...S.queue] })); fs.renameSync(`${STATE}.tmp`, STATE); writeMap(); };
const CARDS = ROLE === "director"
  ? [/^\/client\/:id/, /^\/module\/gutters/, /^\/lead\/:id/, /^\/estimate\/:id/, /^\/job\/:id/]
  : [/^\/lead\/:id/, /^\/client\/:id/, /^\/property/, /^\/visit\/:id/, /^\/module\/gutters/, /^\/estimate\/:id/, /^\/job\/:id/];
const rank = (t) => { if (!t.from) return -1; const i = CARDS.findIndex((re) => re.test(S.states[t.from - 1].route)); return i < 0 ? CARDS.length : i; };
const rootUrls = new Set(ROOTS.map(([, u]) => u.split("?")[0]));

async function crawl() {
  const srv = await serveDist(path.join(ROOT, "apps/mobile/dist"));
  const browser = await chromium.launch();
  const t0 = Date.now();
  const deadline = t0 + MINUTES * 60e3;
  const running = new Map();

  async function fresh(w) {
    if (w.ctx) await w.ctx.close().catch(() => {});
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, locale: "en-US", reducedMotion: "reduce" });
    await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
    await ctx.addInitScript((role) => {
      window.__ext = [];
      window.open = (u) => { window.__ext.push(`открыть ${u}`); return null; };
      window.print = () => window.__ext.push("печать");
      navigator.share = async () => { window.__ext.push("поделиться"); };
      localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
      if (localStorage.getItem("octo.lang.v1")) return;
      for (const [k, v] of [["lang", "ru"], ["role", role], ["theme", "dark"], ["devMode", true]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
      localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
    }, ROLE);
    await ctx.route((u) => /^https?:/.test(u.href) && !u.href.startsWith(srv.base), (r) => r.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    w.notes = [];
    page.on("pageerror", (e) => w.notes.push(`ошибка страницы: ${e.message.slice(0, 120)}`));
    page.on("filechooser", () => w.notes.push("выбор файла"));
    page.on("dialog", (d) => { w.notes.push(`системное окно: ${d.message().slice(0, 100)}`); d.accept().catch(() => {}); });
    page.on("download", (d) => w.notes.push(`скачивание ${d.suggestedFilename()}`));
    ctx.on("page", (p) => { if (p !== page) { w.notes.push("новая вкладка"); p.close().catch(() => {}); } });
    w.ctx = ctx; w.page = page;
  }

  const quiet = (page) => settle(page, { quietMs: 200, maxMs: 2200 }).catch(() => {});
  async function grow(page) {
    for (let i = 0; i < 3; i++) {
      const extra = await page.evaluate(() => {
        const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0);
        const root = modals.length ? modals[modals.length - 1] : document.body;
        let max = 0;
        for (const e of [root, ...root.querySelectorAll("*")]) {
          if (e.clientHeight < 200 || e.clientWidth < 200 || e.scrollHeight - e.clientHeight <= max) continue;
          if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) max = e.scrollHeight - e.clientHeight;
        }
        return max;
      });
      const h = page.viewportSize().height;
      if (extra < 8 || h >= 4500) break;
      await page.setViewportSize({ width: W, height: Math.min(4500, h + extra) });
      await quiet(page);
    }
  }
  async function look(page) {
    await quiet(page);
    const toastNow = await page.locator('[data-testid="toast"]').count();
    let early = null;
    if (toastNow) early = await page.screenshot().catch(() => null);
    await grow(page);
    const snap = await page.evaluate(scan);
    return { snap, early, ...describe(snap, page.url()) };
  }
  async function click(w, el) {
    await w.page.locator(`[data-crawl="${el.id}"]`).click({ timeout: 2500 });
    await w.page.setViewportSize({ width: W, height: H });
  }
  const match = (els, step) =>
    els.filter((e) => e.tid === step.tid && e.name === step.name)[step.n] ||
    els.find((e) => e.tid === step.tid && e.name === step.name) ||
    els.find((e) => elKey(e) === step.k);

  async function replay(w, task) {
    await fresh(w);
    const { page } = w;
    const tab = task.root.startsWith("TAB:") ? task.root.slice(4) : null;
    await page.goto(srv.base + (tab ? "/" : task.root));
    await appReady(page);
    await quiet(page);
    if (tab) { await page.getByTestId(tab).click(); await quiet(page); }
    let cur = await look(page);
    for (const step of task.path) {
      const el = match(cur.snap.els, step);
      if (!el) throw new Error(`не воспроизвелось: нет «${step.name.slice(0, 40)}»`);
      await click(w, el);
      cur = await look(page);
    }
    return cur;
  }

  /** новое состояние → снимок и задачи на всё, что ещё не нажимали */
  async function register(w, task, cur) {
    const { snap } = cur;
    const id = S.states.length + 1;
    S.sigs[cur.sig + (task.variant || "")] = id;
    const file = `${String(id).padStart(4, "0")}.png`;
    const title = snap.titles.length ? snap.titles[snap.titles.length - 1] : snap.heading;
    const st = { id, sig: cur.sig, route: cur.route, title, window: snap.titles.join(" > "), file, depth: task.path.length, section: task.section, root: task.root, path: task.path.map((p) => p.name.slice(0, 60) || p.tid), els: snap.els.map((e) => [e.tid, e.name.slice(0, 120)]), testids: snap.testids, ph: snap.placeholders, text: snap.text, toast: snap.toast };
    S.states.push(st);
    if (OWNER) { st.diff = diffOf(st); st.file = st.diff ? `${ROLE}-${file}` : ""; }
    if (st.file) {
      let buf = cur.early;
      if (!buf) buf = await w.page.screenshot({ timeout: 15000 }).catch(() => null);
      if (buf) { fs.writeFileSync(path.join(OUT, st.file), buf); S.bytes += buf.length; } else st.file = "";
    }

    // где не идём вглубь
    let why = "";
    const otherRoot = cur.route !== "/" && !task.root.startsWith(cur.route.split("?")[0]) && !snap.titles.length && rootUrls.has(cur.route.split("?")[0]) && task.path.length > 0;
    if (task.path.length >= LIMIT.depth) why = "предел глубины";
    else if (cur.route.startsWith("/settings/design-system")) why = "витрина дизайн-системы (не экран продукта)";
    else if (snap.env !== `"ru" "${ROLE}" "dark"`) why = "сменён язык, роль или тема — другая съёмка";
    else if (OWNER && !st.diff && task.path.length >= 3 && !CARDS.some((re) => re.test(cur.route))) why = "как у владельца";
    else if (otherRoot) why = "экран другого раздела — обходится от своего корня";
    else if (S.states.filter((s) => s.route === cur.route).length > LIMIT.perRoute) why = "предел состояний на один адрес";
    st.stop = why;

    const seen = {};
    const group = {};
    for (const e of snap.els) {
      const k = elKey(e);
      const n = (seen[`${e.tid}|${e.name}`] = (seen[`${e.tid}|${e.name}`] ?? -1) + 1);
      const ck = `${isGlobal(e) ? "global" : cur.ctx}¦${k}`;
      const f = (S.found[ck] ||= { state: id, route: cur.route, window: snap.titles.join(" > "), name: e.name.slice(0, 120), tid: e.tid, role: e.role, count: 0, status: "" });
      f.count++;
      if (S.claimed[ck]) continue;
      if (why) { f.status ||= why; continue; }
      if (e.disabled) { f.status = "выключено (нужен ввод или условие)"; continue; }
      if (e.occluded) { f.status = "перекрыто другим слоем"; continue; }
      if (e.role === "slider") { f.status = "ползунок (тянуть, а не нажимать)"; continue; }
      if (e.on && /^(tab|radio)$/.test(e.role)) { f.status = "уже выбрано (это и есть текущий снимок)"; continue; }
      // однотипные (образцы цвета, пункты чек-листа, чипы): из одной группы на экране — не больше нескольких
      const g = e.tid ? `${idless(e.tid)}|${e.role}` : /^(radio|checkbox|switch|option)$/.test(e.role) ? e.role : "";
      if (g && (group[g] = (group[g] || 0) + 1) > LIMIT.perGroup) { f.status ||= `однотипный с уже нажатыми (из группы берутся первые ${LIMIT.perGroup})`; continue; }
      S.claimed[ck] = 1;
      f.status = "в очереди";
      S.queue.push({ section: task.section, si: task.si, root: task.root, path: [...task.path, { tid: e.tid, name: e.name, n, k }], from: id, ck, expand: e.expanded !== null || /Ещё|Показать|Подробн|Все /.test(e.name) });
    }
    return id;
  }

  const take = () => {
    if (!S.queue.length) return null;
    let best = 0;
    for (let i = 1; i < S.queue.length; i++) {
      const a = S.queue[i], b = S.queue[best];
      if (rank(a) - rank(b) < 0 || (rank(a) === rank(b) && a.path.length < b.path.length)) best = i;
    }
    return S.queue.splice(best, 1)[0];
  };

  async function worker(wi) {
    const w = {};
    let live = null; // { from, cur } — страница стоит на этом состоянии
    while (Date.now() < deadline && !S.stopped) {
      let task = null;
      if (live) {
        const i = S.queue.findIndex((t) => t.from === live.from);
        if (i >= 0) task = S.queue.splice(i, 1)[0];
        else live = null;
      }
      if (!task) task = take();
      if (!task) { if (!running.size) break; await new Promise((r) => setTimeout(r, 500)); continue; }
      const kk = task.path.length ? (rank(task) < CARDS.length ? `${S.states[task.from - 1].route}|` : "") + task.path.at(-1).k : "";
      const hist = kk ? ((S.k ||= {})[kk] ||= { n: 0, fresh: 0 }) : null;
      if (hist && (hist.n >= 8 || (hist.n >= 3 && !hist.fresh))) {
        const g = S.found[task.ck];
        if (g) g.status = hist.fresh ? "такой же элемент уже нажат в 8 других местах" : "такой же элемент нажат в 3 других местах и ничего нового не открыл";
        continue;
      }
      if (hist) hist.n++;
      // у ролей глубже обход идёт только по новым адресам: повторные варианты одного экрана отбрасываются
      if (OWNER && task.from && S.states.filter((x) => x.route === S.states[task.from - 1].route).length > LIMIT.perRoute) continue;
      running.set(wi, task);
      const f = task.ck ? S.found[task.ck] : null;
      const row = { from: task.from, what: task.path.length ? task.path[task.path.length - 1].name.slice(0, 90) || task.path[task.path.length - 1].tid : task.root, tid: task.path.at(-1)?.tid || "", depth: task.path.length, to: "", result: "", section: task.section };
      try {
        let prev;
        if (!task.path.length) {
          const cur = await replay(w, task);
          if (S.sigs[cur.sig]) { row.to = S.sigs[cur.sig]; row.result = "то же состояние"; }
          else { row.to = await register(w, task, cur); row.result = "корень раздела"; }
          live = null;
        } else {
          if (live && live.from === task.from) prev = live.cur;
          else prev = await replay(w, { ...task, path: task.path.slice(0, -1) });
          live = null;
          const step = task.path.at(-1);
          const el = match(prev.snap.els, step);
          if (!el) throw new Error("не воспроизвелось: элемента нет на повторе");
          w.notes.length = 0;
          await click(w, el);
          const cur = await look(w.page);
          const ext = await w.page.evaluate(() => (window.__ext || []).splice(0)).catch(() => []);
          const notes = [...ext, ...w.notes.splice(0)];
          const textSame = norm(cur.snap.text) === norm(prev.snap.text);
          const variant = cur.sig === prev.sig && !textSame && task.expand ? `~${hash(norm(cur.snap.text))}` : "";
          const known = S.sigs[cur.sig + variant];
          if (known) {
            row.to = known;
            row.result = cur.sig === prev.sig ? (textSame ? "ничего не изменилось" : "изменилось на месте") : "уже снятое состояние";
          } else if (S.states.length >= LIMIT.states || S.bytes >= LIMIT.bytes) {
            S.stopped = `предел: ${S.states.length} состояний, ${(S.bytes / 1e6) | 0} МБ`;
            row.result = "предел обхода";
          } else {
            row.to = await register(w, { ...task, variant }, cur);
            row.result = "новое состояние";
            if (hist) hist.fresh++;
          }
          if (notes.length) row.result += ` (${notes.join("; ").slice(0, 160)})`;
          if (f) f.status = "нажато";
          // страница не изменилась — следующее нажатие из того же состояния без повтора
          if (cur.sig === prev.sig && textSame) { await w.page.evaluate(scan); live = { from: task.from, cur: await look(w.page) }; }
        }
      } catch (e) {
        live = null;
        const why = String(e.message || e).split("\n")[0].slice(0, 160);
        if (!task.retry && !S.stopped) S.queue.push({ ...task, retry: 1 });
        else if (f) f.status = /не воспроизвелось/.test(why) ? "не воспроизвелось на повторе" : /Timeout|intercept|not (visible|stable)/i.test(why) ? "не нажалось (перекрыто или вне экрана)" : `ошибка: ${why}`;
        if (task.retry) row.result = `не нажато: ${why}`;
      }
      if (row.result) S.rows.push(row);
      running.delete(wi);
      if (S.rows.length % 10 === 0) save([...running.values()]);
    }
    running.delete(wi);
    if (w.ctx) await w.ctx.close().catch(() => {});
  }

  await Promise.all(Array.from({ length: WORKERS }, (_, i) => worker(i)));
  S.seconds += (Date.now() - t0) / 1000;
  save([]);
  console.log(`состояний ${S.states.length}, строк ${S.rows.length}, в очереди ${S.queue.length}, ${(S.bytes / 1e6).toFixed(0)} МБ, всего ${(S.seconds / 60).toFixed(0)} мин, глубина очереди ${S.queue.length ? Math.min(...S.queue.map((t) => t.path.length)) : "—"} ${S.stopped}`);
  await browser.close();
  srv.close();
}

// ---------- отчёт ----------
const csv = (rows) => rows.map((r) => r.map((v) => (/[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : (v ?? ""))).join(",")).join("\n") + "\n";
function parseCsv(s) {
  const out = []; let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); out.push(row); row = []; cell = ""; } else cell += c;
  }
  const head = out.shift();
  return out.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const placeOf = (s) => (s.window ? `окно ${norm(s.window)}` : s.route);
const labelOf = (tid, name) => `${tid ? idless(tid) : ""}|${norm(name).slice(0, 60)}`;
function writeMap() {
  const out = [["роль", "откуда №", "откуда", "что нажато", "testID", "что открылось №", "что открылось", "итог", "снимок", "глубина", "раздел", "отличие от владельца"]];
  const load = (r) => (r === ROLE ? S : fs.existsSync(stateFile(r)) ? JSON.parse(fs.readFileSync(stateFile(r), "utf8")) : null);
  const owner = load("director");
  const goes = new Map();
  for (const role of ["director", "tech", "dispatcher"]) {
    const R = load(role);
    if (!R) continue;
    const st = (id) => R.states[id - 1];
    const name = (id) => (id ? `${st(id).route}${st(id).window ? ` · ${st(id).window}` : ""}` : "");
    for (const r of R.rows) {
      const k = r.from ? `${placeOf(st(r.from))}¦${labelOf(r.tid, r.what)}` : `корень¦${r.what}`;
      let diff = "";
      if (role === "director") { if (r.to) (goes.get(k) || goes.set(k, new Set()).get(k)).add(placeOf(st(r.to))); }
      else {
        const parts = [];
        const to = r.to ? st(r.to) : null;
        const own = goes.get(k);
        if (to && own && !own.has(placeOf(to))) parts.push(`ведёт в другое место (у владельца: ${[...own].slice(0, 3).join(" / ")})`);
        if (to && to.diff && r.result.startsWith("новое состояние")) parts.push(to.diff);
        if (to && r.result === "корень раздела" && to.diff) parts.push(to.diff);
        if (!parts.length) continue;
        diff = parts.join("; ");
      }
      out.push([ROLE_RU[role], r.from || "", name(r.from), r.what, r.tid, r.to || "", name(r.to), r.result, r.to ? st(r.to).file : "", r.depth, r.section, diff]);
    }
  }
  if (owner) fs.writeFileSync(path.join(OUT, "map.csv"), csv(out));
}

// для мастера и офиса: чего нет и что есть только у них на том же экране или в том же окне
const OWNER = ROLE === "director" ? null : (() => {
  const m = new Map();
  for (const s of JSON.parse(fs.readFileSync(stateFile("director"), "utf8")).states) {
    const keys = new Set(s.els.map(([t, n]) => labelOf(t, n)));
    const p = m.get(placeOf(s));
    if (!p) m.set(placeOf(s), { union: new Set(keys), inter: new Set(keys) });
    else { for (const k of keys) p.union.add(k); for (const k of p.inter) if (!keys.has(k)) p.inter.delete(k); }
  }
  return m;
})();
function diffOf(st) {
  const p = OWNER.get(placeOf(st));
  if (!p) return "такого экрана или окна у владельца не снято";
  const keys = new Set(st.els.map(([t, n]) => labelOf(t, n)));
  const say = (k) => k.split("|")[1] || k.split("|")[0];
  // карточки-записи (имена, суммы, даты) — это данные роли, а не вид: в отличия не идут
  const data = (k) => (say(k).match(/N|#/g) || []).length > 2 || /-row(-|\|)/.test(k);
  const miss = [...p.inter].filter((k) => !keys.has(k) && !data(k) && !/^(tab-|back-|hdr-parent)/.test(k)).map(say);
  const extra = [...keys].filter((k) => !p.union.has(k) && !data(k) && !/^(tab-|back-|hdr-parent)/.test(k)).map(say);
  return [miss.length ? `нет: ${miss.slice(0, 12).join(", ")}` : "", extra.length ? `только у роли: ${extra.slice(0, 12).join(", ")}` : ""].filter(Boolean).join("; ");
}

function report() {
  const st = (id) => S.states[id - 1];
  const name = (id) => (id ? `${st(id).route}${st(id).window ? ` · ${st(id).window}` : ""}` : "");
  writeMap();

  const found = Object.values(S.found);
  const byStatus = {};
  for (const f of found) (byStatus[f.status || "в очереди"] ||= []).push(f);
  const pressed = S.rows.filter((r) => r.depth > 0 && !r.result.startsWith("не нажато")).length;
  const md = [`# Обход приложения: что найдено и нажато`, "",
    `Демо, ru, director, тёмная, 390. Состояний (снимков): ${S.states.length}; нажатий: ${pressed}; наибольшая глубина: ${Math.max(...S.states.map((s) => s.depth))}; ${(S.bytes / 1e6).toFixed(0)} МБ; ${(S.seconds / 60).toFixed(0)} мин.`,
    `Элемент = «экран + открытое окно + выбранная вкладка + вид кнопки» (одинаковые карточки одного статуса — один элемент). Найдено: ${found.length}; нажато: ${(byStatus["нажато"] || []).length}.`,
    `Осталось в очереди: ${S.queue.length}. ${S.stopped}`, "", `Пределы: глубина ${LIMIT.depth}, состояний ${LIMIT.states}, ${LIMIT.bytes / 1e6} МБ, ${LIMIT.perRoute} на адрес.`,
    "Не делалось: ввод текста, долгое нажатие, свайпы, перетаскивание, холст.", "", "## По разделам", "", "| раздел | снимков | нажатий |", "|---|---|---|",
    ...ROOTS.map(([s]) => `| ${s} | ${S.states.filter((x) => x.section === s).length} | ${S.rows.filter((r) => r.section === s && r.depth).length} |`), "", "## Не нажато — по причинам (поимённо)"];
  for (const [why, list] of Object.entries(byStatus).filter(([k]) => k !== "нажато").sort((a, b) => b[1].length - a[1].length)) {
    md.push("", `### ${why} — ${list.length}`, "");
    for (const f of list) md.push(`- ${f.route}${f.window ? ` · ${f.window}` : ""} — «${f.name || f.tid}»${f.tid ? ` [${f.tid}]` : ""} (снимок ${st(f.state).file})`);
  }
  fs.writeFileSync(path.join(OUT, "coverage.md"), md.join("\n") + "\n");
  inventory();
}

function inventory() {
  const REF = "origin/claude/5151-inventory:docs/audit/one-look";
  const git = (f) => execFileSync("git", ["-C", ROOT, "show", `${REF}/${f}`], { encoding: "utf8", maxBuffer: 1 << 28 });
  const seen = new Map();
  for (const f of ["buttons", "selectors", "menus", "tabs", "arrows", "choices", "fields"]) {
    for (const r of parseCsv(git(`${f}.csv`))) {
      const k = `${r["файл"]}:${r["строка"]}:${r["компонент"]}:${r["надпись"]}`;
      if (!seen.has(k)) seen.set(k, { ...r, from: f });
    }
  }
  const src = {};
  const lines = (file) => (src[file] ||= (() => { try { return fs.readFileSync(path.join(ROOT, "apps/mobile/src", file), "utf8").split("\n"); } catch { try { return fs.readFileSync(path.join(ROOT, file), "utf8").split("\n"); } catch { return []; } } })());
  const ru = fs.readdirSync(path.join(ROOT, "apps/mobile/src/i18n"), { recursive: true }).filter((f) => /\.ts$/.test(f));
  const dict = {};
  for (const f of ru) {
    const body = fs.readFileSync(path.join(ROOT, "apps/mobile/src/i18n", f), "utf8");
    for (const m of body.matchAll(/["']?([\w.-]+\.[\w.-]+)["']?\s*:\s*(?:\{\s*ru:\s*)?"((?:[^"\\]|\\.)*)"/g)) if (/[а-яё]/i.test(m[2])) dict[m[1]] ||= m[2];
  }
  const routeRe = (a) => new RegExp("^" + a.replace(/\[[^\]]+\]/g, "[^/]+").replace(/\/\(tabs\)/, "") + "(\\?.*)?$");
  const rx = (label) => new RegExp(label.split(/\{\w+\}|\$\{[^}]*\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".{0,60}"), "i");
  const out = [["файл:строка", "компонент", "надпись", "по чему найдено", "результат", "снимок", "состояние", "причина"]];
  const count = {};
  for (const r of seen.values()) {
    const L = lines(r["файл"]);
    const n = Number(r["строка"]);
    const near = L.slice(n - 1, n + 7).join("\n").split(/\/>|\n\s*<\//)[0];
    const tids = [...near.matchAll(/testID=(?:"([^"]+)"|\{`([^`]+)`\})/g)].map((m) => m[1] || m[2]);
    const keys = [...near.matchAll(/\bt\w*\(\s*["']([\w.-]+)["']/g)].map((m) => m[1]);
    const quoted = [...(r["надпись"] || "").matchAll(/«([^»]+)»/g)].map((m) => m[1]);
    const labels = [...new Set([...quoted, ...keys.map((k) => dict[k]).filter(Boolean)])].filter((x) => x.replace(/\{\w+\}/g, "").trim().length >= 2);
    const routes = (r["экран_или_окно"] || "").split("·")[0].trim().split(/\s+/).filter((x) => x.startsWith("/") && x !== "/_layout").map(routeRe);
    const onRoute = (s) => !routes.length || routes.some((re) => re.test(s.route));
    let hit = null, by = "", how = "виден";
    const tidRe = tids.map((x) => [x, new RegExp("^" + x.split(/\$\{[^}]*\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+") + "$")]).filter(([x]) => x.replace(/\$\{[^}]*\}/g, "").length > 2);
    for (const [x, re] of tidRe) {
      const pressed = S.rows.find((w) => w.tid && re.test(w.tid) && w.to);
      if (pressed) { hit = st2(pressed.to); by = `testID ${x}`; how = "нажат"; break; }
      const s = S.states.find((s) => s.testids.some((t) => re.test(t)));
      if (s) { hit = s; by = `testID ${x}`; break; }
    }
    if (!hit) for (const label of labels) {
      const re = rx(label);
      const inEls = (s) => s.els.some(([, nm]) => re.test(nm));
      const any = (s) => re.test(s.text) || s.ph.some((p) => re.test(p)) || s.window.match(re) || s.toast.match(re);
      const s = S.states.find((s) => onRoute(s) && inEls(s)) || S.states.find((s) => onRoute(s) && any(s));
      if (s) {
        hit = s; by = `надпись «${label}»`;
        const pressed = S.rows.find((w) => w.from && re.test(w.what) && onRoute(S.states[w.from - 1]));
        if (pressed) { how = "нажат"; hit = S.states[(pressed.to || pressed.from) - 1]; }
        break;
      }
    }
    let why = "";
    if (!hit) {
      if (!tids.length && !labels.length) why = "надпись приходит данными или пропсом, testID нет — по коду не сопоставить";
      else if (/\(витрина|design-system/i.test(r["файл"] + r["экран_или_окно"])) why = "витрина дизайн-системы — не обходилась";
      else if (/app\/(auth|p|f|legal)\b|features\/(auth|cloud)|cloud\//.test(r["файл"] + " " + r["экран_или_окно"])) why = "вход, облако или страница клиента по ссылке — в демо из разделов не открывается";
      else if (!S.states.some(onRoute)) why = "адрес не достигнут обходом";
      else why = "адрес открыт, но элемент не показался (нужны другое состояние данных, роль, ввод или это ветка телефона/планшета)";
    }
    const res = hit ? how : "не найден";
    count[res] = (count[res] || 0) + 1;
    out.push([`${r["файл"]}:${r["строка"]}`, r["компонент"], r["надпись"] || labels.join(" / "), by, res, hit ? hit.file : "", hit ? `${hit.route}${hit.window ? ` · ${hit.window}` : ""}` : "", why]);
  }
  function st2(id) { return S.states[id - 1]; }
  fs.writeFileSync(path.join(OUT, "inventory-match.csv"), csv(out));
  console.log("опись:", JSON.stringify(count));
  fs.appendFileSync(path.join(OUT, "coverage.md"), `\n## Сверка с описью (#5151, inventory-match.csv)\n\nЭлементов: ${out.length - 1}. ${Object.entries(count).map(([k, v]) => `${k}: ${v}`).join("; ")}. Совпадение по надписи или testID приблизительное.\n`);
}

if (args.includes("--report")) report();
else crawl().catch((e) => { console.error(e); process.exit(1); });
