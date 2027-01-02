/**
 * #2421 / #2426 (founder 23.11, TestFlight: «я раздвигал позицию… слова и шрифты оставались на тех же местах… ничего мне не
 * дёргается»; «сдвинуто там, где себестоимость за единицу, потом единица»), every view:
 * - a line opens in place: its top stays, «≡» stays where it stood (#5571, the founder's prototype: the head is «⌃ Свернуть», the eye, the trash and
 *   «≡»; the name and the sum stand in the fields); a tap on «Свернуть» folds it back to the same place;
 * - the open line's fields: «Цена · Единица · Кол-во» in one row on one line, under them the sum at the right edge, then «Ваш расход · Группа» in halves.
 */
const line = require("../estimateLine.cjs");

const { waited } = require("../sheet.cjs");
exports.run = async (h) => {
  const p = h.page;
  const vis = (sel) => p.locator(sel).locator("visible=true").first();
  const tid = (id) => vis(`[data-testid="${id}"]`);
  const box = async (id) => ((await tid(id).count()) ? await tid(id).boundingBox() : null) ?? { x: -99, y: -99, width: 0, height: 0 };
  const near = (a, b, d = 1.5) => Math.abs(a - b) <= d;
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addCustom(h, "Railing bracket (тестовые)", 12, 3);
  const id = (await vis('[data-testid^="est-title-"]').getAttribute("data-testid")).replace("est-title-", "");

  // folded: where the name and «≡» stand
  const t0 = await box(`est-title-${id}`), g0 = await box(`sort-handle-l:${id}`), r0 = await box(`est-line-${id}`);
  const mid = (b) => b.y + b.height / 2;
  h.expect(g0.height > 0 && mid(g0) > t0.y && mid(g0) < t0.y + t0.height, `«≡» stands on the name's row (${Math.round(mid(g0))}, the name ${Math.round(t0.y)}…${Math.round(t0.y + t0.height)})`);
  await tid(`est-line-${id}`).click();
  await tid(`est-collapse-${id}`).waitFor({ timeout: 3000 });
  await tid(`est-cost-${id}`).waitFor({ timeout: 3000 });
  h.expect((await p.locator(`[data-testid="est-title-${id}"]`).locator("visible=true").count()) === 0, "no name over the fields");
  h.expect(Math.abs((await box(`est-line-${id}`)).y - r0.y) <= 1.5, "the row's top does not move");
  const g1 = await box(`sort-handle-l:${id}`);
  h.expect(near(g0.x, g1.x) && near(g0.y, g1.y), `«≡» does not move (${Math.round(g0.y)} → ${Math.round(g1.y)})`);
  // the head: «Свернуть» · the eye · the trash · «≡», one row; the yellow frame around the whole card
  const head = [await box(`est-collapse-${id}`), await box(`est-eye-${id}`), await box(`est-trash-${id}`), g1];
  h.expect(/Свернуть/.test(await tid(`est-collapse-${id}`).innerText()), "the head says «Свернуть»");
  for (const [i, b] of head.entries()) h.expect(near(mid(b), mid(head[0]), 2) && (i === 0 || b.x >= head[i - 1].x + head[i - 1].width - 1), `the head's part ${i} in its place`);
  const [card, frame] = [await box(`est-line-${id}`), await box(`sort-open-l:${id}`)];
  h.expect(near(frame.x, card.x) && near(frame.y, card.y) && near(frame.width, card.width, 2) && near(frame.height, card.height, 2), "the yellow frame goes around the card");

  // the labels stand on the frames (#5481): on a slow machine they are measured a layout after the fields appear — wait for the two frames to meet
  const met = await waited(p.waitForFunction((line) => {
    const shown = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length);
    const kind = shown(`[data-testid="est-kind-${line}-button"]`);
    let cost = shown(`[data-testid="est-cost-${line}"] input`);
    if (!kind || !cost) return false;
    while (cost.parentElement && cost.getBoundingClientRect().height < 40) cost = cost.parentElement;
    return Math.abs(kind.getBoundingClientRect().top - cost.getBoundingClientRect().top) <= 1.5;
  }, id, { timeout: 8000 }));
  h.expect(met, "the frames of «Ваш расход» and «Группа» met on one line");
  const frameTop = async (sel) => vis(sel).evaluate((el) => {
    let n = el;
    while (n && n.parentElement && n.getBoundingClientRect().height < 40) n = n.parentElement;
    return n.getBoundingClientRect().top;
  });
  const [q, u, pr, k, c, sum, nm] = [await box(`est-qty-${id}`), await box(`est-unit-${id}-button`), await box(`est-price-${id}`), await box(`est-kind-${id}-button`), await box(`est-cost-${id}`), await box(`est-sum-${id}`), await box(`est-name-${id}`)];
  h.expect(pr.x < u.x && u.x < q.x && near(pr.x, c.x) && near(q.x + q.width, k.x + k.width), "«Цена · Единица · Кол-во», both rows from edge to edge");
  h.expect(near(c.width, k.width, 2), `«Ваш расход» and «Группа» in halves (${Math.round(c.width)}, ${Math.round(k.width)})`);
  h.expect(near(sum.x + sum.width, nm.x + nm.width) && sum.y > pr.y + 40 && sum.y + sum.height <= c.y + 1, "the sum at the right edge, between the two rows");
  const [qTop, pTop] = [await frameTop(`[data-testid="est-qty-${id}"] input`), await frameTop(`[data-testid="est-price-${id}"] input`)];
  h.expect(near(u.y, qTop) && near(pTop, qTop), `the frames of a row on one line (${Math.round(pTop)}, ${Math.round(u.y)}, ${Math.round(qTop)})`);
  await h.shot("open");

  // a tap on the head folds the line back to the same place
  await tid(`est-collapse-${id}`).getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
  const t2 = await box(`est-title-${id}`);
  h.expect(near(t0.x, t2.x) && near(t0.y, t2.y), "folded again: the name where it was");
};
