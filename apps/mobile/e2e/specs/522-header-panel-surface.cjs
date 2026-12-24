/**
 * e2e 522 — what «⌄» of a folded header opens has its OWN surface (#2350 follow-up): the related block lies on a card, not bare over
 * the veil and the page text under it. The «⌄» of the estimate and of the lead is a sheet (#5105). By testID (rule 19).
 */
exports.run = async (h) => {
  const p = h.page;
  // the folded bar is the phone's (820/1280 keep the pinned address bar and the in-flow panel)
  if (h.layout.width >= 820) return;
  // fold the header of the screen that is up, then press «⌄» of the folded row
  const openFolded = async () => {
    await p.mouse.move(200, 500);
    await p.mouse.wheel(0, 600);
    // wait for the page to have gone up and to STAND (CHECKS §9 №3): a scroll that lands after the tap (> 8) closes the panel it opened
    await p.waitForFunction(() => {
      const y = Math.max(0, ...[...document.querySelectorAll("div")].map((d) => d.scrollTop));
      const w = window;
      const same = y > 0 && w.__y522 === y;
      w.__y522 = y;
      return same;
    }, null, { timeout: 5000, polling: 200 });
    const toggle = p.getByTestId("hdr-bar-expand").locator("visible=true").first();
    await toggle.waitFor({ timeout: 5000 });
    await toggle.dispatchEvent("click");
  };
  const opaque = (bg, what, min = 0.9) => {
    const m = /rgba?\(([^)]+)\)/.exec(bg);
    const alpha = m ? (m[1].split(",")[3] === undefined ? 1 : parseFloat(m[1].split(",")[3])) : 0;
    h.expect(alpha >= min, `${what}: its own surface is opaque («${bg}»)`);
  };

  await h.go("/invoice");
  const db = await h.db();
  const est = db.estimates.find((e) => e.status === "sent") ?? db.estimates[0];
  await h.go(`/estimate/${est.id}`);
  await p.getByTestId("estimate-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await openFolded();
  // every object's «⌄» is a sheet now (the estimate's and the lead's, #5105): its own glass surface, never the bare veil
  const checkSheet = async (testID, what, shot) => {
    const sheet = p.getByTestId(testID).locator("visible=true").first();
    await sheet.waitFor({ timeout: 8000 });
    // the sheet itself: the nearest painted box over its content (glass, a little under a solid card)
    const bg = await sheet.evaluate((el) => {
      for (let n = el; n && !n.getAttribute("aria-modal"); n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") return c;
      }
      return "transparent";
    });
    opaque(bg, what, 0.85);
    await h.shot(shot);
    await require("../sheet.cjs").pressEscUntilClosed(p);
    await p.getByTestId(testID).waitFor({ state: "detached", timeout: 5000 });
  };
  await checkSheet("estimate-head-details", "the estimate's sheet", "sheet");

  await h.go("/lead/l1");
  await p.getByTestId("lead-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await openFolded();
  await checkSheet("lead-header-details", "the lead's sheet", "lead-sheet");
};
