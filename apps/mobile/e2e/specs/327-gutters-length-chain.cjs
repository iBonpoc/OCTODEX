/**
 * e2e 327 — #1316 (founder 13.11): a length typed WITHOUT «Done» — feet, «Далее», inches (the cursor goes on to the fraction by itself),
 * the fraction by buttons: 12′ 7⅝″ and 12′ 7 11/16″ (the sixteenths behind «1/16»). Every view. Finds things by testID and roles;
 * waits on what it checks (no pauses).
 */
const { skipLength, enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const field = (id) => tid(id).locator("input");
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const lengths = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => e.geom?.lengthIn).filter((x) => x !== undefined), KEY);
  /** the field has the focus AND its text is selected (a digit typed replaces it — `selectOnFocus`): typing before that would append */
  const focused = (id) => p.waitForFunction((tid0) => { const root = [...document.querySelectorAll(`[data-testid="${tid0}"]`)].find((e) => e.getBoundingClientRect().height > 0); const el = document.activeElement; return !!root && root.contains(el) && el.tagName === "INPUT" && el.selectionStart === 0 && el.selectionEnd === el.value.length; }, id, { timeout: 5000 });

  /** the sheet is gone; else say what it shows (a bad length, the fields) */
  const closed = async (what) => {
    try { await tid("quick-length").waitFor({ state: "detached", timeout: 5000 }); } catch (e) {
      throw new Error(`the length sheet stays ${what}: ${(await tid("quick-length").innerText()).replace(/\s+/g, " ")} | ft=${await field("quick-length-ft").inputValue()} in=${await field("quick-length-in").inputValue()}`);
    }
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // #3319: 12′ 7⅝″ — «12» → the return key (on the iPhone — «Далее» on our bar over the number pad) → the inches have the focus → «7» →
  // the cursor goes to the fraction by itself → «5/8» typed → the return key there applies
  await stroke([b.x + b.width * 0.08, b.y + b.height * 0.3], [b.x + b.width * 0.4, b.y + b.height * 0.3]);
  await tid("quick-length").waitFor({ timeout: 5000 });
  await focused("quick-length-ft");
  h.expect((await tid("quick-length-next").count()) === 0, "no «Далее» button in the row of fields (#3319)");
  await field("quick-length-ft").fill("12");
  await p.keyboard.press("Enter");
  await focused("quick-length-in");
  await p.keyboard.type("7");
  await focused("quick-length-frac");
  await h.shot("fraction");
  await p.keyboard.type("5/8");
  await p.keyboard.press("Enter");
  await closed("after the return key in the fraction");
  await p.waitForFunction(([k]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && e.geom?.lengthIn === 151.625), [KEY], { timeout: 8000 });
  h.expect((await lengths()).includes(151.625), `12′ 7⅝″ = 151.625″ in the store (${JSON.stringify(await lengths())})`);

  // 12′ 7 11/16″: the fraction typed with a backslash «11\16» — it becomes «11/16» when the field is left
  await stroke([b.x + b.width * 0.08, b.y + b.height * 0.5], [b.x + b.width * 0.4, b.y + b.height * 0.5]);
  await tid("quick-length").waitFor({ timeout: 5000 });
  await focused("quick-length-ft");
  await field("quick-length-ft").fill("12");
  // the return key and the digits at once (no waiting for the focus): they go into the inches, never into the feet («127»)
  await p.keyboard.press("Enter");
  await p.keyboard.type("7");
  h.expect((await field("quick-length-ft").inputValue()) === "12" && (await field("quick-length-in").inputValue()) === "7", `the digits after the return key are the inches (ft ${await field("quick-length-ft").inputValue()}, in ${await field("quick-length-in").inputValue()})`);
  await focused("quick-length-frac");
  await p.keyboard.type("11\\16");
  await field("quick-length-ft").focus();
  await p.waitForFunction(() => document.querySelector('[data-testid="quick-length-frac"] input')?.value === "11/16", null, { timeout: 5000 });
  await tid("quick-length-apply").getByRole("button").click();
  await closed("after «Применить» (11/16)");
  await p.waitForFunction(([k]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && e.geom?.lengthIn === 151.6875), [KEY], { timeout: 8000 });
  h.expect((await lengths()).includes(151.6875), `12′ 7 11/16″ = 151.6875″ in the store (${JSON.stringify(await lengths())})`);

  // 15″ is wrong at once and «Применить» waits; «3/17» is no fraction; 0″ goes on to the fraction by itself
  await stroke([b.x + b.width * 0.08, b.y + b.height * 0.7], [b.x + b.width * 0.4, b.y + b.height * 0.7]);
  await tid("quick-length").waitFor({ timeout: 5000 });
  await focused("quick-length-ft");
  await field("quick-length-in").focus();
  await focused("quick-length-in");
  // #3920: the tape's place before any warning — a warning never moves it
  const tapeY = async () => (await tid("quick-length-tape").boundingBox()).y;
  const y0 = await tapeY();
  await p.keyboard.type("15");
  await tid("quick-length-bad").waitFor({ timeout: 5000 });
  const inv = (id) => field(id).getAttribute("aria-invalid");
  h.expect((await inv("quick-length-in")) === "true" && (await inv("quick-length-ft")) !== "true", "#3920: 15″ — the inches field framed as wrong, the feet not");
  h.expect(Math.abs((await tapeY()) - y0) < 1, `#3920: the warning does not move the tape (${y0} → ${await tapeY()})`);
  h.expect(await tid("quick-length-apply").getByRole("button").isDisabled(), "15″: «Применить» is dimmed");
  await p.keyboard.press("Backspace");
  await p.keyboard.press("Backspace");
  await p.keyboard.type("0");
  await focused("quick-length-frac"); // 0″ is complete: the fraction is the step
  await tid("quick-length-bad").waitFor({ state: "detached", timeout: 5000 });
  await p.keyboard.type("3/17");
  await field("quick-length-ft").focus();
  await tid("quick-length-bad").waitFor({ timeout: 5000 });
  h.expect(/1\/2|3\/16/.test(await tid("quick-length-bad").innerText()), "the warning names the fraction");
  h.expect((await inv("quick-length-frac")) === "true", "#3920: 3/17 — the fraction field framed as wrong");
  h.expect(await tid("quick-length-apply").getByRole("button").isDisabled(), "3/17: «Применить» is dimmed");
};
