/**
 * e2e 4203 — «⋯» of an object screen is never cut (DS Б0 `select.menuMaxItems` 6, #4102 follow-up). Every view.
 * - С1. ДАНО директор и мастер; экраны смета e6, работа j1, выезд v1, счёт i1, клиент c1, лид l1 (клиент и работа — в обоих видах).
 *   КОГДА открыт «⋯». ТОГДА в нём не больше 6 пунктов, и каждый виден целиком (ни сверху, ни снизу не срезан краем меню).
 * Was: the client's «⋯» in the line look had 7 items, «Изменить» cut at the top (two look items + «История»).
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

const MAX = 6; // select.menuMaxItems (packages/design-tokens)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const settle = () =>
    p.waitForFunction(() => new Promise((ok) => {
      const b = document.querySelector('[data-testid="menu-items"]');
      const top = () => { let e = b; while (e && e.scrollTop === 0 && e.parentElement) e = e.parentElement; return e ? e.scrollTop : 0; };
      const a = top();
      requestAnimationFrame(() => requestAnimationFrame(() => ok(top() === a)));
    }), null, { timeout: 3000 });
  const measure = () =>
    p.evaluate(() => {
      const box = document.querySelector('[data-testid="menu-items"]');
      const items = [...box.querySelectorAll('[role="menuitem"]')].filter((e) => e.offsetParent !== null);
      let clip = box;
      while (clip && clip.scrollHeight <= clip.clientHeight + 1 && clip.parentElement) clip = clip.parentElement;
      const r = (clip && clip.scrollHeight > clip.clientHeight + 1 ? clip : box).getBoundingClientRect();
      const name = (e) => e.innerText.trim().replace(/\n/g, " ");
      return { words: items.map(name), cut: items.filter((e) => { const b = e.getBoundingClientRect(); return b.top < r.top - 1 || b.bottom > r.bottom + 1; }).map(name) };
    });
  const open = async (scr) => {
    await tid(`${scr}-more`).getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
    await settle();
  };
  const close = () => pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  const check = async (what, scr) => {
    if (!(await p.getByTestId(`${scr}-more`).locator("visible=true").count())) return; // a role with no «⋯» here
    await open(scr);
    const m = await measure();
    h.expect(m.words.length > 0 && m.words.length <= MAX, `С1 ${what}: «⋯» has ≤ ${MAX} items (${m.words.length}: ${m.words.join(" · ")})`);
    h.expect(m.cut.length === 0, `С1 ${what}: every item seen whole (cut: ${m.cut.join(" / ")})`);
    return m;
  };
  const screens = [["estimate", "/estimate/e6", "estimate-screen"], ["visit", "/visit/v1", "visit-screen"], ["invoice", "/invoice/i1", "invoice-screen"], ["lead", "/lead/l1", "lead-screen"]];
  const looks = [["client", "/client/c1", "client-screen"], ["job", "/job/j1", "job-screen"]];

  for (const role of ["director", "tech"]) {
    await h.go("/today");
    await h.seed("octo.role.v1", role);
    for (const [k, url, scr] of screens) {
      await h.go(url);
      await tid(scr).waitFor({ timeout: 8000 });
      if (await check(`${role} ${k}`, scr)) await close();
    }
    for (const [k, url, scr] of looks) {
      await h.go(url);
      await tid(scr).waitFor({ timeout: 8000 });
      if (!(await check(`${role} ${k} plain`, scr))) continue;
      // the line look: the one «Вид: линия работы» item turns it on — then the same menu again
      await tid(`${k}-look-line`).click();
      await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });
      await check(`${role} ${k} line`, scr);
      if (role === "director" && k === "client") await h.shot("client-line");
      // and off again: the look is kept on the device — the next screen starts plain
      await tid(`${k}-look-line`).click();
      await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });
    }
  }
};
