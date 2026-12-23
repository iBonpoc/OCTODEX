const { objSection } = require("../objectScreen.cjs");
/**
 * e2e 4831 — the stuck tabs band touches the pinned header row, no gap (founder 19.12: «щель 1–2 точки… видна прокрутка»). Every view.
 * С1 ДАНО карточка работы с рядом вкладок, КОГДА страницу прокрутили, пока вкладки не прилипли, ТОГДА верх ленты вкладок не ниже низа шапки
 *    (нет щели) и не выше, чем на STICK_OVERLAP (2), т.е. лента не залезает на строки шапки.
 * By testID (rule 19); waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  // #5124 п.2: a short section ends with its content and the strip never reaches the header — the section here is made long
  await h.go("/job/j1");
  await p.getByTestId("job-screen-sections").locator("visible=true").first().waitFor({ timeout: 8000 });
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const one = raw.db.expenses.find((x) => x.jobId === "j1");
    for (let n = 0; n < 24; n++) raw.db.expenses.push({ ...one, id: `x4831-${n}` });
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await h.go("/job/j1");
  await objSection(p, "job-screen", "expenses");
  await p.mouse.move(Math.round(h.layout.width / 2), 520);
  const seen = [];
  for (let i = 0; i < 24; i++) {
    await p.mouse.wheel(0, 60);
    const r = await p.evaluate(async () => {
      // ~12 frames: the scroll and the band's shift settle (frames, not a fixed sleep)
      for (let k = 0; k < 12; k++) await new Promise((f) => requestAnimationFrame(f));
      const v = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent);
      const hd = v("screen-head-plate") || v("screen-head");
      const band = v("tabs-band");
      if (!hd || !band) return null;
      return { head: hd.getBoundingClientRect().bottom, band: band.getBoundingClientRect().top };
    });
    if (r) seen.push(r);
  }
  // the page is scrolled far past the strip: the last samples stand still, the band is stuck at the header
  const stuck = seen.slice(-6);
  h.expect(stuck.length === 6 && stuck.every((r) => Math.abs(r.band - stuck[0].band) < 0.5), `С1: the tabs stand still under the header (${JSON.stringify(stuck)})`);
  const worst = stuck.reduce((m, r) => Math.max(m, r.band - r.head), -99);
  const over = stuck.reduce((m, r) => Math.min(m, r.band - r.head), 99);
  h.expect(worst <= 0.5, `С1: no gap between the header and the tabs (${worst})`);
  h.expect(over >= -2.5, `С1: the band reaches no more than 2 pt under the header (${over})`);
  await h.shot("stuck");
};
