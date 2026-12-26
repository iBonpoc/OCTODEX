/**
 * e2e 529 — the ways to add (audit wave 1 п.6, founder 23.11; #4892, founder 20.12: ONE row; DS §8.2а), every view, by testID:
 * - an empty estimate: the four buttons in one row — «＋ Позиция · Каталог · ＋ Раздел · Шаблон», no «˅» menu;
 * - «＋ Раздел» in an empty estimate shows the new section with its name field (code review: it used to be made unseen);
 * - «Вариант» is in the editor's «⋯».
 */
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const box = async (id) => tid(id).boundingBox();
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-empty").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("est-add-layers").count()) === 0, "no «˅» menu");
  const [n, s, c, t] = [await box("est-add-new"), await box("est-add-section"), await box("est-add-catalog"), await box("est-from-template")];
  const mid = (b) => b.y + b.height / 2;
  // #4892: all four in ONE row, in this order, each with a usable width (the words alone on a phone)
  h.expect([s, c, t].every((b) => Math.abs(mid(n) - mid(b)) < 2), `one row of four (${[n, c, s, t].map((b) => Math.round(mid(b))).join(", ")})`);
  h.expect(n.x < c.x && c.x < s.x && s.x < t.x, "«＋ Позиция · Каталог · ＋ Раздел · Шаблон» in that order");
  h.expect([n, c, s, t].every((b) => b.width >= 60), `no button is squeezed (${[n, c, s, t].map((b) => Math.round(b.width)).join(", ")})`);
  await h.shot("empty");

  // «Вариант» is in «⋯»
  await tid("est-menu").getByRole("button").click();
  await tid("est-add-option").waitFor({ timeout: 3000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("menu-items"));

  // «＋ Раздел» in the empty estimate: the section and its name field are seen
  await require("../estimateLine.cjs").press(h, "section");
  await p.locator('[data-testid^="est-sec-name-"]').locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect((await p.locator('[data-testid^="est-sec-name-"]:not([data-testid$="-label"]):not([data-testid$="-frame"])').locator("visible=true").count()) === 1, "the new section's name field is on the screen");

  // the bigger system text on a phone (#4892): the four words do not fit a quarter — two rows of two, no «…» (DS §4.3)
  const small = (p.viewportSize()?.width ?? 0) < 480;
  await useFontScale(p, 1.25);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-empty").waitFor({ timeout: 8000 });
  const [n2, c2, s2, t2] = [await box("est-add-new"), await box("est-add-catalog"), await box("est-add-section"), await box("est-from-template")];
  const cut = await p.evaluate(() => ["est-add-new", "est-add-catalog", "est-add-section", "est-from-template"].some((id) => {
    const el = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getBoundingClientRect().height > 0);
    return [...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== "visible");
  }));
  h.expect(!cut, "bigger text: no word is cut («…») in the row of four");
  if (small) h.expect(Math.abs(mid(n2) - mid(c2)) < 2 && Math.abs(mid(s2) - mid(t2)) < 2 && mid(s2) > mid(n2) + 10, "bigger text on a phone: two rows of two");
};
