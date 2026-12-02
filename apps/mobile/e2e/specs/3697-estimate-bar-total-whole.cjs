/**
 * e2e 3697 — the estimate bar's «Итого» is never cut when the sum CHANGES (#3697, design-reviewer 02.12: «Итого $1,(» on 390 beside
 * «Готово · Отправить»). The one-line fit (`FitText`) measured its words once; a new sum was laid out before the old width was dropped,
 * its measuring layer never laid out again and the sum stayed in a 38-wide box. By testID (rule 19), every view:
 * - С1 ДАНО a new estimate on a phone (the bar with «Итого $0.00») КОГДА a line $1,000 is typed ТОГДА «Итого» reads $1,000.00 and the
 *   sum's drawn words fit inside its box (nothing cut), clear of «Готово»;
 * - С2 ДАНО that estimate КОГДА the price becomes $123,456 ТОГДА the new sum is measured again and is whole as well;
 * - С3 ДАНО 820 / 1280 (no pinned bar: the step stands in the column) ТОГДА there is no bar «Итого» to cut.
 */
const { waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  if (h.layout.width >= 820) {
    h.expect((await p.getByTestId("est-bar-total").locator("visible=true").count()) === 0, "С3: from 820 there is no pinned bar «Итого»");
    return;
  }
  /** the sum's box and its drawn words (scaled by the fit): the words end inside the box; waits for the sum to read `want` */
  const whole = async (want, what) => {
    await p.waitForFunction((w) => document.querySelector('[data-testid="est-bar-total-sum"]')?.textContent.trim() === w, want, { timeout: 5000 });
    // the fit measures, then draws — wait until the drawn words stand inside the box (a cut stays cut: the wait ends red)
    const fits = () => {
      const box = [...document.querySelectorAll('[data-testid="est-bar-total-sum"]')].find((e) => e.getBoundingClientRect().width > 0);
      const words = [...(box?.querySelectorAll('[dir="auto"], span, div') ?? [])].filter((e) => e.textContent.trim() === box.textContent.trim() && e.children.length === 0)[0];
      if (!box || !words) return { ok: false, why: "no sum" };
      const b = box.getBoundingClientRect();
      const t = words.getBoundingClientRect();
      return { ok: t.width > 0 && t.right <= b.right + 1, why: `words ${Math.round(t.width)} → ${Math.round(t.right)}, box ${Math.round(b.width)} → ${Math.round(b.right)}` };
    };
    const landed = await waited(p.waitForFunction(`(${fits.toString()})().ok`, null, { timeout: 3000 }));
    const r = await p.evaluate(`(${fits.toString()})()`);
    h.expect(landed && r.ok, `${what}: ${want} is whole (${r.why})`);
    const [sum, done] = [await tid("est-bar-total-sum").boundingBox(), await tid("ue-save").boundingBox()];
    h.expect(sum.x + sum.width <= done.x + 1 || sum.y + sum.height <= done.y + 1, `${what}: the sum stands clear of «Готово»`);
  };
  await line.addCustom(h, "Work", 1000);
  await line.wholeBar(h);
  await whole("$1,000.00", "С1");
  await h.shot("total-1000");
  await p.locator('[data-testid^="est-line-"]').first().click();
  await p.locator('[data-testid^="est-price-"]').locator("visible=true").first().locator("input").fill("123456");
  await line.fold(h);
  await line.wholeBar(h);
  await whole("$123,456.00", "С2");
};
