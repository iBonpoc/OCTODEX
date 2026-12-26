/**
 * e2e 5381 — a section's title with the phone's bigger text (DS §4.3): «Материалы» ran over the group's sum «$152.84» at 390.
 * RU / EN / ES, 1.25: the title's glyphs end before the sum, the sum is whole, both inside the row. Red before: they overlap.
 */
const { useFontScale } = require("../fontScale.cjs");
const line = require("../estimateLine.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await useFontScale(p, 1.25);
  const names = { ru: "Материалы", en: "Materials", es: "Materiales" };
  for (const [lang, name] of Object.entries(names)) {
    await h.go("/today");
    await h.seed("octo.lang.v1", lang);
    // a fresh draft for every language: the one of the run before would come back with its line
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.")).forEach((k) => localStorage.removeItem(k)));
    await h.go("/estimate/new?customerId=c2&propertyId=p2");
    await line.ready(h);
    await line.press(h, "new");
    await p.locator('[data-testid^="est-name-"]').locator("visible=true").first().locator("textarea").fill("Coil");
    await p.locator('[data-testid^="est-price-"]').locator("visible=true").first().locator("input").fill("152.84");
    await p.locator('[data-testid^="est-kind-"]').locator("visible=true").first().getByRole("button").first().click();
    await h.sheet().getByText(name, { exact: true }).first().click();
    await line.fold(h);
    await line.editorMenu(h, "est-group-by-kind");
    const head = p.locator('[data-testid^="est-section-"]').locator("visible=true").first();
    await head.waitFor({ timeout: 5000 });
    const measure = () => head.evaluate((root) => {
      /** the drawn glyphs of every text of the heading (a range per text node: a box may be narrower than the word it holds) */
      const words = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!/[\p{L}\d]/u.test(n.textContent)) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        const rects = [...r.getClientRects()].filter((x) => x.width);
        words.push({ text: n.textContent.trim(), left: Math.min(...rects.map((x) => x.left)), right: Math.max(...rects.map((x) => x.right)), own: n.parentElement.getBoundingClientRect() });
      }
      const sum = words.find((w) => w.text.includes("$"));
      const title = words.find((w) => w !== sum && /\p{L}/u.test(w.text));
      return { title: title.text, titleRight: Math.round(title.right), sum: sum.text, sumLeft: Math.round(sum.left), sumRight: Math.round(sum.right), sumOwn: Math.round(sum.own.right), win: window.innerWidth };
    });
    for (const state of ["open", "folded"]) {
      if (state === "folded") await head.locator('[data-testid^="est-sec-toggle-"]').click();
      // two frames: the title measures itself, then stands at its scale
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      const at = await measure();
      const who = `${lang} ${state}: «${at.title}»`;
      h.expect(at.title.startsWith(name.slice(0, 3)), `${who} is the group's title`);
      h.expect(at.titleRight <= at.sumLeft, `${who} ends before the sum (${at.titleRight} ≤ ${at.sumLeft})`);
      h.expect(at.sum === "$152.84" && at.sumRight <= at.sumOwn + 1 && at.sumRight <= at.win, `${who}: the sum is whole (${at.sum})`);
      await h.shot(`${state}-${lang}`);
    }
  }
};
