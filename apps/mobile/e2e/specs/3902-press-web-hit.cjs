/**
 * e2e 3902 — the touch zone of a small control on the web is 44 (rule 3; DS §7.1). Every view.
 * react-native-web ignores `hitSlop`: the «?» (visible 18) was pressable only by its own 18 px (#3889). `Press` now draws the
 * same slop as a transparent layer (`press-hit-zone`) under the control: 44 × 44 around the «?», the «?» itself still 18.
 * - the layer is 44 × 44 and centred on the «?»; the «?» keeps its 18;
 * - a tap 9 px to the right of the «?» (outside the visible circle, inside 44) opens its help — the way out «Изменить в настройках».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/settings/design-system/windows");
  const help = tid("showcase-help-setting").first();
  await help.waitFor({ timeout: 8000 });
  await help.scrollIntoViewIfNeeded();
  const hb = await help.boundingBox();
  const zone = await help.getByTestId("press-hit-zone").boundingBox();
  h.expect(hb && Math.round(hb.width) === 18 && Math.round(hb.height) === 18, `the «?» stays 18 (${hb && `${Math.round(hb.width)}×${Math.round(hb.height)}`})`);
  h.expect(zone && Math.round(zone.width) === 44 && Math.round(zone.height) === 44, `the zone is 44 × 44 (${zone && `${Math.round(zone.width)}×${Math.round(zone.height)}`})`);
  h.expect(zone && hb && Math.abs(zone.x + zone.width / 2 - (hb.x + hb.width / 2)) <= 1 && Math.abs(zone.y + zone.height / 2 - (hb.y + hb.height / 2)) <= 1, "the zone is centred on the «?»");
  // a tap beside the circle: the top element there is the «?»'s own zone, and the tap opens the help
  const x = hb.x + hb.width + 9, y = hb.y + hb.height / 2;
  const mine = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="showcase-help-setting"]'), [x, y]);
  h.expect(mine, "9 px beside the «?» is still the «?»");
  await p.mouse.click(x, y);
  h.expect(await tid("showcase-help-setting-to").waitFor({ timeout: 5000 }).then(() => true, () => false), "a tap beside the «?» opens its help");
};
