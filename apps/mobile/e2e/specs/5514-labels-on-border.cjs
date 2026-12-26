/**
 * e2e 5514 — #5481, the founder's words of 26.12 («подсказка… уходит в угол и находит на линию. Почему у Estimate не так?»),
 * every view: in the estimate editor every field's label is the field's own — no caption over a field; with a value it stands on
 * the frame's top line, whole (not cut in the narrow column); the frames of a row stand level; an error still shows.
 */
const line = require("../estimateLine.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tid = (id) => vis(`[data-testid="${id}"]`).first();

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await line.ready(h);
  await line.press(h, "new");
  const name = vis('[data-testid^="est-name-"]').first();
  await name.waitFor({ timeout: 3000 });
  const id = (await name.getAttribute("data-testid")).replace("est-name-", "");

  // empty: the label rests inside the field
  const label = (x) => tid(/^est-(unit|kind)-/.test(x) ? `border:${x}-label` : `${x}-label`); // a choice's label: `border:` — never an option of its menu
  const frameTop = async (x) => (await tid(x).locator("input, textarea").first().evaluate((el) => {
    let n = el.parentElement;
    while (n && !n.querySelector("svg")) n = n.parentElement;
    return n.getBoundingClientRect().top;
  }));
  const onLine = async (x, top) => {
    await p.waitForFunction(([x, top]) => {
      const l = [...document.querySelectorAll(`[data-testid="${x}-label"]`)].find((e) => e.getClientRects().length);
      const r = l?.getBoundingClientRect();
      return !!r && Math.abs(r.top + r.height / 2 - top) < 4;
    }, [x, top], { timeout: 3000 });
  };
  await tid(`est-qty-${id}`).locator("input").click(); // the name lets the focus go
  h.expect((await label(`est-note-${id}`).boundingBox()).y > (await frameTop(`est-note-${id}`)) + 4, "empty: «Описание» rests inside the field");

  await tid(`est-name-${id}`).locator("textarea").fill("Gutter guard");
  await tid(`est-note-${id}`).locator("textarea").fill("Along the front");
  await tid(`est-qty-${id}`).locator("input").fill("83.3333");
  await tid(`est-price-${id}`).locator("input").fill("2.30");
  await tid(`est-cost-${id}`).locator("input").fill("2.09");
  await p.keyboard.press("Tab");

  // with values: every label on its frame's top line, whole
  for (const f of ["name", "note", "qty", "price", "cost"]) {
    const x = `est-${f}-${id}`;
    await onLine(x, await frameTop(x));
  }
  for (const f of ["name", "note", "qty", "price", "cost", "unit", "kind"]) {
    const l = label(`est-${f}-${id}`);
    const cut = await l.evaluate((el) => ({ need: el.scrollWidth, have: el.clientWidth, text: el.textContent }));
    h.expect(cut.need <= cut.have + 1, `«${cut.text}» is whole (${cut.need} in ${cut.have})`);
  }
  h.expect((await label(`est-cost-${id}`).innerText()) === "Себестоимость", "the cost's label");
  const aria = await tid(`est-cost-${id}`).locator("input").getAttribute("aria-label");
  h.expect(/Себестоимость/.test(aria), `the screen reader hears the field's name (${aria})`);

  // the frames of a row on one line
  const y = async (sel) => (await tid(sel).boundingBox()).y;
  const [qt, ut, prt] = [await frameTop(`est-qty-${id}`), await y(`est-unit-${id}-button`), await frameTop(`est-price-${id}`)];
  h.expect(Math.abs(qt - ut) <= 1.5 && Math.abs(qt - prt) <= 1.5, `«Кол-во · Ед. · Цена» level (${qt} ${ut} ${prt})`);
  const [kt, ct] = [await y(`est-kind-${id}-button`), await frameTop(`est-cost-${id}`)];
  h.expect(Math.abs(kt - ct) <= 1.5, `«Вид» level with the cost (${kt} ${ct})`);
  await h.shot("filled");

  // an error still shows under the field
  await tid(`est-cost-${id}`).locator("input").fill("abc");
  await tid(`est-cost-${id}-error`).waitFor({ timeout: 3000 });
};
