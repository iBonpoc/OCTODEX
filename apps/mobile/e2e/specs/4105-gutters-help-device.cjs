/**
 * e2e 4105 — #4097 (founder, #4092; spec 33 П44): «Как рисовать» speaks to the device. «Когда телефонная версия, я не думаю, что там
 * нужно писать Ctrl плюс колесо приблизить». The snapshot of #4081 «390» was a narrow window of a computer with a mouse (the e2e page
 * has no touch); a real phone never showed «Ctrl». Here both, every view:
 * - С3 the page with a mouse (a computer, also a narrow window): «Ctrl/⌘ + колесо», no 5th step;
 * - С1 the same page with touch (Chrome's touch emulation: `pointer: coarse`, no hover — as a phone's browser): «Двумя пальцами», no
 *   Ctrl, wheel, mouse or trackpad in the steps, no 5th step.
 * С2 (the tablet app's 5th step — its trackpad or mouse) is native only: the unit test `gutterHelpWords.test.ts` and TestFlight.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const words = async () => (await tid("draw-empty-help").first().textContent()) ?? "";
  const open = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-help-zoom").waitFor({ timeout: 8000 });
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });

  // С3: a mouse — the computer's words
  h.expect(await p.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches), "the check is real: the page has a mouse");
  await open();
  const mouse = await words();
  h.expect(/Ctrl\/⌘/.test(await tid("draw-help-zoom").first().textContent()), `С3 a mouse: the zoom step says Ctrl/⌘ + the wheel («${mouse.slice(0, 160)}»)`);
  h.expect((await tid("draw-help-zoomPad").count()) === 0, "С3 a computer: no 5th step");

  // С1: touch — a phone's browser
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await open();
  h.expect(!(await p.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)), "the check is real: the page has no mouse now");
  const touch = await words();
  h.expect(/Двумя пальцами/.test(await tid("draw-help-zoom").first().textContent()), `С1 touch: the zoom step is the fingers' («${touch.slice(0, 160)}»)`);
  h.expect(!/ctrl|⌘|колес|мыш|тачпад/i.test(touch), `С1 touch: no Ctrl, wheel, mouse or trackpad in «Как рисовать» («${touch}»)`);
  h.expect((await tid("draw-help-zoomPad").count()) === 0, "С1 a phone: no 5th step");
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
};
