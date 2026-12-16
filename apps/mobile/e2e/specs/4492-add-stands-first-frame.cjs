/**
 * #4476: «＋ Позиция» (`est-add-new`) stands in its place from the builder's FIRST frame. The page's Grid guessed its columns' width
 * (`48%`) until `onLayout`: a column 19 px narrower for a frame wrapped the empty hint to one more line and the button jumped 22 px
 * (1280), a press in those frames was lost (#4455). The frame of the button is read on every frame from the press that opens the
 * builder; it never changes.
 */
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const db0 = await h.db();
  const lead = db0.leads.find((l) => !l.customerId && !["won", "lost"].includes(l.status));
  h.expect(!!lead, "a lead without a client in the demo");
  await h.go(`/lead/${lead.id}`);
  await objSection(p, "lead-screen", "estimates");
  // one evaluate records the frames (no round trip between them)
  await p.evaluate(() => {
    window.__addFrames = [];
    const f = () => {
      const b = [...document.querySelectorAll('[data-testid="est-add-new"]')].map((e) => e.getBoundingClientRect()).find((x) => x.height > 0);
      if (b) window.__addFrames.push(`${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}`);
      if (window.__addFrames.length < 30) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await p.getByTestId("lead-new-estimate").locator("visible=true").first().click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await p.waitForFunction(() => window.__addFrames.length >= 30, null, { timeout: 8000 });
  const frames = await p.evaluate(() => window.__addFrames);
  const kinds = [...new Set(frames)];
  h.expect(kinds.length === 1, `«＋ Позиция» never moves in the first frames: ${kinds.join(" → ")}`);
};
