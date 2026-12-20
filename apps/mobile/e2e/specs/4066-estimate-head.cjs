/**
 * e2e 4066 — the estimate on the one head (DS §12.13.0, #4015 PR 5), the director, every view, by testID.
 * e6 (EST-0006, universal, sent):
 * - part 3: the client's row `est-contact` (☎ · SMS · маршрут) — no row of icons, no «Клиент ›» link under the name;
 * - part 4: the summary `est-summary` — the total once (not in the line under the name), the pair «Подписать здесь» · «Напомнить»
 *   (#4019: the sent estimate's main is «Напомнить»), the main on the right in a row / on top in a column;
 * - 1280: the summary in the right column `estimate-screen-side` (#4064, spec 4064);
 * - the strip «Смета · Подпись на месте» does not move when the section changes; the summary stays.
 */
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();
  await h.go("/estimate/e6");
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  await tid("est-summary").waitFor({ timeout: 5000 });
  // 390: the card's bottom bar (#4692) holds the client's circles; 820/1280: the client's row
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await visCount("estimate-screen-actions")) === 0 && (await visCount("est-call")) === 0, `${w}: no row of icons under the header`);
  // the total once: in the summary, not in the line under the name
  const figure = (await tid("est-summary-figure").innerText()).trim();
  h.expect(/^\$[\d,]+\.\d\d$/.test(figure), `${w}: the summary says the total (${figure})`);
  // #4822: no fact — no line under the name at all (390: the bar's hint says it); the status is the kind line's, over the name
  const sub = (await visCount("estimate-screen-subtitle")) ? (await tid("estimate-screen-subtitle").innerText()).trim() : "";
  h.expect(!(await tid("estimate-head-status").innerText()).includes(figure), `${w}: the total is not in the status either`);
  h.expect(!sub.includes(figure), `${w}: the total is not repeated under the name (${sub})`);
  // the pair: «Напомнить» the main, «Подписать здесь» the second — both in the summary
  const sum = await tid("est-summary").boundingBox();
  const main = await tid("est-send").boundingBox();
  const barOn = (await visCount("est-bar")) > 0;
  // 390 (#4692, design review): one step — one place: the bar holds «Напомнить»; «Подписать здесь» is the strip's tab, not a button
  const second = barOn ? null : await tid("est-sign-here").boundingBox();
  const inside = (b) => b.y >= sum.y - 1 && b.y + b.height <= sum.y + sum.height + 1;
  if (barOn) {
    const bar = await tid("est-bar").boundingBox();
    h.expect(main.y >= bar.y - 1 && !inside(main) && (await visCount("est-sign-here")) === 0 && (await visCount("estimate-screen-sections-sign")) === 1, `${w}: «Напомнить» in the bottom bar, «Подписать здесь» is the strip's tab, no button in the summary`);
  } else h.expect(inside(main) && inside(second), `${w}: both steps stand in the summary`);
  const inRow = !!second && Math.abs(main.y - second.y) <= 2;
  if (!barOn) h.expect(inRow ? second.x < main.x : main.y < second.y, `${w}: ${inRow ? "«Подписать здесь» left of «Напомнить»" : "«Напомнить» over «Подписать здесь»"}`);
  if (w >= 1280) {
    const side = await tid("estimate-screen-side").boundingBox();
    h.expect(sum.x >= side.x - 1 && sum.x + sum.width <= side.x + side.width + 1, "1280: the summary is in the right column");
    // #4114 п.1 (DS §12.12 «Десктоп»): the client's row moved to the right column too, over the summary — not on the left
    const row = await tid("est-contact").boundingBox();
    h.expect(row && row.x >= side.x - 1 && row.x + row.width <= side.x + side.width + 1 && row.y < sum.y, `1280: the client's row in the right column, over the summary (${JSON.stringify(row)})`);
    h.expect((await p.getByTestId("est-contact").locator("visible=true").count()) === 1, "1280: the client's row once");
  } else if (!barOn) {
    const row = await tid("est-contact").boundingBox();
    h.expect(row.y < sum.y, `${w}: the client's row, then the summary`);
  }
  await h.shot("sent");
  // the strip stands still between the sections; the summary stays
  const strip = await tid("estimate-screen-sections").boundingBox();
  await objSection(p, "estimate-screen", "sign");
  const strip2 = await tid("estimate-screen-sections").boundingBox();
  h.expect(Math.abs(strip2.y - strip.y) <= 1, `${w}: the strip does not move (${Math.round(strip.y)} → ${Math.round(strip2.y)})`);
  h.expect((await visCount("est-summary")) === 1, `${w}: the summary stays on «Подпись на месте»`);
};
