/**
 * e2e 4022-collapsible-preview — DS §12 Collapsible `preview` (#4022): the showcase's «Подробнее» with a picture at the heading's
 * right — 64 × 40 (`component.collapsible.preview`), right of the title; a tap on the picture opens the part. Every view.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/settings/design-system/parts");
  const head = p.getByTestId("showcase-collapsible-preview").locator("visible=true").first();
  await head.scrollIntoViewIfNeeded();
  const pic = p.getByTestId("showcase-collapsible-preview-preview").locator("visible=true").first();
  await pic.waitFor({ timeout: 8000 });
  const b = await pic.boundingBox();
  const hb = await head.boundingBox();
  h.expect(b && Math.round(b.width) === 64 && Math.round(b.height) === 40, `the picture is 64 × 40 (${JSON.stringify(b)})`);
  h.expect(b && hb && b.x + b.width > hb.x + hb.width - 2, "the picture stands at the heading's right edge");
  h.expect((await p.getByTestId("showcase-collapsible-preview-body").count()) === 0, "shut by default");
  h.expect((await head.getAttribute("aria-expanded")) === "false", "the web screen reader hears «свёрнуто» (aria-expanded=false)");
  await pic.click();
  await p.getByTestId("showcase-collapsible-preview-body").locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("showcase-collapsible-preview-body").locator("visible=true").count()) === 1, "the tap on the picture opened the part");
  h.expect((await head.getAttribute("aria-expanded")) === "true", "and «развёрнуто» (aria-expanded=true)");
};
