/**
 * #2215 S15 (founder 02.12: «давай начнем с подписи»): the spring pen. The client page /p/, every view: an «L» with a sharp
 * corner drawn on the field → the stroke is on the field, it has many points (the pen writes them, not just the two ends),
 * it ends exactly where the finger was lifted, and «Одобрить и подписать» is on. The feel of the spring under a real finger —
 * rule 27, «Натив:» in the PR; the math — test/signaturePen.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/p/demo0handyman0estimate0000000001");
  // #5146 А10 (founder 23.12: «поле подписи появлялось только после того, когда он нажмет… I agree»): before the consent — only it
  const seen = (id) => p.getByTestId(id).locator("visible=true").count();
  await p.getByTestId("sign-consent").locator("visible=true").last().waitFor({ timeout: 8000 });
  h.expect((await seen("signature-pad")) === 0 && (await seen("signature-confirm")) === 0 && (await p.getByPlaceholder(/Ваше имя|Your name/).count()) === 0, "before the consent: no name, no field, no «Одобрить и подписать»");
  await p.getByTestId("sign-next").locator("visible=true").last().scrollIntoViewIfNeeded();
  await h.shot("before-consent");
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  await p.getByTestId("signature-pad").locator("visible=true").last().waitFor({ timeout: 3000 });
  h.expect(!(await p.getByRole("button", { name: /Одобрить и подписать|Approve and sign/ }).last().isEnabled()), "consent on, no name: the button does not sign yet");
  await p.getByPlaceholder(/Ваше имя|Your name/).last().fill("Linda Alvarez");
  const pad = p.getByTestId("signature-pad").locator("visible=true").last();
  await pad.scrollIntoViewIfNeeded();
  const bb = await pad.boundingBox();
  h.expect(!!bb, "the signature field is on the page");
  const x0 = Math.round(bb.x + 30), y0 = Math.round(bb.y + 30);
  const corner = { x: x0 + 160, y: y0 };
  const end = { x: corner.x, y: Math.round(bb.y + bb.height - 30) };
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  await p.mouse.move(corner.x, corner.y, { steps: 20 });
  await p.mouse.move(end.x, end.y, { steps: 20 });
  await p.mouse.up();
  const approve = p.getByRole("button", { name: /Одобрить и подписать|Approve and sign/ }).last();
  await pad.locator("path").first().waitFor({ timeout: 5000 });
  h.expect(await approve.isEnabled(), "the stroke is on the field — «Одобрить и подписать» is on");
  const ds = await pad.locator("path").evaluateAll((els) => els.map((e) => e.getAttribute("d") ?? ""));
  const nums = ds.join(" ").match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  h.expect(pts.length > 6, `the pen wrote the stroke's points (${pts.length})`);
  const lx = end.x - bb.x, ly = end.y - bb.y;
  const near = Math.min(...pts.map((q) => Math.hypot(q.x - lx, q.y - ly)));
  h.expect(near < 2, `the stroke ends where the finger was lifted (${near.toFixed(1)} px off)`);
  await h.shot("pen-corner");
  await h.shot("signed-field");

  // the consent taken back: the stroke goes with it, the name stays; nothing is signed
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  await p.getByTestId("signature-pad").locator("visible=true").first().waitFor({ state: "detached", timeout: 3000 });
  h.expect((await seen("signature-confirm")) === 0, "the consent off: nothing to sign with");
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
  await p.getByTestId("signature-pad").locator("visible=true").last().waitFor({ timeout: 3000 });
  h.expect((await p.getByPlaceholder(/Ваше имя|Your name/).last().inputValue()) === "Linda Alvarez", "the name is still there");
  h.expect((await seen("signature-clear")) === 0, "the field is empty again: a new stroke for a new consent");
};
