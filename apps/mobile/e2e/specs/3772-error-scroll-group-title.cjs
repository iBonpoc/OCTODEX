/**
 * e2e 3772 — «Создать клиента» with nothing filled, the page scrolled down first: the scroll goes back up to the first wrong field
 * («Имя») and its group's title «Кто» stays in sight — not cut by the header (#3772 п.2, DS §11 п.3). Every view.
 * The title is in sight = the element at its centre is the title itself (nothing of the header over it). Finds things by testID.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/client/edit");
  await vis("client-save").waitFor({ timeout: 8000 });
  // down to the end of the form first: the first wrong field is above, out of sight
  await vis("client-emails").scrollIntoViewIfNeeded();
  await p.mouse.wheel(0, 2000);
  await vis("client-save").click();
  await vis("field-clientName-error").waitFor({ timeout: 5000 });
  const title = p.getByText("Кто", { exact: true }).locator("visible=true").first();
  const shown = await p.waitForFunction(() => {
    const t = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent === "Кто" && e.getClientRects().length);
    if (!t) return false;
    const r = t.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= 0 && !!at && (at === t || t.contains(at));
  }, null, { timeout: 3000 }).then(() => true, () => false);
  const tb = await title.boundingBox();
  h.expect(shown, `the group's title «Кто» is in sight above «Имя», not under the header (${tb && Math.round(tb.y)})`);
  const fb = await vis("field-clientName").boundingBox();
  h.expect(tb && fb && tb.y < fb.y, "the title stands above the wrong field");
};
