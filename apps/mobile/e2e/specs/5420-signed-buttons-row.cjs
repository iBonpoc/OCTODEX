/**
 * e2e 5420 — #5372 п.1: on a signed estimate and a signed change order the buttons stand in ONE row (`ButtonPair keepRow`), not
 * in a column; RU / EN / ES, the view's width and 320, no word cut:
 * - an estimate waiting for the company's signature: «Отправить клиенту копию» beside «Подписать договор»;
 * - no phone and no e-mail: «Скопировать ссылку» beside it, «Добавить контакт» is the warning's own action under the row;
 * - a change order signed on site: the copy beside «PDF клиенту».
 * Review of #5393: one height in the row (also when one label wraps); the warning under the row; the screen reader's name of the copy
 * starts with the words seen; 820 / 1280 — the buttons by their words, with their icons, not halves across the column (#2995).
 */
const { sheetGone } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const KEY = "octo.db.v5";
  const size = p.viewportSize();

  /** the two buttons share a row, the second on the left; none of their words is cut or broken inside a word */
  const oneRow = async (second, main, where) => {
    await tid(main).scrollIntoViewIfNeeded();
    await settle(p);
    const a = await tid(second).boundingBox();
    const b = await tid(main).boundingBox();
    h.expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) < 4 && a.x + a.width <= b.x, `${where}: one row (${JSON.stringify([a, b])})`);
    h.expect(Math.abs(a.height - b.height) < 1, `${where}: one height (${a.height} and ${b.height})`);
    const seen = (await tid(second).innerText()).trim().replace(/\s+/g, " ");
    const read = (await tid(second).getAttribute("aria-label")) ?? "";
    h.expect(read.startsWith(seen), `${where}: the reader's name «${read}» starts with «${seen}»`);
    if (size.width >= 820) {
      h.expect(a.width + b.width < 500, `${where}: by their words, not across the column (${a.width} + ${b.width})`);
      h.expect((await tid(second).locator("svg").count()) > 0 && (await tid(main).locator("svg").count()) > 0, `${where}: the icons stay`);
    }
    for (const id of [second, main]) {
      const cut = await tid(id).evaluate((el) => {
        const bad = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const box = n.parentElement;
          if (box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1) bad.push(`clipped «${n.textContent}»`);
          // a word broken over two lines
          for (const m of n.textContent.matchAll(/\S+/g)) {
            const r = document.createRange();
            r.setStart(n, m.index);
            r.setEnd(n, m.index + m[0].length);
            if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) bad.push(`broken «${m[0]}»`);
          }
        }
        return bad.join(", ");
      });
      h.expect(!cut, `${where}: ${id} — ${cut}`);
    }
  };
  /** the screen in the three languages, at the view's width and at 320 */
  const everyWay = async (route, second, main, name) => {
    for (const lang of ["ru", "en", "es"]) {
      await h.seed("octo.lang.v1", lang);
      for (const width of size.width === 390 ? [390, 320] : [size.width]) {
        await p.setViewportSize({ width, height: size.height });
        await h.go(route);
        await tid(main).waitFor({ timeout: 8000 });
        await oneRow(second, main, `${name} ${lang} ${width}`);
        // the picture — the row in the middle of the screen
        await tid(main).evaluate((el) => el.scrollIntoView({ block: "center" }));
        await settle(p);
        if (lang !== "en" || width === 320) await h.shot(`${name}-${lang}-${width}`);
      }
    }
    await p.setViewportSize(size);
    await h.seed("octo.lang.v1", "ru");
  };

  await h.go("/estimate/e6");
  await tid("onsite-sign").waitFor({ timeout: 8000 });
  await h.sign("Linda Alvarez");
  await tid("signed-copy-send").waitFor({ timeout: 6000 });
  await everyWay("/estimate/e6", "signed-copy-send", "signature-confirm", "estimate");

  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.customers = raw.db.customers.map((c) => (c.id === "c3" ? { ...c, phone: "", email: "", people: [] } : c));
  await h.seed(KEY, raw);
  await everyWay("/estimate/e6", "signed-copy-link", "signature-confirm", "nocontact");
  await h.go("/estimate/e6");
  await tid("signed-copy-nocontact").waitFor({ timeout: 8000 });
  const note = await tid("signed-copy-nocontact").boundingBox();
  const link = await tid("signed-copy-link").boundingBox();
  h.expect(link.y + link.height <= note.y, "no contacts: the warning and «Добавить контакт» under the row");

  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("job-create-changeOrder").click();
  await tid("chg-from-catalog").click();
  await tid("chg-catalog").waitFor({ timeout: 4000 });
  await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
  await tid("chg-way-on_site").click();
  await tid("chg-consent").click();
  await tid("signature-pad").waitFor({ timeout: 4000 });
  const pad = p.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).last();
  await pad.scrollIntoViewIfNeeded();
  const bb = await pad.boundingBox();
  await p.mouse.move(bb.x + 30, bb.y + 60);
  await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(bb.x + 30 + i * 10, bb.y + 60 - Math.sin(i / 2) * 30);
  await p.mouse.up();
  await tid("signature-confirm").click();
  await p.waitForURL(/\/change-order\//, { timeout: 6000 });
  await tid("signed-copy-send").waitFor({ timeout: 6000 });
  await sheetGone(p);
  await everyWay(new URL(p.url()).pathname, "signed-copy-send", "co-main", "change-order");
};
