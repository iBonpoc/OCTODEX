/**
 * #3013 (code-reviewer on the merge with main, 28.11): the object's status line under the name («✓ Оплачено · $342.00», #3012) is
 * the invoice's — a screen asks for it. Since #4015 PR 7а the visit asks for it too (DS §12.13.0 part 2): its status is the head's line
 * under the day («◷ Идёт · 9:00–12:00 · Ivan»), the lead's pill `visit-status` is gone — said once, never twice and never in two
 * different words («Назначен» over «В пути»). Every view, by testID: the visit — one header status (`visit-head-status`), no
 * `visit-status`; the invoice — its status line with its header status is there. (`<screen>-subtitle` is not the
 * test: the Screen's own subtitle carries the same testID.)
 */
exports.run = async (h) => {
  const p = h.page;
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visit/v1");
  // #4015 PR 7а (DS §12.13.0 part 2): the visit's status is the head's line under the day — the lead's pill is gone (one status)
  await p.getByTestId("visit-head-status").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await count("visit-head-status")) === 1, "the visit's status is its one line under the day");
  h.expect((await count("visit-status")) === 0, "no second status pill");

  // the invoice asks for it: «✓ status · sum» under the name
  await h.go("/invoice/i1");
  await p.getByTestId("invoice-head-status").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await count("invoice-head-status")) === 1, "the invoice keeps its status line (its status once, under the name)");
  // #3131 В3б: a long status line wraps inside its text — the «·» stays on the first line beside the status, never starts a line.
  // The column is narrowed in the page so the line must wrap at every width.
  const wrap = await p.evaluate(() => {
    // `<screen>-subtitle` is also the Screen's own subtitle (see above): the line is found from its separator
    const sep = [...document.querySelectorAll('[data-testid="invoice-screen-subtitle-sep"]')].find((n) => n.offsetParent);
    const line = sep?.parentElement;
    const text = line?.querySelector('[data-testid="invoice-screen-subtitle-text"]');
    if (!line || !sep || !text) return null;
    line.style.width = "140px";
    const lh = parseFloat(getComputedStyle(text.firstElementChild ?? text).lineHeight) || 16;
    const first = line.firstElementChild.getBoundingClientRect();
    return { sepTop: sep.getBoundingClientRect().top, statusTop: first.top, textH: text.getBoundingClientRect().height, lh };
  });
  h.expect(!!wrap, "the invoice's status line has its own separator «·» and text");
  h.expect(Math.abs(wrap.sepTop - wrap.statusTop) <= 3, `the «·» stays on the first line beside the status (sep ${wrap.sepTop}, status ${wrap.statusTop})`);
  h.expect(wrap.textH > 0, "the line's text is drawn beside the «·»");
  await h.shot(1);
};
