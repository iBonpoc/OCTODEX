/**
 * e2e 435 — lengths in feet in the client's documents read as on the drawing (#1733; founder 11.11, G-15: «без округления;
 * допустимо до 1/16″»), every view, by testID: a line of 40.4167 ft shows «40′ 5″ × $12.00/ft» on the client's page /p/,
 * «40′ 5″» in the client's PDF and in the company's PDF — never «40.4167 ft»; a line in «ea» stays «3 ea».
 * С2. ДАНО черновик с той же позицией. КОГДА мастер в редакторе сметы. ТОГДА строка говорит «40′ 5″ × $12.00/ft», как у клиента.
 */
const { estMore, estAct } = require("../estimateMenu.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const TOKEN = "demo0handyman0estimate0000000001";
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const e = raw.db.estimates.find((x) => x.id === "e6");
  e.doc.options = [{
    id: "o1", name: "Good", recommended: true,
    lines: [
      { id: "l1", group: "material", name: "Gutter 5in", quantity: "40.4167", unit: "ft", unitPriceCents: 1200 },
      { id: "l2", group: "material", name: "Downspout 2x3", quantity: "19.1667", unit: "ft", unitPriceCents: 900 },
      { id: "l3", group: "material", name: "End cap", quantity: "3", unit: "ea", unitPriceCents: 500 },
    ],
  }];
  e.doc.settings.tax = { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } };
  e.doc.settings.discount = null;
  await h.seed(DB_KEY, raw);
  /** the PDF's HTML from the document view (#4821: nothing prints by itself); the view is closed again */
  const pdfHtml = async (click) => {
    await watchPrint(p);
    await click();
    const html = await openedDoc(p);
    h.expect((await printCount(p)) === 0, "the PDF: nothing printed by itself");
    await closeDoc(p);
    return html;
  };
  const flat = (s) => s.replace(/\s+/g, " ");

  // the client's page
  await h.go(`/p/${TOKEN}`);
  await tid("est-client-line-l1").waitFor({ timeout: 8000 });
  const l1 = flat(await tid("est-client-line-l1").innerText());
  h.expect(/40′ 5″ × \$12(\.00)?\/ft/.test(l1), `/p/: «40′ 5″ × $12.00/ft» (${l1})`);
  h.expect(!/40\.4/.test(l1), `/p/: no decimal feet (${l1})`);
  h.expect(/19′ 2″/.test(flat(await tid("est-client-line-l2").innerText())), "/p/: the downspout «19′ 2″»");
  h.expect(/3 ea × \$5(\.00)?(?!\/)/.test(flat(await tid("est-client-line-l3").innerText())), "/p/: a count stays «3 ea»");
  await tid("est-client-line-l1").scrollIntoViewIfNeeded();
  await h.shot("p");
  let pdf = await pdfHtml(() => tid("portal-pdf").getByRole("button").click());
  h.expect(/<td class="n">40′ 5″<\/td>/.test(pdf) && /<td class="n">19′ 2″<\/td>/.test(pdf), "the client's PDF: «40′ 5″», «19′ 2″»");
  h.expect(!/40\.4167/.test(pdf) && /<td class="n">3 ea<\/td>/.test(pdf), "the client's PDF: no decimal feet; «3 ea» as before");
  // the price column says what $12 is for (design review of #1748): «$12/ft» beside «40′ 5″», «$5» beside «3 ea»
  h.expect(/<td class="n">\$12(\.00)?\/ft<\/td>/.test(pdf) && /<td class="n">\$5(\.00)?<\/td>/.test(pdf), "the client's PDF: the price of a foot line is «$12.00/ft», of «ea» — «$5.00»");

  // the company's PDF of the same estimate
  await h.go("/estimate/e6");
  await estMore(p);
  pdf = await pdfHtml(() => estAct(p, "pdf"));
  h.expect(/<td class="n">40′ 5″<\/td>/.test(pdf) && !/40\.4167/.test(pdf), "the company's PDF: «40′ 5″»");

  // С2: the editor's folded row reads as the client's line (the quantity field keeps the typed number)
  const draft = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  Object.assign(draft.db.estimates.find((x) => x.id === "e6"), { status: "draft", sentAt: undefined });
  await h.seed(DB_KEY, draft);
  await require("../estimateLine.cjs").open(h, "e6");
  await tid("est-times-l1").waitFor({ timeout: 8000 });
  const row = flat(await tid("est-times-l1").innerText()).trim();
  await h.shot("editor");
  h.expect(row === "$12.00/ft × 40′ 5″", `the editor: «$12.00/ft × 40′ 5″» (${row})`);
};
