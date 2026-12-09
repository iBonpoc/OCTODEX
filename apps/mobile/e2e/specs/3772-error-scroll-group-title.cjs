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
  // the smooth scroll ends (the field's place holds for a few frames), then the title and the field are measured in one go
  const where = await p.waitForFunction(() => {
    const vis = (e) => e && e.getClientRects().length;
    const t = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent === "Кто" && vis(e));
    const f = [...document.querySelectorAll('[data-testid="field-clientName"]')].find(vis);
    if (!t || !f) return false;
    const r = t.getBoundingClientRect(), fr = f.getBoundingClientRect();
    const w = window.__s3772 || (window.__s3772 = { y: null, n: 0 });
    w.n = w.y === Math.round(fr.top) ? w.n + 1 : 0;
    w.y = Math.round(fr.top);
    if (w.n < 5) return false;
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { title: Math.round(r.top), field: Math.round(fr.top), seen: r.top >= 0 && !!at && (at === t || t.contains(at)) };
  }, null, { timeout: 5000, polling: "raf" }).then((h) => h.jsonValue(), () => null);
  h.expect(where && where.seen, `the group's title «Кто» is in sight above «Имя», not under the header (${JSON.stringify(where)})`);
  h.expect(where && where.title < where.field, "the title stands above the wrong field");
};
