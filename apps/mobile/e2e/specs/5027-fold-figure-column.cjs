/**
 * e2e 5027 — one column of figures in a group with rows that open (DS §8.3а, §8.14; #5027, «Что на доме»: the corners' count stood
 * at the edge, the gutters' length — a chevron's width to the left).
 * С1. ДАНО витрина, группа раскрываемых позиций и строка без «⌄». КОГДА любой вид. ТОГДА правый край суммы строки без «⌄» — там же,
 *     где у раскрываемой.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.seed("octo.role.v1", "director");
  await h.go("/settings/design-system/parts");
  await tid("showcase-fold-plain").waitFor({ timeout: 8000 });
  await tid("showcase-fold-plain").scrollIntoViewIfNeeded();
  /** the right edge of the text `$…` inside the element */
  const edge = (id) =>
    tid(id).evaluate((el) => {
      const leaf = [...el.querySelectorAll("*")].find((x) => !x.children.length && /^\$[\d,.]+$/.test((x.textContent || "").trim()));
      return leaf ? leaf.getBoundingClientRect().right : null;
    });
  const fold = await edge("showcase-fold-1");
  const plain = await edge("showcase-fold-plain");
  h.expect(fold !== null && plain !== null && Math.abs(fold - plain) <= 1, `С1: the figures stand in one column (opens ${fold}, plain ${plain})`);
  await h.shot("column");
};
