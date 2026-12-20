/**
 * e2e 314 — «Заливка», the one way a chosen item looks (DS «Выделение выбранного», #1306), every view, by testID: the sample
 * in the showcase answers a press, the chosen one is a radio that is checked, and its fill is neither the accent nor a status colour.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/rows");
  await vis("showcase-rows-fill").waitFor({ timeout: 8000 });
  await vis("showcase-fill-full").click();
  h.expect(/Выбрано: Подробно/.test(await vis("showcase-fill-chosen").innerText()), "the press chooses");
  h.expect((await vis("showcase-fill-full").getAttribute("aria-checked")) === "true", "the chosen one is checked");
  h.expect((await vis("showcase-fill-brief").getAttribute("aria-checked")) !== "true", "the other one is not");
  // «Выбранное» (#4890, «Е»): the 2-wide accent frame, the background unchanged — never a yellow fill
  const look = await vis("showcase-fill-full").evaluate((el) => {
    const st = [el, ...el.querySelectorAll("*")].map((n) => getComputedStyle(n));
    return { frame: st.find((x) => parseFloat(x.borderTopWidth) >= 2)?.borderTopColor ?? "", fill: st.map((x) => x.backgroundColor).find((c) => c === "rgb(226, 193, 94)") ?? "" };
  });
  h.expect(look.frame === "rgb(226, 193, 94)" && !look.fill, `the chosen one has the accent frame and no yellow fill (${JSON.stringify(look)})`);
  await h.shot("fill");
};
