/**
 * e2e 4120 — «Сохранить» before an edit is grey in both themes (DS §7.4 «Выключено», `Button idle`; review #4119 → #4120:
 * the yellow under `dimOpacity` read as off in the light theme and as on, a dull gold, in the dark one). Every view.
 * - the showcase sheet «Закрыть | Сохранить», no edit: «Сохранить» is the cell `surf2`, not dimmed, not pressable (a11y disabled);
 * - after an edit: «Сохранить» is the yellow `acc`, pressable.
 * Finds things by testID; waits on what it checks.
 */
const SURF2 = { light: "rgb(205, 206, 200)", dark: "rgb(58, 60, 66)" };

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  // the button's own fill and opacity: the first element under the testID that is painted
  const look = () =>
    vis("showcase-close-save-save").evaluate((el) => {
      const all = [el, ...el.querySelectorAll("*")];
      const box = all.find((e) => { const b = getComputedStyle(e).backgroundColor; return b && b !== "rgba(0, 0, 0, 0)" && b !== "transparent"; });
      let op = 1;
      for (let e = box; e && e !== el.parentElement; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      return { bg: box ? getComputedStyle(box).backgroundColor : null, op, off: el.getAttribute("aria-disabled") === "true" };
    });
  const waitLook = async (ok, what) => {
    let v = await look();
    for (let i = 0; i < 360 && !ok(v); i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await look(); }
    h.expect(ok(v), `${what} (${JSON.stringify(v)})`);
  };
  await h.go("/settings/design-system/windows");
  await vis("showcase-sheet-closeSave").getByRole("button").first().click();
  await vis("sheet-panel").waitFor({ timeout: 5000 });
  await vis("showcase-close-save-save").waitFor({ timeout: 5000 });
  await waitLook((v) => v.bg === SURF2[h.layout.theme] && v.op === 1 && v.off, "no edit: «Сохранить» is grey surf2, not dimmed, off");
  await h.shot("idle");
  await vis("showcase-close-save-edit").click();
  await waitLook((v) => v.bg !== SURF2[h.layout.theme] && v.op === 1 && !v.off, "an edit: «Сохранить» is the yellow one, on");
};
