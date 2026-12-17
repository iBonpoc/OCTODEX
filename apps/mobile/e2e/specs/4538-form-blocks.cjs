/**
 * e2e 4538 — forms in blocks, no emptiness on top (DS §11 п.17, founder 13–14.12, «да» 16.12 — вариант А; #4358 PR А1). Every view.
 * «Сметы и оплата» and «Позиция каталога»:
 * - the first block stands right under the screen's title (rhythm.blockGap 20 + the title block's own 4), blocks are 20 apart;
 * - the screen's hint is in «?» by the title, not a paragraph over the first block;
 * - a field in a block draws no frame of its own; its caption stands over the value; a wrong field — the row's frame is «bad».
 * Finds things by testID; waits on what it checks.
 */
const GAP = 20; // rhythm.blockGap
const TITLE_OWN = 4; // the big title block's own bottom (surfaces.tsx HeaderBig)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const box = async (id) => tid(id).boundingBox();
  const frameOf = (id) => tid(id).evaluate((e) => {
    // the input's frame: the nearest box around the <input> that is not the input itself
    const i = e.querySelector("input");
    const f = i && i.parentElement;
    const st = f && getComputedStyle(f);
    return st ? { w: parseFloat(st.borderTopWidth), c: st.borderTopColor } : null;
  });
  const blocksApart = async (path, ids) => {
    const bs = [];
    for (const id of ids) bs.push(await box(id));
    for (let i = 1; i < bs.length; i++) {
      const d = Math.round(bs[i].y - (bs[i - 1].y + bs[i - 1].height));
      h.expect(Math.abs(d - GAP) <= 1, `${path}: «${ids[i]}» stands ${GAP} under «${ids[i - 1]}» (${d})`);
    }
    return bs[0];
  };
  const underTitle = async (path, title, first) => {
    // on 820/1280 the same words are also in the breadcrumbs above: the screen's own title is the lowest of them
    const all = p.getByText(title, { exact: true }).locator("visible=true");
    let tb = null;
    for (let i = 0; i < (await all.count()); i++) {
      const b = await all.nth(i).boundingBox();
      if (b && b.y < first.y && (!tb || b.y > tb.y)) tb = b;
    }
    const d = Math.round(first.y - (tb.y + tb.height));
    h.expect(d >= GAP && d <= GAP + TITLE_OWN + 1, `${path}: the first block right under the title, no emptiness (${d})`);
  };

  // «Сметы и оплата»: five blocks; the hint is in «?», not a paragraph
  await h.go("/company/documents");
  await tid("co-group-doclang").waitFor({ timeout: 8000 });
  const first = await blocksApart("documents", ["co-group-doclang", "co-group-estimate", "co-group-markup", "co-group-terms", "co-group-payment"]);
  await underTitle("documents", "Сметы и оплата", first);
  h.expect((await p.getByText(/^Срок действия сметы, депозит/).locator("visible=true").count()) === 0, "documents: the screen's hint is not a paragraph (in «?», вариант А)");
  // the markup with no number of the company: the row's frame is «bad», its words under it (DS §13.2)
  const mk = await frameOf("co-markup");
  h.expect(mk && mk.w >= 1 && mk.c !== "rgba(0, 0, 0, 0)", `documents: a wrong field in a block — the row's frame (${JSON.stringify(mk)})`);
  await h.shot("documents");

  // «Позиция каталога»: blocks under the title; the name's row — no frame of its own, its caption over the value
  await h.go("/catalog");
  const db = await h.db();
  const item = (db.catalog || []).find((x) => x.kind === "service") || (db.catalog || [])[0];
  h.expect(!!item, "the demo has a catalog item");
  await h.go(`/catalog/${item.id}`);
  await tid("catalog-name").waitFor({ timeout: 8000 });
  const name = await frameOf("catalog-name");
  h.expect(name && name.w === 0, `catalog: a field in a block draws no frame of its own (${JSON.stringify(name)})`);
  const cap = await tid("catalog-name").getByText(/^Название/).first().boundingBox();
  const inp = await tid("catalog-name").locator("input").first().boundingBox();
  h.expect(cap.y + cap.height <= inp.y + 1, `catalog: the caption stands over the value (${cap.y + cap.height} ≤ ${inp.y})`);
  await h.shot("catalog");
};
