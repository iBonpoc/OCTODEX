/*
 * In the page: the real distances between the visible things of a screen, whatever they are made of (a padding, a margin, a gap or
 * all three). A «thing» is a part of src/ui (or nav) React drew; its box is what is seen of it: backgrounds, frames, signs, text.
 * window.__olMeasure() pushes one record per distance through __olPush. Used without token marks (trial.cjs --gaps).
 */
(() => {
  const NAMES = window.__OL_NAMES__;
  const KINDS = {
    "поле": "TextField SelectField DateField NumberField MultiValueField PeopleField ColorField Stepper PctUsdField Slider",
    "кнопка": "Button IconButton ToolButton HeaderButton ModeToggle KindButton CreateButton MoreButton MenuButton Fab TodayButton",
    "блок": "Card ListCard StatTile QueueCard NowCard Banner SummaryPlate ActionCard ObjectHeader Tile GuideNote WaitNote DemoPlate Empty EmptyFilter EmptySearch NotFound LoadFailed",
    "строка": "ListRow GroupRow ToggleRow ChoiceRow FactLine SumRow FigureRow OptionRow FoldRow SummaryLine MetaLine MenuRow ActionRow LinkRow ContactRow ListCardRow QueueLine StepLine StatusNote HeadSummary IconRow ModeRow CheckList MainStep",
    "заголовок": "SectionTitle GroupHead",
    "вкладки": "Segmented ViewTabs Tabs ViewSteps FilterBar ViewSwitch",
    "чипы": "ChipsRow ChoiceChips MultiChips ChipStrip TagChip",
    "метка": "StatusPill StatusChip MetaTag Tag Chip CountCircle CountPill TonePill SyncChip SyncBadge",
    "значок": "Avatar CheckMark SelectedCheck DoneCircle DoneMark Toggle Icon",
    "шапка": "HeaderBar HeaderBig SheetHead HeaderStill HomeHeader",
    "нижняя панель": "CardBar ActionBar SheetFooter FooterArea",
    "нижняя полоса": "TabBar",
    "боковое меню": "SideNav",
  };
  const KIND = {};
  for (const [k, list] of Object.entries(KINDS)) for (const n of list.split(" ")) KIND[n] = k;
  const BARS = new Set(["нижняя панель", "нижняя полоса"]);
  const nameOf = (f) => (typeof f.type === "function" ? f.type.displayName || f.type.name : f.type?.render?.name || f.type?.type?.name);
  const fiberOf = (el) => { const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$")); return k ? el[k] : null; };
  const isPart = (n) => n && Object.prototype.hasOwnProperty.call(NAMES, n) && /^(ui|nav)\//.test(NAMES[n]);

  const shown = (e) => {
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0 || a.getAttribute("aria-hidden") === "true" && a.tagName !== "svg" && !a.closest("svg") || a.inert) return false;
    }
    return true;
  };
  const alpha = (c) => { const m = /rgba?\(([^)]*)\)/.exec(c); if (!m) return 0; const p = m[1].split(","); return p.length > 3 ? Number(p[3]) : 1; };
  /** what is seen of one element: its own frame or background, a sign, an input, its text lines */
  function paint(el) {
    const s = getComputedStyle(el);
    const out = [];
    const r = el.getBoundingClientRect();
    const framed = ["Top", "Bottom", "Left", "Right"].some((d) => parseFloat(s[`border${d}Width`]) > 0 && alpha(s[`border${d}Color`]) > 0);
    if (el.tagName === "svg" || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "IMG" || el.tagName === "CANVAS" || framed || alpha(s.backgroundColor) > 0.02) out.push(r);
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      out.push(...range.getClientRects());
    }
    const seen = out.filter((x) => x.width > 1 && x.height > 1);
    seen.frames = framed || alpha(s.backgroundColor) > 0.02 ? [r] : [];
    return seen;
  }
  const grow = (u, r) => {
    u.box ??= { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    u.box.l = Math.min(u.box.l, r.left); u.box.t = Math.min(u.box.t, r.top); u.box.r = Math.max(u.box.r, r.right); u.box.b = Math.max(u.box.b, r.bottom);
  };

  function owner(f) {
    for (; f; f = f.return) { const n = nameOf(f); if (n && NAMES[n] && !/^(ui|nav)\//.test(NAMES[n])) return NAMES[n]; }
    return "src/ui";
  }

  /** the things of the top layer: a window if one is open, else the screen */
  function things() {
    const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0 && shown(e));
    const scope = modals.length ? modals[modals.length - 1] : document.body;
    const units = new Map();
    const els = [...scope.querySelectorAll("*")].filter((el) => !(el.closest("svg") && el.tagName !== "svg") && el.getClientRects().length && shown(el));
    for (const el of els) {
      const rects = paint(el);
      if (!rects.length) continue;
      const chain = [];
      let text = null;
      for (let f = fiberOf(el); f; f = f.return) {
        const n = nameOf(f);
        if (!isPart(n)) continue;
        if (n === "T" && !text) text = { f, v: f.memoizedProps.v || "body" };
        // a sign is a thing of its own only when no other part draws it
        if (KIND[n]) chain.push({ f, n, kind: KIND[n] });
      }
      let mine = chain[0]?.n === "Icon" && chain.length > 1 ? chain.slice(1) : chain;
      if (!mine.length && text) mine = [{ f: text.f, n: "T", kind: /^(display|title|heading)$/.test(text.v) ? "заголовок" : "текст" }];
      else if (text && mine.length && /^(Card|ListCard)$/.test(mine[0].n)) mine = [{ f: text.f, n: "T", kind: /^(display|title|heading)$/.test(text.v) ? "заголовок" : "текст" }, ...mine];
      if (!mine.length) continue;
      let parent = null;
      for (let i = mine.length - 1; i >= 0; i--) {
        const m = mine[i];
        const key = units.has(m.f) ? m.f : m.f.alternate && units.has(m.f.alternate) ? m.f.alternate : m.f;
        let u = units.get(key);
        if (!u) { u = { n: m.n, kind: m.kind, parent, f: m.f, testid: "", text: "" }; units.set(key, u); }
        u.testid ||= el.closest("[data-testid]")?.getAttribute("data-testid") || "";
        u.text ||= (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 24);
        for (const r of rects) grow(u, r);
        for (const r of rects.frames) (u.frames ??= []).push(r);
        parent = u;
      }
    }
    // a wrapper drawn exactly as its part is not a second thing
    const same = (a, b) => ["l", "t", "r", "b"].every((k) => Math.abs(a[k] - b[k]) < 1);
    for (const u of units.values()) {
      for (let p = u.parent; p; p = p.parent) if (same(u.box, p.box)) { u.dropped = p; break; }
    }
    for (const u of units.values()) while (u.parent?.dropped) u.parent = u.parent.dropped;
    const panel = modals.length ? [...scope.querySelectorAll('[data-testid="sheet-panel"]')].filter(shown).pop() : null;
    // a frame of its own: a background or a border as large as the whole thing
    for (const u of units.values()) u.framed = !!u.frames?.some((r) => Math.abs(r.left - u.box.l) < 1.5 && Math.abs(r.top - u.box.t) < 1.5 && Math.abs(r.right - u.box.r) < 1.5 && Math.abs(r.bottom - u.box.b) < 1.5);
    return { list: [...units.values()].filter((u) => u.box && !u.dropped), scope, panel, modal: !!modals.length };
  }

  const label = (u) => (u.testid ? u.testid.replace(/[0-9a-f]{6,}|\d+/g, "#") : `${u.n} «${u.text}»`);
  const inside = (a, b) => a.l >= b.l - 1 && a.r <= b.r + 1 && a.t >= b.t - 1 && a.b <= b.b + 1;
  const overlapX = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const overlapY = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t);

  function push(pair, axis, px, a, b) {
    if (px < -0.5 || px > 120) return;
    window.__olPush(JSON.stringify({ t: "gap", w: window.__olWidth || innerWidth, pair, axis, px: Math.round(px), path: location.pathname, a: label(a), b: b ? label(b) : "", file: owner(a.f) }));
  }

  function distances() {
    const { list, panel, modal } = things();
    const edge = panel ? panel.getBoundingClientRect() : { left: 0, right: innerWidth };
    const side = list.find((u) => u.kind === "боковое меню");
    const left = !modal && side ? side.box.r : edge.left;
    const right = edge.right;
    const content = list.filter((u) => !BARS.has(u.kind) && u.kind !== "боковое меню");
    const groups = new Map();
    for (const u of content) { const k = u.parent || null; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); }
    const within = (u, p) => { for (let x = u; x; x = x.parent) if (x === p) return true; return false; };
    /** is anything else seen in the strip between two things */
    const between = (a, b, strip) => content.some((c) => !within(a, c) && !within(b, c) && !within(c, a) && !within(c, b) && Math.min(c.box.r, strip.r) - Math.max(c.box.l, strip.l) > 1 && Math.min(c.box.b, strip.b) - Math.max(c.box.t, strip.t) > 1);
    for (const [p, kids] of groups) {
      for (const a of kids) {
        let down = null, next = null;
        for (const b of kids) {
          if (b === a) continue;
          if (b.box.t >= a.box.b - 0.5 && overlapX(a.box, b.box) > 4 && (!down || b.box.t < down.box.t)) down = b;
          if (b.box.l >= a.box.r - 0.5 && overlapY(a.box, b.box) > Math.min(a.box.b - a.box.t, b.box.b - b.box.t) / 2 && (!next || b.box.l < next.box.l)) next = b;
        }
        if (down && !between(a, down, { l: Math.max(a.box.l, down.box.l), r: Math.min(a.box.r, down.box.r), t: a.box.b, b: down.box.t })) push(`${a.kind} → ${down.kind}`, "вниз", down.box.t - a.box.b, a, down);
        if (next && !between(a, next, { l: a.box.r, r: next.box.l, t: Math.max(a.box.t, next.box.t), b: Math.min(a.box.b, next.box.b) })) push(`рядом: ${a.kind} · ${next.kind}`, "вбок", next.box.l - a.box.r, a, next);
        if (!p) {
          const where = modal ? "край окна" : "край экрана";
          if (!kids.some((b) => b !== a && b.box.r <= a.box.l + 0.5 && overlapY(a.box, b.box) > 0)) push(`${where} → ${a.kind} (слева)`, "вбок", a.box.l - left, a);
          if (!next && a.kind !== "шапка") push(`${a.kind} → ${where} (справа)`, "вбок", right - a.box.r, a);
        } else if (p.framed && p.kind !== a.kind) {
          if (!inside(a.box, p.box)) continue;
          const others = kids.filter((b) => b !== a);
          if (!others.some((b) => b.box.b <= a.box.t + 0.5)) push(`внутри «${p.kind}»: верх → ${a.kind}`, "вниз", a.box.t - p.box.t, a, p);
          if (!others.some((b) => b.box.t >= a.box.b - 0.5)) push(`внутри «${p.kind}»: ${a.kind} → низ`, "вниз", p.box.b - a.box.b, a, p);
          if (!others.some((b) => b.box.r <= a.box.l + 0.5 && overlapY(a.box, b.box) > 0)) push(`внутри «${p.kind}»: левый край → ${a.kind}`, "вбок", a.box.l - p.box.l, a, p);
        }
      }
    }
  }

  /** scrolled to the end: how far the last thing stays from the bottom bar */
  async function bottom() {
    const scrolls = [...document.querySelectorAll("body *")].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight - e.clientHeight > 4 && e.clientHeight > 200);
    const was = scrolls.map((e) => e.scrollTop);
    scrolls.forEach((e) => { e.scrollTop = e.scrollHeight; });
    await new Promise((r) => setTimeout(r, 250));
    const { list } = things();
    const bars = list.filter((u) => BARS.has(u.kind) && u.box.b > innerHeight / 2).sort((a, b) => a.box.t - b.box.t);
    const bar = bars[0];
    if (bar) {
      const above = list.filter((u) => !u.parent && !BARS.has(u.kind) && u.kind !== "боковое меню" && u.box.t < bar.box.t && u.box.b <= innerHeight && overlapX(u.box, bar.box) > 4);
      const last = above.sort((a, b) => b.box.b - a.box.b)[0];
      if (last && scrolls.length) push(`конец прокрутки: ${last.kind} → ${bar.kind}`, "вниз", bar.box.t - last.box.b, last, bar);
    }
    scrolls.forEach((e, i) => { e.scrollTop = was[i]; });
  }

  /** every kind of tabs: its height, the space around and between its items, its text and signs */
  function tabs() {
    const { list } = things();
    const done = [];
    for (const u of list) {
      if (!["вкладки", "чипы", "нижняя полоса", "боковое меню"].includes(u.kind)) continue;
      let host = null;
      for (const el of document.querySelectorAll("body *")) {
        const f = fiberOf(el);
        if (!f || !shown(el)) continue;
        let x = f;
        while (x && x !== u.f && x !== u.f.alternate) x = x.return;
        if (x) { host = el; break; }
      }
      if (!host) continue;
      if (done.some((h) => h === host || h.contains(host))) continue;
      done.push(host);
      let items = [...host.querySelectorAll('[role="tab"],[role="radio"],[role="button"],[role="link"],[role="menuitem"]')];
      items = items.filter((e) => shown(e) && !items.some((o) => o !== e && o.contains(e)));
      if (!items.length) continue;
      const rects = items.map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top || a.left - b.left);
      const col = u.kind === "боковое меню";
      const gaps = rects.slice(1).map((r, i) => Math.round(col ? r.top - rects[i].bottom : r.left - rects[i].right)).filter((g) => g >= 0 && g < 60);
      const chosen = items.find((e) => e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-checked") === "true") || items.find((e) => /^tab-/.test(e.closest("[data-testid]")?.getAttribute("data-testid") || "")) || items[0];
      const painted = [chosen, ...chosen.querySelectorAll("*")].find((e) => alpha(getComputedStyle(e).backgroundColor) > 0.02 || parseFloat(getComputedStyle(e).borderTopWidth) > 0);
      const txt = [...chosen.querySelectorAll("*")].find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const svg = chosen.querySelector("svg");
      window.__olPush(JSON.stringify({
        t: "tabs", w: window.__olWidth || innerWidth, part: u.n, path: location.pathname, testid: label(u), file: owner(u.f),
        item: Math.round(rects[0].height), gaps: [...new Set(gaps)].join("/") || "—",
        radius: painted ? getComputedStyle(painted).borderTopLeftRadius : "—",
        font: txt ? getComputedStyle(txt).fontSize : "—",
        icon: svg ? `${Math.round(svg.getBoundingClientRect().width)}px` : "—",
        left: Math.round(rects[0].left), bottom: u.kind === "нижняя полоса" ? Math.round(innerHeight - Math.max(...rects.map((r) => r.bottom))) : "—",
      }));
    }
  }

  /** with the phone's safe zones switched on (trial.cjs --insets): how far the words, signs and buttons of the header and of the bottom bar stay from them */
  const HEAD = new Set("HeaderBar HeaderBig SheetHead HeaderStill HomeHeader HeaderButton HeaderBack HeaderClose".split(" "));
  function safeZones(top, low) {
    const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0 && shown(e));
    const scope = modals.length ? modals[modals.length - 1] : document.body;
    let first = null, last = null;
    for (const el of scope.querySelectorAll("*")) {
      if (el.closest("svg") && el.tagName !== "svg") continue;
      if (!el.getClientRects().length || !shown(el)) continue;
      const r = el.getBoundingClientRect();
      // the words and signs themselves, and a frame no taller than a button — not the ground of a bar, which runs to the edge
      const seen = paint(el).filter((x) => x.height <= 72);
      if (!seen.length || r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) continue;
      let part = null, bar = false, head = false;
      for (let f = fiberOf(el); f; f = f.return) { const n = nameOf(f); if (!isPart(n)) continue; if (KIND[n]) part ||= { n, f }; if (BARS.has(KIND[n])) bar = true; if (HEAD.has(n)) head = true; }
      if (!bar && !head) continue;
      const u = { n: part?.n || "?", testid: el.closest("[data-testid]")?.getAttribute("data-testid") || "", text: (el.textContent || "").trim().slice(0, 24), file: owner(fiberOf(el)) };
      const t = Math.min(...seen.map((x) => x.top)), b = Math.max(...seen.map((x) => x.bottom));
      if (head && (!first || t < first.y)) first = { y: t, u };
      if (bar && (!last || b > last.y)) last = { y: b, u };
    }
    const rec = (edge, px, u) => window.__olPush(JSON.stringify({ t: "safe", edge, where: modals.length ? "окно" : "экран", px: Math.round(px), path: location.pathname, a: label(u), file: u.file }));
    if (first && !modals.length) rec("верх", first.y - top, first.u);
    if (last) rec("низ", innerHeight - low - last.y, last.u);
  }

  window.__olMeasure = async () => {
    window.__olWidth = innerWidth;
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
    const zone = getComputedStyle(probe);
    const top = parseFloat(zone.paddingTop), low = parseFloat(zone.paddingBottom);
    probe.remove();
    if (top || low) return safeZones(top, low);
    distances(); tabs(); await bottom();
  };
})();
