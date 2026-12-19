/**
 * e2e 4141 — the contact row's street is never cut with «…»: when it does not fit it takes a second line, never a third (DS §12.13.0
 * ч.3; #4141: the job's row at 1280 stands beside three circles — «2207 Ocean P…» 107 of 132 px). Every view.
 * - the job JOB-0003: the street «2207 Ocean Park Blvd» whole — not clamped, at most 2 lines;
 * - the showcase's long name and long street «12345 West Sunset Boulevard» beside three circles: the street whole on at most 2
 *   lines, the name one line (3 lines at most, DS §8).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the row's street: the text element holding it, its lines and whether the clamp cut it
  const street = (id, text) =>
    tid(id).evaluate((el, text) => {
      const a = [...el.querySelectorAll("*")].find((d) => d.childElementCount === 0 && d.textContent.trim() === text);
      if (!a) return null;
      const lh = parseFloat(getComputedStyle(a).lineHeight) || 16;
      return { lines: Math.round(a.getBoundingClientRect().height / lh), cut: a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1 };
    }, text);
  await h.go("/job/j3");
  // 390: the job card's bottom bar (#4692) holds the circles — no row, no street line
  await p.locator('[data-testid="job-contact"], [data-testid="job-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.fonts.status === "loaded");
  if ((await p.getByTestId("job-contact").locator("visible=true").count()) > 0) {
    const job = await street("job-contact", "2207 Ocean Park Blvd");
    h.expect(job && !job.cut && job.lines <= 2, `the job: the street whole, at most 2 lines (${JSON.stringify(job)})`);
  }
  await h.go("/settings/design-system/parts");
  await tid("showcase-contact-row-long").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.fonts.status === "loaded");
  const long = await street("showcase-contact-row-long", "12345 West Sunset Boulevard");
  h.expect(long && !long.cut && long.lines <= 2, `the showcase: a long street whole, at most 2 lines (${JSON.stringify(long)})`);
  const name = await street("showcase-contact-row-long", "Alexandria Montgomery-Whitfield");
  h.expect(name && name.lines === 1, `the showcase: the name stays one line (${JSON.stringify(name)})`);
  h.expect((await p.getByTestId("showcase-contact-row-long-map").locator("visible=true").count()) === 1, "the long row has its route circle (three circles)");
};
