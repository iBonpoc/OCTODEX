/**
 * #4803 (night of 20.12: 64% of the layout guard's findings were ghosts): the guard's browser side (e2e/layoutGuard.cjs `collect` + `verdict`) on a page
 * built here, every view:
 * - two buttons that really cover each other ARE found (the guard is not blind);
 * - the same two buttons in a folded head (height 0, overflow hidden) or scrolled out of their scroller are NOT (nobody sees them);
 * - a fixed bar over scrolling content is not a collision; the sidebar's and the tab bar's items count as fixed;
 * - a textarea of 88 is not measured against the one-line field; a one-line input of 88 is;
 * - the sidebar's labels at 4 px from the screen's edge are not «edge»; the same label outside the sidebar is.
 */
const layoutGuard = require("../layoutGuard.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const run = async (body) => {
    await p.setContent(`<!doctype html><html><body style="margin:0;font:14px sans-serif">${body}</body></html>`); // i18n-old: ok — CSS
    const raw = await p.evaluate(layoutGuard.collect);
    return layoutGuard.verdict(raw, []);
  };
  const two = (extra = "") => `<button data-testid="a" style="position:absolute;left:20px;top:20px;width:120px;height:44px">One</button><button data-testid="b" style="position:absolute;left:60px;top:30px;width:120px;height:44px">Two</button>${extra}`;
  const kinds = (f, k) => f.filter((x) => x.kind === k);

  h.expect(kinds(await run(two()), "overlap").length === 1, "two buttons that cover each other are found");
  h.expect(kinds(await run(`<div style="position:relative;height:0;overflow:hidden">${two()}</div>`), "overlap").length === 0, "a folded head (height 0, overflow hidden): nothing to measure");
  h.expect(kinds(await run(`<div style="position:relative;height:60px;overflow:auto"><div style="height:400px;position:relative"><button data-testid="a" style="position:absolute;top:300px;left:20px;width:120px;height:44px">One</button><button data-testid="b" style="position:absolute;top:310px;left:60px;width:120px;height:44px">Two</button></div></div>`), "overlap").length === 0, "two buttons scrolled out of their scroller are not measured");
  h.expect(kinds(await run(`<button data-testid="a" style="position:absolute;left:20px;top:20px;width:120px;height:44px">One</button><div style="position:fixed;left:0;top:0;width:300px;height:80px"><button data-testid="bar" style="position:absolute;left:60px;top:30px;width:120px;height:44px">Bar</button></div>`), "overlap").length === 0, "a fixed bar over content is not a collision");
  h.expect(kinds(await run(`<nav data-testid="side-nav" style="position:absolute;left:0;top:0;width:72px"><button data-testid="side-x" style="position:absolute;left:4px;top:20px;width:60px;height:44px">Home</button></nav><button data-testid="c" style="position:absolute;left:10px;top:30px;width:60px;height:44px">C</button>`), "overlap").length === 0, "the sidebar's items count as fixed");

  const wide = h.layout.width >= 820 ? 40 : 44;
  h.expect(kinds(await run(`<textarea data-testid="ta" style="position:absolute;left:20px;top:20px;width:200px;height:88px"></textarea>`), "field").length === 0, "a textarea is not measured against the one-line field");
  h.expect(kinds(await run(`<input data-testid="in" style="position:absolute;left:20px;top:20px;width:200px;height:88px">`), "field").length === 1, "a one-line input of 88 is found");
  h.expect(wide > 0, "view known");

  h.expect(kinds(await run(`<nav data-testid="side-nav" style="position:absolute;left:0;top:0;width:72px"><span data-testid="side-label" style="position:absolute;left:4px;top:20px">Home</span></nav>`), "edge").length === 0, "the sidebar's label at 4 px is not «edge»");
  h.expect(kinds(await run(`<span data-testid="label" style="position:absolute;left:4px;top:20px">Home</span>`), "edge").length === 1, "the same label outside the sidebar is");
};
