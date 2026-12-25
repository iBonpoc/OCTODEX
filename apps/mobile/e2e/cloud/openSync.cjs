/**
 * The cards of what the server refused or keeps refusing live in the sheet of the one sync line (#5362, DS §15.3б): a tap on the line
 * (over the tabs; in a card's bar; in the side menu) opens it. `maybe` — there may be nothing to say: no line, nothing to open.
 */
module.exports = async (h, { maybe = false } = {}) => {
  const line = h.page.locator('[data-testid="queue-line"]:visible').first();
  if (maybe && !(await line.waitFor({ timeout: 3000 }).then(() => true, () => false))) return;
  await line.click({ timeout: 60_000 });
};
