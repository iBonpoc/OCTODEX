/**
 * e2e 222 — «Чертёж в PDF» (основатель 09.11, #509; docs/specs/33-gutters-canvas.md П20.25 п.4). Every view.
 * - «Просмотр замера» → «PDF клиенту»: the drawing (an SVG), the gutters with their lengths — no $, no cut, in the
 *   client's language (a draft for nobody: the company's language, en in the US);
 * - «PDF бригаде»: the drawing, «По стене» / «По лицевой», the corner, the parts — in the language of the app of the one who opens
 *   it (ru here; founder 02.12, #3524: «внутри приложения каждый видит на своём языке интерфейса»), no $.
 * The web shows the document in the document view (#4821): the spec reads the view's HTML, nothing prints by itself.
 */
const { skipLength, openView, docsFor, enableGutters, pickTool } = require("../gutters.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  /** the button where it stays: the review slides in, and a press on a button still moving is cancelled — so wait for it to
   *  stand, press; the document view (#4821) shows the drawing, nothing prints; its HTML, the view closed again */
  const printVia = async (id, what) => {
    await docsFor(p, id); // #2989: the crew's documents are in «⋯ → Документы бригады»
    const btn = tid(id).getByRole("button");
    let box = null;
    for (let i = 0; i < 40; i++) {
      const now = await btn.boundingBox();
      if (now && box && now.x === box.x && now.y === box.y) break;
      box = now;
      await p.waitForTimeout(100);
    }
    await watchPrint(p);
    await btn.click();
    const html = await openedDoc(p, "<svg", 10000);
    h.expect((await printCount(p)) === 0, `${what}: nothing printed by itself`);
    await closeDoc(p);
    return html;
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.6;
  await stroke([x0, y], [x1, y]);
  await stroke([x1, y], [x1, y + b.height * 0.2]);
  await waitFor(async () => (await p.getByTestId("draw-svg").first().locator("line:not([id^=halo])").count()) === 2, "an L — a corner");
  await tid("draw-done").waitFor({ timeout: 8000 });
  await openView(p);

  // for the client
  const c = await printVia("view-pdf-client", "client");
  h.expect(c.includes("<svg"), "the client's PDF has the drawing");
  h.expect(c.includes("Gutter drawing") && c.includes("Length"), "in the client's language (the company's: en)");
  h.expect(!/\$\s?\d/.test(c), "no prices for the client");
  h.expect(!c.includes("At the face") && !c.includes("По лицевой"), "no cut for the client");

  // for the crew
  // the web has no «Отправить» beside «Открыть» (#2157: the browser's print preview saves the file itself; a phone shows it)
  h.expect((await p.locator('[data-testid$="-send"][data-testid^="view-pdf-"]').count()) === 0, "the web: no «Отправить» icon in «Документы»");
  const w = await printVia("view-pdf-crew", "crew");
  // the language of this app (ru here), not the company's document language (en) — #3524
  h.expect(w.includes("Раскрой для бригады") && !w.includes("Cut list for the crew"), "the crew's PDF in the app's language (#3524)"); // i18n-old: ok — the company's words must be absent
  h.expect(w.includes("По стене") && w.includes("По лицевой"), "along the wall and along the face");
  h.expect(w.includes("Углы") && w.includes("Детали"), "the corner's cut and the parts");
  h.expect(!/\$\s?\d/.test(w), "no prices for the crew");
  // #1090: the parts read as words and feet-inches (founder, build 1039: «73.16666666666667 фт», «coil · 11.875», «touch_up_paint»)
  const parts = w.slice(w.indexOf("Детали"));
  h.expect(parts.includes("′"), "the parts' lengths are feet-inches");
  // a metal's thickness «0.027″» is a size, not a long decimal (#1766: it was «.027», a code)
  h.expect(!/\d\.\d{3,}(?!\d*″)/.test(parts), "no long decimal in the parts: " + (parts.match(/\d+\.\d{3,}(?!\d*″)[^<]*/) || [""])[0]);
  h.expect(!/touch_up_paint|dsstick|aluminum|(>|· )(coil|rivet)( ·|<)/.test(parts), "no bare code in a part's name");
  h.expect(!/ (фт|ft)\b/.test(parts) || !/\d\.\d/.test(parts), "no «N.N ft»");
  await h.shot("view-pdf");
};
