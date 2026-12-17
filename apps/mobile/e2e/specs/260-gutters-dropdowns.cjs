/**
 * e2e 260 — material, profile and thickness of a gutter are dropdowns, the size row is as wide as its content
 * (#677 founder 09.11: «Материал, профиль, толщина — селекторы»; «Строка "Размер" слишком широкая»). Every view.
 * Finds things by testID; waits on what it checks (no pauses).
 */
const { openProps, skipLength, pickAttr, attrShown, attrKeys, attrChosen, openAttrMore, tilesEven, pairFits, enableGutters } = require("../gutters.cjs");
const { kindFor, openSetPage } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").waitFor({ timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.08, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.08 + (0.37 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  if (!wide) await openProps(p);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  await openAttrMore(p); // the material and the gauge are under «Ещё» (#2412 G1)
  for (const f of ["attr-material", ...((await tid("attr-gauge-button").count()) ? ["attr-gauge"] : [])]) {
    await tid(`${f}-button`).waitFor({ timeout: 5000 });
    h.expect((await tid(f).getByRole("radio").count()) === 0, `${f}: closed — a field, no chips`);
  }
  // the material and the gauge share one row (founder 27.11, #2984) — side by side, nothing cut (#3051)
  if (await tid("attr-gauge-button").count()) {
    const bad = await pairFits(p, "attr-material", "attr-gauge");
    h.expect(bad === "", `pair in one line (${bad || "attr-material · attr-gauge"})`);
  }
  // #4154: the profile and the size are on the page «Вид gutter» (behind «Сменить вид ›»): the size a field there, closed
  await kindFor(p, "attr-size");
  await tid("attr-size-button").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-size").getByRole("radio").count()) === 0, "attr-size: closed — a field, no chips");
  // #3051: the profile tiles are one width and height, in one row
  { const bad = await tilesEven(p, "attr-profile"); h.expect(bad === "", `the profile tiles are even (${bad})`); }
  // the profile: tiles with icons (#2986) — a pick checks it and the window says it
  const profiles = await attrKeys(p, "attr-profile");
  h.expect(profiles.length >= 2 && (await tid("attr-profile-button").count()) === 0, `the profile tiles (${profiles.length})`);
  const before = await attrChosen(p, "attr-profile");
  const other = profiles.find((k) => k !== before);
  const name = await pickAttr(p, "attr-profile", other);
  h.expect((await attrShown(p, "attr-profile")) === name, `the field shows the pick: ${name}`);
  await h.shot("dropdowns");

  // the settings (#931; #4463: every one-value field is a dropdown, DS А2 — no chips, no segments): a closed dropdown (`<id>-button`); a pick is saved
  const pages = { gutter: ["gset-run-profile", "gset-run-size", "gset-run-material", "gset-run-gauge"], downspout: ["gset-ds-shape", "gset-ds-size", "gset-ds-style", "gset-ds-material", "gset-ds-gauge"] };
  let found = 0;
  for (const [part, fields] of Object.entries(pages)) {
    await openSetPage(h, part);
    for (const f of fields) {
      const button = p.getByTestId(`${f}-button`).locator("visible=true");
      if (!(await button.count())) {
        h.expect(/gauge/.test(f), `${f} is on the page`); // a thickness is offered only for a material that has one
        continue;
      }
      await button.scrollIntoViewIfNeeded();
      h.expect((await p.getByTestId(f).getByRole("radio").count()) === 0, `${f}: a closed dropdown shows no chips`);
      found++;
    }
  }
  h.expect(found >= 7, `the fields are found: ${found}`);
  // a pick is kept: the gutter's size — change, reload, the same value
  await openSetPage(h, "gutter");
  const dd = "gset-run-size";
  await tid(`${dd}-button`).scrollIntoViewIfNeeded();
  const was = (await tid(`${dd}-button`).innerText()).trim();
  await tid(`${dd}-button`).click();
  const items = p.locator(`[data-testid^="${dd}-"]:not([data-testid="${dd}-button"]):not([data-testid="${dd}-picker"])`).locator("visible=true");
  await items.first().waitFor({ timeout: 5000 });
  const names = await items.allInnerTexts();
  const i = names.findIndex((x) => x.trim() && !was.includes(x.trim()));
  h.expect(i >= 0, `${dd}: the menu has another value`);
  const want = names[i].trim();
  await items.nth(i).click();
  await p.waitForFunction(([id, w]) => (document.querySelector(`[data-testid="${id}-button"]`)?.textContent || "").includes(w), [dd, want], { timeout: 5000 });
  await openSetPage(h, "gutter");
  h.expect((await tid(`${dd}-button`).innerText()).includes(want), `${dd}: «${want}» is kept after a reload`);
};
