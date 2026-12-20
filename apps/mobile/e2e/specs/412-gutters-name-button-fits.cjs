/**
 * e2e 412 — кнопка имени в шапке холста помещается целиком (#1665; DS §19а: до привязки — «Привязать»). Every view.
 * - a saved draft without a lead or an address: the name button says «Привязать» (1280: «Привязать к лиду или клиенту», #4095), whole — not cut with «…»
 *   (it was «+ Сделать заявк…» at 390, both themes);
 * - it opens «Привязать замер» (the LinkSheet).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-to-lead").waitFor({ timeout: 6000 });

  // the word, whole: its text box is as wide as the text (a cut one is narrower than its scroll width)
  const fit = await tid("draw-to-lead").first().evaluate((root) => {
    const el = [...root.querySelectorAll("*")].find((e) => e.childElementCount === 0 && (e.textContent || "").trim().length > 0);
    return el ? { text: el.textContent.trim(), cut: el.scrollWidth > el.clientWidth + 1, sw: el.scrollWidth, cw: el.clientWidth } : null;
  });
  h.expect(!!fit, "the name button has its word");
  // #4095 (spec 33 П45): the computer (1280) has room for the founder's whole words; the phone and 820 — «Привязать»
  const want = h.layout.width >= 1280 ? "Привязать к лиду или клиенту" : "Привязать";
  h.expect(fit.text === want, `the name button says «${want}» (${fit.text})`);
  h.expect(!fit.cut, `the word is whole, not cut with «…» (${fit.text} ${fit.sw}/${fit.cw})`);
  // #4792: «Привязать» is 40 high on every width (it was 36 from 820)
  const toLead = await tid("draw-to-lead").first().boundingBox();
  h.expect(Math.round(toLead.height) >= 40, `«Привязать» is ≥ 40 high on every width (${Math.round(toLead.height)})`);
  // #1752 (founder 16.11: «фотоаппарат не в единой системе», «Готово другого размера»): the header's buttons are one height
  // (rule 3, founder 21.11 #2350: visible 40 on a phone — `component.button.phone`, the plates follow it; was 36),
  // the camera a plate as «⋯», not a bare icon
  const plate = (id) => p.getByTestId(id).locator("visible=true").first().evaluate((root) => {
    const el = [root, ...root.querySelectorAll("*")].find((e) => { const cs = getComputedStyle(e); return cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent" && parseFloat(cs.borderTopLeftRadius) >= 8; });
    return el ? Math.round(el.getBoundingClientRect().height) : 0;
  });
  await tid("draw-done").waitFor({ timeout: 6000 });
  const heights = { who: await plate("draw-who"), done: await plate("draw-done"), ...((await tid("draw-photos-open").count()) ? { photos: await plate("draw-photos-open") } : {}) };
  // #4750 (rule 3, founder 18.12 #4669: the main button is visible ≥ 44): the others are one height, «Готово» is the main one, 44
  const { done, ...others } = heights;
  const vals = Object.values(others);
  h.expect(vals.every((x) => x === vals[0]) && vals[0] >= 36 && done >= 44, `the header's buttons are one height, each on its plate; the main one ≥ 44 (${JSON.stringify(heights)})`);
  if (h.layout.width <= 390) h.expect("photos" in heights, "the phone has the camera in the header");
  await h.shot("header");

  await tid("draw-to-lead").getByRole("button").click();
  await tid("link-tabs").waitFor({ timeout: 5000 });
};
