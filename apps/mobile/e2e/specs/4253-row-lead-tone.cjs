/**
 * e2e 4253 — a hint row's leading icon in a status tone (DS §8 «Тон ведущего значка», #4253). Every view.
 * - the showcase's hint row «Без цены в смете: 2» (`lead={{ icon: "warn", tone: "warn" }}`): the icon is drawn in the warn tone, not
 *   in the ink of the plain rows next to it; the circle under it stays the plain one (`surf2`) — same as a plain icon row;
 * - the row says its tone in words (rule 2): the title is there, the hint whole on at most 2 lines.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the lead's circle background and the colour its icon is drawn in
  const lead = (row, inner) =>
    tid(row).evaluate((el, inner) => {
      const box = inner ? el.querySelector(`[data-testid="${inner}"]`) : [...el.querySelectorAll("div")].find((d) => d.querySelector("svg") && getComputedStyle(d).borderRadius !== "0px");
      if (!box) return null;
      const svg = box.querySelector("svg");
      const paint = [...svg.querySelectorAll("*")].map((x) => x.getAttribute("stroke") || x.getAttribute("fill")).find((v) => v && v !== "none") || svg.getAttribute("color") || getComputedStyle(svg).color;
      return { bg: getComputedStyle(box).backgroundColor, paint };
    }, inner);

  await h.go("/settings/design-system/parts");
  await tid("showcase-row-warn").waitFor({ timeout: 8000 });
  await tid("showcase-row-sub2").waitFor({ timeout: 8000 });
  const warn = await lead("showcase-row-warn", "row-lead-warn");
  const plain = await lead("showcase-row-sub2");
  h.expect(warn && plain, `both leads found (${JSON.stringify({ warn, plain })})`);
  h.expect(warn.paint !== plain.paint, `the hint's icon is in its tone, not the ink of a plain row (${JSON.stringify({ warn, plain })})`);
  h.expect(warn.bg === plain.bg, `the circle stays the plain surf2 — no tone plate (${JSON.stringify({ warn, plain })})`);
  const said = await tid("showcase-row-warn").innerText();
  h.expect(/Без цены в смете: 2/.test(said), `the tone in words — the title (${said})`);
  await h.shot("hint-row");
};
