/**
 * e2e 522 — what «⌄» of a folded header opens has its OWN surface (#2350 follow-up): the related block lies on a card, not bare over
 * the veil and the page text under it. The «⌄» of the estimate and of the lead is a sheet (#5105); the panel under the folded row
 * (`hdr-panel`) is still the Gutters measurement's («what changed since the estimate»). By testID (rule 19).
 */
const { freeLead, autoEstimateOf, skipLength, openView, savedOnce, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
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
  // #5381: the lead's «Обзор» is short now (no «Последние события») — nothing to scroll: «⌄» of the header itself
  await p.getByTestId("lead-header-toggle").locator("visible=true").first().click(); // i18n-old: ok
  await checkSheet("lead-header-details", "the lead's sheet", "lead-sheet");

  // a Gutters measurement whose estimate an older engine counted differently (as 293): its «⌄» is the panel under the folded row
  await h.go("/today");
  const free = freeLead(await h.db());
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go(`/lead/${free.id}`);
  await p.getByTestId("module-gutters-measure").locator("visible=true").getByRole("button").click();
  const surface = p.getByTestId("draw-surface").locator("visible=true").first();
  await surface.waitFor({ timeout: 8000 });
  const b = await surface.boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await p.waitForFunction(() => !!new URL(location.href).searchParams.get("m"), null, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid);
  await p.waitForFunction(([k, m]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).some((x) => x.id === m && x.status === "ready"), [KEY, mid], { timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  let first = true;
  for (const o of st.db.estimates.find((x) => x.id === eid).doc.options)
    for (const l of o.lines)
      if (l.source && l.source.module === "gutters") {
        l.source.engineVersion = "0.0.1";
        if (first) { l.source.qty = String(Number(l.source.qty) + 1); l.quantity = l.source.qty; first = false; }
      }
  await h.seed(KEY, st);
  // #5461: a draft is counted again by itself — not one whose edits wait on this phone: its measurement says so
  await h.seed("octo.drafts.v1.demo", [{ ctx: `edit|${eid}`, at: new Date().toISOString(), estimateId: eid, title: "Edited", doc: st.db.estimates.find((x) => x.id === eid).doc, checkPrice: [] }]);
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await p.getByTestId("view-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  await openFolded();
  const panel = p.getByTestId("hdr-panel").locator("visible=true").first();
  await panel.waitFor({ timeout: 8000 });
  await p.getByTestId("view-engine-changed").locator("visible=true").first().waitFor({ timeout: 5000 });
  // the panel's card: the first painted box inside it that spans its width
  const card = await panel.evaluate((root) => {
    const wide = root.getBoundingClientRect().width;
    for (const n of root.querySelectorAll("div")) {
      const c = getComputedStyle(n).backgroundColor;
      if (c !== "rgba(0, 0, 0, 0)" && n.getBoundingClientRect().width >= wide * 0.9) return c;
    }
    return "transparent";
  });
  opaque(card, "the measurement's panel");
  await h.shot("panel");
  // a tap on the veil shuts it
  const pb = await panel.boundingBox();
  await p.mouse.click(200, Math.min(pb.y + pb.height + 24, 700)); // under the panel, over the bottom bar (#4692)
  await panel.waitFor({ state: "hidden", timeout: 5000 });
};
