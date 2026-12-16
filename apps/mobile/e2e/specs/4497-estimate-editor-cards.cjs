/**
 * e2e 4497 — редактор сметы: каждая позиция — своя карточка (#4497; основатель 16.12, #4495; DS §8.2а «Группа», §8.3а). Every view.
 * С1 ДАНО три позиции; ТОГДА у каждой своя карточка — фон и все четыре угла скруглены; между двумя позициями — прозрачный зазор
 *    (`rhythm.cardGap`, 8), волосяной линии между ними нет.
 * Перетаскивание с зазором — e2e 304, 344, 345 (места, сворачивание, полоса вставки).
 * By testID (rule 19); waits on what it checks.
 */
const line = require("../estimateLine.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Card one", 10);
  await line.addCustom(h, "Card two", 20);
  await line.addCustom(h, "Card three", 30);

  // the cards: the nearest ancestor of each row's body with its own ground — its corners and its box
  const cards = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="sort-row-l:"]')]
        .filter((e) => e.getClientRects().length)
        .map((e) => {
          let n = e.parentElement;
          while (n && getComputedStyle(n).backgroundColor.replace(/\s/g, "") === "rgba(0,0,0,0)") n = n.parentElement;
          const s = n ? getComputedStyle(n) : null;
          const r = n ? n.getBoundingClientRect() : { top: 0, bottom: 0 };
          return {
            id: e.getAttribute("data-testid"),
            corners: s ? [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius].map((x) => parseFloat(x)) : [],
            top: r.top,
            bottom: r.bottom,
          };
        }),
    );
  const gaps = (cs) => cs.slice(1).map((c, i) => Math.round(c.top - cs[i].bottom));

  // С1: three cards, each with all four corners round, a gap of 8 between them
  const c1 = await cards();
  h.expect(c1.length === 3, `three line cards (${c1.length})`);
  h.expect(c1.every((c) => c.corners.length === 4 && c.corners.every((x) => x > 0)), `each line — its own card, four round corners: ${JSON.stringify(c1.map((c) => c.corners))}`);
  h.expect(gaps(c1).every((g) => g >= 7 && g <= 9), `a gap of rhythm.cardGap between two cards: ${JSON.stringify(gaps(c1))}`);
  await h.shot("cards");
};
