/**
 * #5087 («слепые сторожа»): pages built here that the layout guard passed and must fail, and the look-alikes it must not fail.
 * - a block wider than the screen inside the screen's own scroller (overflow-x hidden, as every Screen): the block is cut off and
 *   documentElement.scrollWidth stays the screen's width, so neither `hscroll` nor 08-layouts saw it;
 * - a tab bar that is not fixed/sticky (the app's: `position: relative` inside an absolute wrapper): `underbar` found no bar at all.
 * Both go through `collect` + `verdict` of e2e/layoutGuard.cjs; 08-layouts takes the same `collect` for its overflow check.
 */
const layoutGuard = require("../layoutGuard.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const vw = h.layout.width;
  const set = (body) => p.setContent(`<!doctype html><html style="height:100%"><body style="margin:0;height:100%;overflow:hidden;font:14px/20px sans-serif">${body}</body></html>`); // i18n-old: ok — CSS
  const find = async (body, kind) => {
    await set(body);
    return layoutGuard.verdict(await p.evaluate(layoutGuard.collect), []).filter((f) => f.kind === kind);
  };
  const scroller = (inner, extra = "") => `<div style="height:100%;overflow-x:hidden;overflow-y:auto;${extra}">${inner}</div>`;
  const block = (w, attrs = "") => `<div data-testid="wide" ${attrs} style="margin-left:16px;width:${w}px;height:40px">Text</div>`; // i18n-old: ok — CSS

  /* ---- wider than the screen ---- */
  const wideOnly = async (body) => {
    await set(body);
    return (await p.evaluate(layoutGuard.collect, { only: "wide" })).wide;
  };
  await set(scroller(block(vw + 60)));
  h.expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "the page passes the old scrollWidth check");
  h.expect((await find(scroller(block(vw + 60)), "hscroll")).length === 1, "a block wider than the screen inside the page's vertical scroller is found");
  h.expect((await wideOnly(scroller(block(vw + 60)))).length === 1, "and by the check 08-layouts runs");
  h.expect((await find(scroller(`<div style="margin-left:${vw - 100}px;width:200px;height:40px">Out</div>`), "hscroll")).length === 1, "a block that sticks out past the right edge is found"); // i18n-old: ok — CSS
  h.expect((await find(scroller(`<div data-testid="outer" style="width:${vw + 60}px">${block(vw + 40)}</div>`), "hscroll")).length === 1, "one finding for a wide block and its wide child");

  h.expect((await find(scroller(block(vw - 32)), "hscroll")).length === 0, "a block inside the screen is not found");
  h.expect((await find(`<div style="overflow-x:auto"><div style="width:${vw * 3}px;height:40px">Chips</div></div>`, "hscroll")).length === 0, "the content of a horizontal scroller is not found");
  h.expect((await find(`<div style="margin:16px;width:200px;overflow:hidden"><div style="width:10000px">Fit</div></div>`, "hscroll")).length === 0, "a measuring layer clipped by its own box is not found (FitText)"); // i18n-old: ok — CSS
  h.expect((await find(scroller(`<div style="position:absolute;left:${-vw}px;top:0;width:${vw - 10}px;height:40px">Drawer</div>`), "hscroll")).length === 0, "a panel wholly off the screen is not found");
  h.expect((await find(scroller(`<div aria-hidden="true" style="width:${vw + 60}px;height:40px">Hidden</div>`), "hscroll")).length === 0, "an aria-hidden layer is not found");

  h.expect((await find(scroller(`<div style="width:10000px;height:40px"><span>Fit</span></div>`), "hscroll")).length === 0, "an empty 10000 box whose words stay on the screen is not found (the title's measuring layer)");
  h.expect((await find(scroller(`<div style="width:${vw + 60}px;height:4px;background:#000"></div>`), "hscroll")).length === 1, "a painted strip past the edge is found, without any words");
  h.expect((await find(scroller(`<div style="display:flex;width:${vw + 80}px;justify-content:space-between"><span>Name</span><button style="width:60px;height:44px">Go</button></div>`), "hscroll")).length === 1, "a button pushed past the edge by an unpainted row is found");

  h.expect((await find(scroller(`<div style="position:relative;overflow:hidden;touch-action:none;height:300px"><div style="position:absolute;left:-100px;width:${vw + 200}px;height:100px;background:#eee"></div></div>`), "hscroll")).length === 0, "what is larger than a pan surface (the drawing canvas) is not found");
  h.expect((await find(scroller(`<div style="transform:translateX(${vw}px);width:200px;height:40px">Next page</div>`), "hscroll")).length === 0, "a panel moved wholly off the screen is not found");

  h.expect((await find(`<div style="position:absolute;left:72px;right:0;top:0;bottom:0;overflow:hidden;pointer-events:none"><svg width="${vw}" height="100"><rect width="${vw}" height="100"/></svg></div>`, "hscroll")).length === 0, "a window-sized backdrop clipped to the screen beside the side menu is not found");

  /* ---- the bar at the bottom ---- */
  const rows = `<div style="height:2000px"></div><div style="height:20px">Last row</div>`;
  const tabs = (position, extra = "") => `<div data-testid="tab-bar" style="position:${position};height:56px;background:#ccc;${extra}"><button style="width:60px;height:44px">Tab</button></div>`;
  h.expect((await find(`${scroller(rows)}${tabs("relative", "margin-top:-56px")}`, "underbar")).length === 1, "a relative tab bar over the end of the list is found"); // i18n-old: ok — CSS
  h.expect((await find(`${scroller(rows)}<div style="position:absolute;left:0;right:0;bottom:0;padding-top:16px">${tabs("relative")}</div>`, "underbar")).length === 1, "the app's own shape (a relative bar in an absolute wrapper) is found");
  h.expect((await find(`${scroller(`${rows}<div style="height:56px"></div>`)}<div style="position:absolute;left:0;right:0;bottom:0;padding-top:16px">${tabs("relative")}</div>`, "underbar")).length === 0, "with the room kept under the list (the wrapper's fade over it) nothing is found");
  const unseen = `<div style="height:2000px"></div><div style="height:20px">Last row</div><div style="height:56px"><div style="height:0;overflow:hidden"><div style="height:40px">Folded</div></div><div style="opacity:0"><div style="height:40px">Faded</div></div></div>`;
  h.expect((await find(`${scroller(unseen)}<div style="position:absolute;left:0;right:0;bottom:0">${tabs("relative")}</div>`, "underbar")).length === 0, "a folded or faded block under the bar is not content under it");
  h.expect((await find(`${scroller(rows, "height:calc(100% - 56px)")}${tabs("relative")}`, "underbar")).length === 0, "a bar under the list, not over it, is not found");
  h.expect((await find(`${scroller(rows)}<div style="position:absolute;left:0;right:0;bottom:0"><button data-testid="main-step" style="width:100%;height:44px">Send</button></div>`, "underbar")).length === 1, "an absolute action bar (Screen footer) over the end of the list is found");
  h.expect((await find(`${scroller(rows)}<div style="position:absolute;left:0;right:0;bottom:0;height:40px;background:linear-gradient(#0000,#000)"></div>`, "underbar")).length === 0, "a decorative fade with nothing to press is not a bar");
};
