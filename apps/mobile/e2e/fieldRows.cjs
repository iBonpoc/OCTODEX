/**
 * #5481: the fields of one row (`FieldRow`, its cells `field-cell`) are one kind of box: the frames start on one line, are one height,
 * and their values stand on one line (a text field was 46 beside a selector of 44, its text 1 px lower). `level(p, h, where, min)`
 * measures every row in sight; `min` — how many rows must be there.
 */
async function rows(p) {
  return p.evaluate(() => {
    const frame = (cell) => {
      for (const el of cell.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width < 60 || r.height < 30) continue;
        if (el.tagName.toLowerCase() === "svg" && el.querySelector("path")) return r;
        const css = getComputedStyle(el);
        if (parseFloat(css.borderTopWidth) >= 1 && !/rgba\(.*, 0\)|transparent/.test(css.borderTopColor)) return r;
      }
      return null;
    };
    // the middle of what is chosen or typed: the input's, or the selector's own words
    const value = (cell) => {
      const input = cell.querySelector("input");
      if (input) return input.getBoundingClientRect();
      const button = cell.querySelector('[role="button"], button');
      const words = button && document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode();
      return words ? words.parentElement.getBoundingClientRect() : null;
    };
    const mid = (r) => Math.round((r.top + r.height / 2) * 10) / 10;
    const by = new Map();
    for (const cell of document.querySelectorAll('[data-testid="field-cell"]')) {
      if (!cell.getClientRects().length) continue;
      const row = cell.parentElement;
      const box = frame(cell);
      if (!box) continue;
      const v = value(cell);
      by.set(row, [...(by.get(row) ?? []), { top: Math.round(box.top * 10) / 10, h: Math.round(box.height * 10) / 10, mid: v ? mid(v) : null }]);
    }
    return [...by.values()].filter((t) => t.length > 1);
  });
}

exports.level = async (p, h, where, min = 1) => {
  // the frames are drawn a layout after the fields: wait for them to settle level, then say what was found
  let got = [];
  for (let i = 0; i < 20; i++) {
    got = await rows(p);
    const even = (cells, k) => {
      const all = cells.map((c) => c[k]).filter((x) => x !== null);
      return !all.length || Math.max(...all) - Math.min(...all) <= (k === "top" ? 1.5 : 0.5);
    };
    if (got.length >= min && got.every((cells) => ["top", "h", "mid"].every((k) => even(cells, k)))) return;
    await p.waitForTimeout(150);
  }
  h.expect(false, `${where}: the fields of a row are level, one height, one line of values (${JSON.stringify(got)})`);
};
