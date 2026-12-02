/**
 * #2215 S15 (founder 02.12: «давай начнем с подписи»): the spring pen. The client page /p/, every view: an «L» with a sharp
 * corner drawn on the field → the stroke is on the field, it has many points (the pen writes them, not just the two ends),
 * it ends exactly where the finger was lifted, and «Одобрить и подписать» is on. The feel of the spring under a real finger —
 * rule 27, «Натив:» in the PR; the math — test/signaturePen.test.ts.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/p/demo0handyman0estimate0000000001");
  await p.getByPlaceholder(/Ваше имя|Your name/).last().fill("Linda Alvarez");
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();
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
};
