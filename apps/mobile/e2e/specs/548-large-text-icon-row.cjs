/**
 * The bigger system text (DS §4.3, #2761): one step bigger (iOS Dynamic Type 1.25, `e2e/fontScale.cjs`), every view.
 * #4259 PR6: the lead's row of four captioned icons (`IconRow`) became the contact row (`ContactRow`) — what this spec guarded moved:
 * - the contact row `lead` (820/1280) or the card's bottom bar `lead-bar` (390, #4692): call · SMS · route stand on one line, inside the
 *   screen; the row keeps the phone (the bar has no phone — SPEC 18.12);
 * - the object's name and its status line under it (`lead-screen-subtitle`) do not cross.
 */
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  await useFontScale(p, 1.25);
  await h.go("/lead/l1");
  const phone = h.layout.width < 820;
  const row = p.getByTestId(phone ? "lead-bar" : "lead").locator("visible=true").first();
  await row.waitFor({ timeout: 5000 });
  const boxes = [];
  for (const c of ["call", "sms", "map"]) {
    const b = await p.getByTestId(`lead-${c}`).locator("visible=true").first().boundingBox();
    h.expect(!!b, `the ${c} circle is there`);
    boxes.push(b);
  }
  const vw = await p.evaluate(() => window.innerWidth);
  const tops = new Set(boxes.map((b) => Math.round(b.y + b.height / 2)));
  h.expect(tops.size === 1, `the circles on one line (${[...tops].join(", ")})`);
  for (const b of boxes) h.expect(b.x >= 0 && b.x + b.width <= vw + 0.5, `a circle stays on the screen (${Math.round(b.x)}–${Math.round(b.x + b.width)} of ${vw})`);
  if (!phone) h.expect(/555-0170/.test(await row.innerText()), "the phone stays in the row");

  // the name and the status line under it do not cross
  const name = await p.getByTestId("screen-title").locator("visible=true").first().boundingBox();
  const status = await p.getByTestId("lead-screen-subtitle").locator("visible=true").first().boundingBox();
  h.expect(status.y >= name.y + name.height - 0.5, `the status line is under the name (${Math.round(status.y)} ≥ ${Math.round(name.y + name.height)})`);
  await h.shot("lead");
};
