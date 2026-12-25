/**
 * e2e 4661 (PR-2) — the switch's «off» no longer looks like «on» (founder 18.12, «Дизайн-аудит GoRix» п.5; DS §9 А5). Every view.
 * - off: the opaque track `trackOff` and the light knob `knobOff` (dark #5A5D64 / #EEEFF1, light #3E4147 / #FFFFFF);
 * - on: the yellow track `acc` and the dark knob `onAcc` — the two knobs differ, the two tracks differ.
 * The showcase «Выбор»: «Весь день» starts on, a tap turns it off. Finds things by testID; waits on what it checks.
 */
const TRACK_OFF = { dark: "rgb(90, 93, 100)", light: "rgb(62, 65, 71)" };
const KNOB_OFF = { dark: "rgb(238, 239, 241)", light: "rgb(255, 255, 255)" };
const { waited } = require("../sheet.cjs");
const ACC = "rgb(226, 193, 94)";
const ON_ACC = "rgb(28, 26, 18)";
exports.run = async (h) => {
  const p = h.page;
  const theme = h.layout.theme;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  // the switch picture: the track is `toggle-part`, the knob — its 16–20 wide child
  const lookIn = () => {
    const el = [...document.querySelectorAll('[data-testid="showcase-toggle-allday-switch"]')].find((e) => e.offsetParent !== null);
    if (!el) return { track: "", knob: "" };
    const track = el.querySelector('[data-testid="toggle-part"]');
    const knob = track && [...track.querySelectorAll("div")].find((d) => parseFloat(getComputedStyle(d).width) <= 20 && parseFloat(getComputedStyle(d).width) >= 16);
    return { track: track ? getComputedStyle(track).backgroundColor : "", knob: knob ? getComputedStyle(knob).backgroundColor : "", corners: track && knob ? [getComputedStyle(track).borderTopLeftRadius, getComputedStyle(knob).borderTopLeftRadius].join(" ") : "" };
  };
  // waits on the very colours it checks (CHECKS §9 №3), then says what it saw
  const until = async (want, what) => {
    const ok = await waited(p.waitForFunction(([src, want]) => { const r = new Function(`return (${src})()`)(); return r.track === want.track && r.knob === want.knob; }, [lookIn.toString(), want], { timeout: 4000 }));
    const r = await p.evaluate((src) => new Function(`return (${src})()`)(), lookIn.toString());
    h.expect(ok, `${what} (${JSON.stringify(r)})`);
  };

  await h.go("/settings/design-system/choice");
  await vis("showcase-toggle-allday").waitFor({ timeout: 8000 });
  await until({ track: ACC, knob: ON_ACC }, "on («Весь день» starts on): the dark knob onAcc on the yellow acc");
  // #5349 (founder 25.12): a rounded square, the knob concentric with the track
  const { corners } = await p.evaluate((src) => new Function(`return (${src})()`)(), lookIn.toString());
  h.expect(corners === "8px 5px", `the track and the knob are rounded squares (${corners})`);
  await h.shot("on");

  await vis("showcase-toggle-allday").click();
  await until({ track: TRACK_OFF[theme], knob: KNOB_OFF[theme] }, "off: the light knob knobOff on the opaque trackOff");
  await h.shot("off");
};
