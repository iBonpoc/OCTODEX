/**
 * #5029: the forms' header («New client», «New estimate», «New lead») stands over the page — once the page goes under it, its
 * plate is there (GORIX-DS §12.12: an editor's plate comes as soon as the page goes under it), with Reduce Motion too (every
 * e2e run has it): the title and «Демо» never lie on the fields.
 */
exports.run = async (h) => {
  const p = h.page;
  const { width } = p.viewportSize();
  await p.setViewportSize({ width, height: 500 });
  for (const [name, url] of [["client", "/client/edit"], ["estimate", "/estimate/new?customerId=c2&propertyId=p2"], ["lead", "/lead/new"]]) {
    await h.go(url);
    const head = p.getByTestId("screen-head").locator("visible=true").first();
    await head.waitFor();
    const plate = p.getByTestId("screen-head-plate").locator("visible=true");
    const opacity = () => plate.first().evaluate((e) => Number(getComputedStyle(e).opacity));
    // from 820 a form with a parent has the pinned address bar above the scroll: the page never goes under it, no plate there
    if (width >= 820 && (await plate.count()) === 0) {
      await p.mouse.move(width / 2, 300);
      await p.mouse.wheel(0, 130);
      // the page has scrolled: a field's scroll parent is not at its top any more
      await p.waitForFunction(() => [...document.querySelectorAll('div')].some((e) => e.offsetParent && e.scrollTop > 0), null, { timeout: 4000 });
      const bar = await head.boundingBox();
      const under = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('input, textarea'), [width / 2, bar.y + bar.height / 2]);
      h.expect(!under, `${name}: the pinned bar — no field under it`);
      await h.shot(name);
      continue;
    }
    h.expect((await plate.count()) === 1, `${name}: the form's header has its plate`);
    h.expect((await opacity()) === 0, `${name}: at the top — no plate`);
    await p.mouse.move(width / 2, 300);
    await p.mouse.wheel(0, 130);
    await p.waitForFunction(
      () => [...document.querySelectorAll('[data-testid="screen-head-plate"]')].some((e) => e.offsetParent && getComputedStyle(e).opacity === "1"),
      null,
      { timeout: 4000 },
    ).catch((e) => h.expect(false, `${name}: scrolled — the plate under the title (${e.message.split("\n")[0]})`));
    await h.shot(name);
  }
};
