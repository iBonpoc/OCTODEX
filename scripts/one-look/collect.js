/* In the page: every element that draws something, with the part of src/ui it belongs to (React's tree; the build is not minified). */
(() => {
  const NAMES = window.__OL_NAMES__;
  const seen = new Set();
  const NAVPARTS = new Set(["TabBar", "SideNav", "Drawer", "MenuRow", "Fab", "FabSheet", "HomeHeader", "SearchEntry"]);
  const px = (s) => (s && s !== "0px" && s !== "normal" && s !== "auto" ? s : "");
  const fiberOf = (el) => { const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$")); return k ? el[k] : null; };
  function who(el) {
    const chain = [];
    let v = null, owner = null, ownerFile = null;
    for (let f = fiberOf(el); f; f = f.return) {
      const n = typeof f.type === "function" ? f.type.displayName || f.type.name : f.type?.render?.name || f.type?.type?.name;
      if (!n || !Object.prototype.hasOwnProperty.call(NAMES, n)) continue;
      const file = NAMES[n];
      if (file.startsWith("ui/")) {
        if (chain[chain.length - 1] !== n) chain.push(n);
        if (n === "T" && !v) v = f.memoizedProps.v || "body";
      } else if (!file.startsWith("nav/")) { owner = n; ownerFile = file; break; } // nav/ only wraps a screen
      else if (NAVPARTS.has(n) && chain[chain.length - 1] !== n) chain.push(n); // the bars and menus of the shell
    }
    return { chain: chain.slice(0, 5), v, owner, ownerFile };
  }
  /** the part of src/ui nearest to a node; `root` — the node is the first one this part draws */
  const uiFiber = (el) => { for (let f = el && fiberOf(el); f; f = f.return) { const n = typeof f.type === "function" && (f.type.displayName || f.type.name); if (n && NAMES[n]?.startsWith("ui/") && !CARRIERS.has(n)) return f; } return null; };
  const CARRIERS = new Set(["Press", "Tap", "T", "Icon", "Row", "Col", "NestRadius"]);
  function scan() {
    for (const el of document.querySelectorAll("body *")) {
      if (el.closest("svg") && el.tagName !== "svg") continue;
      if (!el.getClientRects().length) continue;
      const s = getComputedStyle(el);
      const p = {};
      const put = (k, x) => { if (x) p[k] = x; };
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
      const corners = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius].filter((x) => px(x));
      put("radius", [...new Set(corners)].join(" "));
      for (const k of ["paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "rowGap", "columnGap", "marginTop", "marginBottom", "minHeight", "height", "width"]) put(k, px(s[k]));
      if (text || el.tagName === "INPUT" || el.tagName === "TEXTAREA") { put("fontSize", s.fontSize); put("fontFamily", s.fontFamily); put("color", s.color); }
      if (s.backgroundColor !== "rgba(0, 0, 0, 0)") p.background = s.backgroundColor;
      if (px(s.borderTopWidth)) p.borderColor = s.borderTopColor;
      if (s.transitionDuration !== "0s") p.transition = s.transitionDuration;
      if (s.animationName !== "none") p.animation = s.animationDuration;
      if (el.tagName === "svg") { const st = el.querySelector("[stroke]:not([stroke=none])"); if (st) p.stroke = st.getAttribute("stroke"); }
      if (!Object.keys(p).length) continue;
      const testid = el.closest("[data-testid]")?.getAttribute("data-testid") || "";
      const role = el.getAttribute("role") || el.closest("[role]")?.getAttribute("role") || "";
      const mine = uiFiber(el), above = uiFiber(el.parentElement);
      const rec = { root: !!mine && mine !== above && mine.alternate !== above, ...who(el), tag: el.tagName.toLowerCase(), role, testid, text: (text || el.getAttribute("aria-label") || "").slice(0, 30), path: location.pathname, p };
      const key = JSON.stringify([rec.root, rec.chain, rec.v, rec.owner, rec.tag, rec.testid.replace(/[0-9a-f]{6,}|\d+/g, "#"), p.radius, p.fontSize, p.minHeight, p.color, p.background, p.paddingTop, p.paddingLeft, p.rowGap, p.columnGap, p.transition, p.animation]);
      if (seen.has(key)) continue;
      seen.add(key);
      window.__olPush && window.__olPush(JSON.stringify(rec));
    }
  }
  window.__olScan = scan;
  setInterval(scan, 400);
})();
