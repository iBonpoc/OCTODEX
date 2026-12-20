/**
 * #3013 (code-reviewer on the merge with main, 28.11): the object's status line under the name («✓ Оплачено · $342.00», #3012) is
 * the invoice's — a screen asks for it. Since #4015 PR 7а the visit asks for it too (DS §12.13.0 part 2): its status is the head's line
 * under the day («◷ Идёт · 9:00–12:00 · Ivan»), the lead's pill `visit-status` is gone — said once, never twice and never in two
 * different words («Назначен» over «В пути»). Every view, by testID: the visit — one header status (`visit-head-status`), no
 * `visit-status`; the invoice — its status once, since #4822 in the kind line over the name («Счёт · INV-… · ✓ Оплачено»).
 */
const { objHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visit/v1");
  // #4015 PR 7а (DS §12.13.0 part 2): the visit's status is the head's — the lead's pill is gone (one status)
  await p.getByTestId("visit-head-status").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await count("visit-head-status")) === 1, "the visit says its status once");
  h.expect((await count("visit-status")) === 0, "no second status pill");
  // #4822: in the kind line over the day, not a line under it
  const visit = await objHead(p, "visit-screen", "visit-head");
  h.expect(visit.row && visit.above && !visit.statusUnder, `the visit's status in the kind line over the day (${JSON.stringify(visit)})`);

  // the invoice: «Счёт · INV-… · ✓ status» — the status once, in the kind line over the name (#4822, DS §12.13.0 п.2)
  await h.go("/invoice/i1");
  await p.getByTestId("invoice-head-status").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await count("invoice-head-status")) === 1, "the invoice says its status once");
  const head = await objHead(p, "invoice-screen", "invoice-head");
  h.expect(head.row && head.sep && head.above && !head.statusUnder, `the status in the kind line over the name, after «·», on the kicker's row (${JSON.stringify(head)})`);
  // #3131 В3б → #4822: a narrow kind line wraps «· status» as one piece — the «·» stays beside the status, never alone at a line's end.
  // The line is narrowed in the page so it must wrap at every width.
  const wrap = await p.evaluate(() => {
    const s = [...document.querySelectorAll('[data-testid="invoice-head-status"]')].find((n) => n.offsetParent);
    const line = s?.closest('[data-testid="screen-head-kicker-line"]');
    const kick = line?.querySelector('[data-testid="screen-head-kicker"]');
    const sep = line && [...line.querySelectorAll("*")].find((n) => n.children.length === 0 && n.textContent.trim() === "·" && !kick?.contains(n) && !s.contains(n));
    if (!line || !sep || !s) return null;
    line.style.width = "140px";
    const mid = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; };
    return { sep: mid(sep), status: mid(s), statusH: s.getBoundingClientRect().height };
  });
  h.expect(!!wrap, "the invoice's kind line has its «·» and the status");
  h.expect(Math.abs(wrap.sep - wrap.status) <= 4, `the «·» stays on the status's line (sep ${wrap.sep}, status ${wrap.status})`);
  h.expect(wrap.statusH > 0, "the status is drawn beside the «·»");
  await h.shot(1);
};
