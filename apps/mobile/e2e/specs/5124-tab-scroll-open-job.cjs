const { objSection } = require("../objectScreen.cjs");
/**
 * e2e 5124 п.2 (founder 23.12: «как-то странно пролистывается»): the scroll of a short tab ends with its content — the body of a tab
 * is not stretched to a screen. It is stretched only to keep the page still: switching to a short tab with the header folded neither
 * jumps the header nor the strip, and the room goes away once the page is back at its top.
 *
 * e2e 5124 п.3 (founder 23.12: «На эстимейтах не видно главной кнопки»): the approved estimate whose job has visits (EST-0005) has its
 * one step «Открыть работу» (`estimateMain` → open_job) — the bar's button on a phone, under the head on 820, the right column on 1280.
 */
async function shortTab(h) {
  const p = h.page;
  const w = h.layout.width;
  /** the scroller around the sections strip: how far it scrolls, and the empty height under the last thing of the open tab */
  const measure = () =>
    p.evaluate(() => {
      const band = [...document.querySelectorAll('[data-testid="tabs-band"]')].find((n) => n.getClientRects().length);
      // the body of the tab follows the strip (which the web wraps: sticky)
      let wrap = band;
      while (!wrap.nextElementSibling) wrap = wrap.parentElement;
      const body = wrap.nextElementSibling;
      let sv = band;
      while (sv && !/(auto|scroll)/.test(getComputedStyle(sv).overflowY)) sv = sv.parentElement;
      const last = body.lastElementChild;
      const tail = last ? body.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom : body.getBoundingClientRect().height;
      return { tail: Math.round(tail), y: Math.round(sv.scrollTop), band: Math.round(band.getBoundingClientRect().top) };
    });
  const scroll = (y) =>
    p.evaluate((to) => {
      let sv = [...document.querySelectorAll('[data-testid="tabs-band"]')].find((n) => n.getClientRects().length);
      while (sv && !/(auto|scroll)/.test(getComputedStyle(sv).overflowY)) sv = sv.parentElement;
      sv.scrollTop = to;
    }, y);
  for (const [url, screen, long, short] of [
    ["/client/c1", "client-screen", "overview", "estimates"],
    ["/job/j1", "job-screen", "expenses", "overview"],
    ["/lead/l1", "lead-screen", "history", "overview"],
  ]) {
    await h.go(url);
    await p.getByTestId(screen).locator("visible=true").first().waitFor({ timeout: 8000 });
    await objSection(p, screen, short);
    await p.waitForTimeout(300);
    const a = await measure();
    h.expect(a.tail <= 4, `${w}: ${url} «${short}» ends with its content (${a.tail} px of nothing under it)`);
    // the header folded on a long tab, then the short one: nothing jumps
    await objSection(p, screen, long);
    await scroll(10000);
    await p.waitForTimeout(400);
    const b = await measure();
    if (b.y === 0) continue; // a wide window: the long tab does not scroll
    await objSection(p, screen, short);
    await p.waitForTimeout(400);
    const c = await measure();
    h.expect(c.y > 0 && c.band <= b.band + 2, `${w}: ${url} to «${short}» with the page scrolled — the strip stays (${b.band} → ${c.band}, y ${b.y} → ${c.y})`);
    await scroll(0);
    await p.waitForTimeout(400);
    const d = await measure();
    h.expect(d.tail <= 4, `${w}: ${url} back at the top the room is gone (${d.tail})`);
  }
}

async function openJob(h) {
  const p = h.page;
  await h.go("/estimate/e5");
  await p.getByTestId("estimate-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  const step = p.getByTestId("est-open-job-main").locator("visible=true");
  await step.first().waitFor({ timeout: 5000 });
  h.expect((await step.count()) === 1 && /Открыть работу/.test(await step.first().innerText()), "one step «Открыть работу»");
  await h.shot("approved");
  await step.first().click();
  await p.getByTestId("job-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(/\/job\/j1\b/.test(p.url()), `it opens the estimate's job (${p.url()})`);
  // the job done: billing the rest is the card's one yellow button — no «Открыть работу» beside it
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j1" ? { ...j, status: "done" } : j));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await h.go("/estimate/e5");
  await p.getByTestId("estimate-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await p.getByTestId("statement-bill-balance").locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("est-open-job-main").count()) === 0, "the job done: «Выставить остаток» is the one step");
}

exports.run = async (h) => {
  await shortTab(h);
  await openJob(h);
};
