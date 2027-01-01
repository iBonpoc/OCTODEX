/* ---- swipes of a line, as in the app: left «Заменить» «Удалить», right «Скрыть»/«Показать»; one open; a hold opens the menu ---- */
const BW = 80; // component.swipeAction.w
let sw = null, openSw = null, hold = 0, eat = 0;
const under = (ln) => {
  if (ln.querySelector(".under")) return;
  const id = ln.dataset.l, l = by(id), b = (a, ic, w, c = "") => `<button type="button" class="${c}" data-a="${a}">${I(ic, "m")}<span>${w}</span></button>`;
  ln.insertAdjacentHTML("afterbegin", `<div class="under"><div class="ul">${mine(l) ? b(`show:${id}`, "eye", "Показать") : b(`hide:${id}`, "eyeOff", "Скрыть", l.unitPriceCents ? "dim" : "")}</div><div class="ur">${b(`sheet:rep:${id}`, "repeat", "Заменить")}${b(`del:${id}`, "trash", "Удалить", "red")}</div></div>`);
};
const slide = (ln, x, anim = true) => {
  const e = ln.querySelector(".sl"); e.style.transition = anim ? "transform var(--dur-base) var(--ease-out)" : "none"; e.style.transform = x ? `translateX(${x}px)` : "";
  ln.classList.toggle("sr", x > 0); ln.classList.toggle("sl-l", x < 0); ln.classList.toggle("swiping", !!x);
};
const closeSw = () => { const c = openSw; openSw = null; if (!c?.ln.isConnected) return; slide(c.ln, 0); };
const lineMenu = (id) => { eat = Date.now() + 700; closeSw(); hush(); S.sheet = "line:" + id; draw(); };
root.addEventListener("pointerdown", (e) => {
  const sl = e.target.closest?.(".ln.g .sl, .ln.open .oh .fold"); if (!sl || e.button || e.target.closest("[data-drag]")) return;
  const ln = sl.closest(".ln"), id = ln.dataset.l;
  clearTimeout(hold); hold = setTimeout(() => { sw = null; lineMenu(id); }, 500);
  // the left edge belongs to the system «back»
  if (!ln.classList.contains("g") || e.clientX < 24) { sw = { pid: e.pointerId, x: e.clientX, y: e.clientY, none: true }; return; }
  sw = { ln, id, pid: e.pointerId, x: e.clientX, y: e.clientY, from: openSw?.ln === ln ? openSw.x : 0, on: false };
});
addEventListener("pointermove", (e) => {
  if (!sw || e.pointerId !== sw.pid) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.on) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    clearTimeout(hold);
    if (sw.none || Math.abs(dy) >= Math.abs(dx)) { sw = null; return; }
    sw.on = true; if (openSw && openSw.ln !== sw.ln) closeSw(); under(sw.ln); sw.ln.setPointerCapture?.(sw.pid);
  }
  const w = sw.ln.offsetWidth; let x = sw.from + dx; x = Math.max(-2 * BW, Math.min(x, w * .9));
  sw.now = x; sw.armed = x > w * .6 && (mine(by(sw.id)) || !by(sw.id).unitPriceCents);
  sw.ln.classList.toggle("armed", sw.armed); slide(sw.ln, x, false);
});
const endSw = (e, ok) => {
  clearTimeout(hold); if (!sw || e.pointerId !== sw.pid) return; const c = sw; sw = null; if (!c.on) return;
  eat = Date.now() + 350;
  if (ok && c.armed) { openSw = null; const l = by(c.id); act[mine(l) ? "show" : "hide"](c.id); draw(); return; }
  const x = !ok ? 0 : c.now > BW / 2 && c.from >= 0 ? BW : c.now < -BW / 2 && c.from <= 0 ? -2 * BW : 0;
  slide(c.ln, x); openSw = x ? { ln: c.ln, x } : null;
};
addEventListener("pointerup", (e) => endSw(e, true)); addEventListener("pointercancel", (e) => endSw(e, false));
// the click that follows a swipe or a hold is the finger leaving; a tap on an open row closes it
addEventListener("click", (e) => {
  if (e.detail && Date.now() < eat) { eat = 0; e.stopPropagation(); e.preventDefault(); return; }
  if (openSw && !e.target.closest?.(".under button")) { const same = openSw.ln.contains(e.target); closeSw(); if (same) { e.stopPropagation(); e.preventDefault(); } }
}, true);
addEventListener("contextmenu", (e) => { const ln = !dg && e.target.closest?.(".ln.g, .ln.open .oh"); if (!ln || e.target.closest("[data-drag]")) return; e.preventDefault(); clearTimeout(hold); if (!S.sheet) lineMenu(ln.closest(".ln").dataset.l); });
addEventListener("scroll", () => { clearTimeout(hold); if (openSw && !sw) closeSw(); S.y = S.scr === "est" ? scrollY : S.y; }, { passive: true });
addEventListener("pagehide", save); addEventListener("visibilitychange", save);
// the gesture is shown once: the first line moves left, back, right, back
const hint = () => {
  try { if (localStorage.getItem("gorix-est-hint")) return; } catch { return; }
  if ((Q.has("bare") && !Q.has("hint")) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  setTimeout(() => {
    const ln = $(".ln.g"); if (!ln || S.sheet || openSw || sw) return;
    const r = ln.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) return;
    try { localStorage.setItem("gorix-est-hint", "1"); } catch { return; }
    under(ln); say("Смахните строку: влево заменить или удалить, вправо скрыть");
    [-2 * BW, 0, BW, 0].forEach((x, i) => setTimeout(() => { if (ln.isConnected && !sw) slide(ln, x); }, i * 700));
  }, 600);
};
hint();
