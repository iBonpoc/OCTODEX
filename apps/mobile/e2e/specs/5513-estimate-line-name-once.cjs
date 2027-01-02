/**
 * e2e 5513 — #5481, the founder's words of 26.12 («название позиции дублируется 2 раза и занимает очень много места»), every view:
 * - the open line says its name ONCE, in the field; its head is one low row — «Свернуть», the eye, the trash and «≡» (#5571);
 * - the head still names the line to the screen reader, folds it by a press, and the row's top does not move;
 * - the description's hint is «Описание для клиента», the field grows with the text;
 * - the quantity «83.3333» is seen whole; the words about the measurement are one line;
 * - the trash of the head deletes, «Вернуть» brings the line back.
 */
const line = require("../estimateLine.cjs");

const NAME = "5″ Fascia Gutter · Aluminum · 0.027″ · White";

exports.run = async (h) => {
  const p = h.page;
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tid = (id) => vis(`[data-testid="${id}"]`).first();
  const box = async (id) => (await tid(id).boundingBox()) ?? { x: -99, y: -99, width: 0, height: 0 };

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), "octo.db.v5");
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [{ ...doc.options[0], sections: undefined, lines: [
    { id: "g", group: "material", name: NAME, quantity: "83.3333", unit: "ft", unitPriceCents: 230, unitCostCents: 209, source: { module: "gutters", key: "k.5513" } },
  ] }];
  raw.db.estimates.push({ ...base, id: "e-5513", number: "EST-5513", title: "5513", status: "draft", approval: undefined, countersign: undefined, doc });
  await h.seed("octo.db.v5", raw);
  await line.open(h, "e-5513");
  await line.ready(h);
  await tid("est-line-g").scrollIntoViewIfNeeded();

  const top = (await box("est-line-g")).y;
  await tid("est-title-g").click();
  await tid("est-collapse-g").waitFor({ timeout: 3000 });
  await tid("est-cost-g").waitFor({ timeout: 3000 });
  h.expect(Math.abs((await box("est-line-g")).y - top) <= 1.5, "the row's top does not move when it opens");

  // the name once: in the field, not over it
  h.expect((await vis('[data-testid="est-title-g"]').count()) === 0, "no name over the fields");
  h.expect((await tid("est-name-g").locator("textarea").inputValue()) === NAME, "the name stands in its field");
  const head = await tid("est-head-g").innerText();
  h.expect(head.trim() === "Свернуть" && (await tid("est-sum-g").innerText()) === "$191.67", `the head: «Свернуть»; the sum under the fields (${head})`);
  h.expect((await box("est-head-g")).height <= 64, `the head is one low row (${(await box("est-head-g")).height})`);
  const label = await tid("est-collapse-g").getByRole("button").getAttribute("aria-label");
  h.expect(label === `Свернуть, ${NAME}, $191.67`, `the screen reader hears the line (${label})`);
  const [hd, trash, grip] = [await box("est-head-g"), await box("est-trash-g"), await box("sort-handle-l:g")];
  const mid = (b) => b.y + b.height / 2;
  h.expect(Math.abs(mid(hd) - mid(trash)) <= 2 && Math.abs(mid(hd) - mid(grip)) <= 2 && trash.x + trash.width <= grip.x + 1, "«Свернуть», the trash and «≡» in one row");
  h.expect(!/Сумма/.test(await tid("est-figures-g").innerText()), "the sum is not said twice");

  // the long name is seen whole: it wraps by words, the field as high as its text; Enter adds no line break
  const nameField = tid("est-name-g").locator("textarea");
  const seen = () => nameField.evaluate((el) => ({ need: el.scrollHeight, have: el.clientHeight, needW: el.scrollWidth, haveW: el.clientWidth, line: parseFloat(getComputedStyle(el).lineHeight) }));
  await p.waitForFunction(() => { const el = document.querySelector('[data-testid="est-name-g"] textarea'); return el.scrollHeight <= el.clientHeight + 1; }, null, { timeout: 3000 });
  const n = await seen();
  // two lines in the phone's width (from 820 the editor is wider, #5571: the name fits one); a short name — one line
  if (h.layout.width < 820) h.expect(n.have > n.line * 1.5 && n.have <= n.line * 2 + 2, `the field is as high as the long name (${n.have}, a line ${n.line})`);
  // on every width a name too long for one line makes the field higher
  await nameField.fill([NAME, NAME, NAME].join(" · "));
  await p.waitForFunction((line) => { const el = document.querySelector('[data-testid="est-name-g"] textarea'); return el.clientHeight > line * 1.5 && el.scrollHeight <= el.clientHeight + 1; }, n.line, { timeout: 3000 });
  await nameField.fill(NAME);
  await nameField.fill("Gutter");
  await p.waitForFunction((line) => document.querySelector('[data-testid="est-name-g"] textarea').clientHeight <= line + 2, n.line, { timeout: 3000 });
  await nameField.fill(NAME);
  await p.waitForFunction((height) => Math.abs(document.querySelector('[data-testid="est-name-g"] textarea').clientHeight - height) <= 1, n.have, { timeout: 3000 });
  await nameField.press("End");
  await nameField.press("Enter");
  h.expect((await nameField.inputValue()) === NAME, "Enter puts no line break in the name");
  await p.waitForFunction(() => !document.activeElement?.closest('[data-testid="est-name-g"]'), null, { timeout: 3000 });
  await nameField.fill("Gutter\nguard");
  h.expect((await nameField.inputValue()) === "Gutter guard", `a pasted break is a space (${await nameField.inputValue()})`);
  await nameField.fill(NAME);

  const hint = await box("ue-line-source-hint");
  h.expect(hint.height > 0 && hint.height < 24, `the words about the measurement are one line (${hint.height})`);

  const qty = await tid("est-qty-g").locator("input").evaluate((el) => ({ value: el.value, need: el.scrollWidth, have: el.clientWidth }));
  h.expect(qty.value === "83.3333" && qty.need <= qty.have, `«83.3333» is seen whole (${qty.need} in ${qty.have})`);

  const note = tid("est-note-g").locator("textarea");
  h.expect((await note.getAttribute("placeholder")) === "Описание для клиента", `the description's hint (${await note.getAttribute("placeholder")})`);
  const low = (await box("est-note-g")).height;
  await note.fill("Seamless gutter along the front and the back of the house, hidden hangers every 24 inches, two downspouts to the drive. ".repeat(2));
  await p.waitForFunction((h0) => document.querySelector('[data-testid="est-note-g"]').getBoundingClientRect().height > h0 + 20, low, { timeout: 3000 });
  await h.shot("open");

  // a press on the head folds; the trash deletes and «Вернуть» brings back
  await tid("est-collapse-g").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
  h.expect((await tid("est-title-g").innerText()) === NAME, "folded: the name is on the line again");
  await tid("est-title-g").click();
  await tid("est-trash-g").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-line-g"]'), null, { timeout: 3000 });
  await line.undo(h);
  await tid("est-line-g").waitFor({ timeout: 3000 });
};
