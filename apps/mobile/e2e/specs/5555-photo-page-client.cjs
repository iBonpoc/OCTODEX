/**
 * #5555 PR 4: the drawing over the photo of the house on the client's page /p/. No network: the browser puts in the answers of portal_estimate and of the edge function
 * portal-photo (page.route); whose photo and when — core_rls.sql T831 and test/portalPhotoFn.test.ts.
 * 1) the page is folded, as every page of an estimate (#4022): nothing is asked until it is opened;
 * 2) opened: the drawing over the photo; the page sent its link's token and the page's id, no file; opened again — not asked twice;
 * 3) no photo (404), a photo of another drawing, a broken picture — the same drawing on white, no words of an error; one that did not come is asked again at the next opening.
 */
const TOKEN = "tok_e2e5555_photo_0123456789";
const FILE = "0b9a2c1e-5555-4000-8000-00000000abcd";
const line = (y) => ({ t: "line", x1: 40, y1: y, x2: 300, y2: y, sw: 5, edge: 0.75, ink: "story1", look: "plain" });
const photo = (file, o = {}) => ({
  file, where: "14 Oak St",
  phone: { w: 358, h: 268, items: [line(120), { t: "box", x: 300, y: 120, r: 6, ink: "downspout" }, { t: "word", x: 170, y: 105, w: 50, h: 15, s: "24′ 6″", fs: 12, ink: "story1" }] },
  paper: { w: 504, h: 378, items: [line(170)] },
  parts: [{ rows: [{ title: "Gutter", note: "5″ · White", value: "24.5 ft", b: true }, { sign: { t: "box", ink: "downspout" }, title: "Downspouts", value: "1" }] }],
  notes: ["Only the marked edges are included in this estimate."], ...o,
});
const page = (id, file, o) => ({ id, title: "Your gutter layout", w: 10, h: 10, items: [], photo: photo(file, o) });
const PAGES = [page("m:1", FILE), page("m:2", "0b9a2c1e-5555-4000-8000-00000000abce", { option: { id: "o2", name: "Copper" } })];
const PORTAL = {
  status: "viewed", number: "EST-5555", title: "Gutters", sent_at: "2026-11-01T18:00:00Z", doc_language: "en",
  company: { name: "Sunset Gutters" }, customer: { name: "Ann Client" }, property: { address: "14 Oak St", city: "Pasadena" },
  doc: {
    options: ["o1", "o2"].map((id, i) => ({ id, name: i ? "Copper" : "Standard", lines: [{ id: `l${i}`, name: "Seamless gutters", group: "service", quantity: "1", unit: "job", unitPriceCents: 200000 + i * 100000 }] })),
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: true } }, deposit: { kind: "none" } },
    pages: PAGES,
  },
  invoices: [], simulated_pay: false, online_pay: false, pending: {},
};

exports.allowConsole = [/status of 404/]; // «no photo» is an answer of the function
exports.run = async (h) => {
  const p = h.page, tid = (id) => p.getByTestId(id).locator("visible=true");
  const asked = [];
  let answer = null; // null — the photo; else { status, type, body, file }
  await p.route("**/rest/v1/rpc/portal_estimate*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(PORTAL) }));
  // the house: a real JPEG made by the browser
  await h.go("/p/" + TOKEN);
  const jpeg = Buffer.from(await p.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 716; c.height = 536;
    const g = c.getContext("2d"); g.fillStyle = "#7fa7c9"; g.fillRect(0, 0, 716, 536); g.fillStyle = "#8a5a44"; g.fillRect(70, 230, 560, 260);
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  }), "base64");
  await p.route("**/functions/v1/portal-photo*", (r) => {
    const q = r.request(), b = JSON.parse(q.postData() || "{}");
    if (q.method() === "POST") asked.push({ ...b, url: q.url() });
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "x-file, Retry-After" };
    if (q.method() !== "POST") return r.fulfill({ status: 204, headers: cors });
    const a = answer ?? {};
    return r.fulfill({ status: a.status ?? 200, contentType: a.type ?? "image/jpeg", headers: { ...cors, "x-file": a.file ?? PAGES.find((x) => x.id === b.page).photo.file }, body: a.body ?? jpeg });
  });
  const toggle = (id) => tid(`doc-page-${id}-toggle`);
  const inPage = (id, x) => p.getByTestId(`doc-page-${id}`).getByTestId(x).locator("visible=true");
  const open = async (id) => { await toggle(id).click(); await inPage(id, "photo-page-drawing").waitFor({ timeout: 8000 }); };
  const shut = async (id) => { await toggle(id).click(); await inPage(id, "photo-page").waitFor({ state: "detached", timeout: 8000 }); };
  const count = async (n) => { for (let i = 0; i < 40 && asked.length < n; i++) await p.waitForFunction(() => new Promise((ok) => requestAnimationFrame(() => ok(true)))); h.expect(asked.length === n, `the photo is asked for ${n} times, got ${asked.length}`); };

  await toggle("m:1").waitFor({ timeout: 10000 });
  h.expect((await p.getByTestId("photo-page").count()) === 0 && !asked.length, "folded: no picture, nothing asked");
  h.expect(/Your gutter layout · Copper/.test(await toggle("m:2").innerText()), "two variants: the folded heading names the variant");

  await open("m:1");
  await inPage("m:1", "photo-page-photo").waitFor({ timeout: 8000 });
  const { url, ...sent } = asked[0];
  h.expect(JSON.stringify(sent) === JSON.stringify({ token: TOKEN, page: "m:1" }) && !url.includes(TOKEN), "the page sends its token and the page's id, nothing else; no token in the address");
  const loaded = await inPage("m:1", "photo-page-photo").locator("img").evaluate((i) => i.decode().then(() => i.naturalWidth));
  h.expect(loaded === 716, `the picture is the photo (${loaded})`);
  // the sheet takes the page's whole width: its words are 12 px on a phone (DS §19.2а)
  const box = await inPage("m:1", "photo-page-picture").boundingBox(), vw = p.viewportSize().width;
  h.expect(box.x >= 0 && box.x + box.width <= vw && (vw > 400 || box.width >= 340), `the sheet's width ${box.width} of ${vw}`);
  await h.expectText(/Only the marked edges are included/, "the words under the drawing");
  await h.shot("photo");
  await shut("m:1");
  await open("m:1");
  await inPage("m:1", "photo-page-photo").waitFor({ timeout: 8000 });
  await count(1);

  // no photo, whatever the reason: the drawing stands on white
  let n = 1;
  for (const [what, a] of [["none", { status: 404, type: "application/json", body: '{"error":"no_photo"}' }], ["of another drawing", { file: FILE }], ["not a picture", { body: Buffer.from("not a jpeg") }]]) {
    answer = a;
    const done = p.waitForResponse((r) => r.url().includes("/portal-photo") && r.request().method() === "POST");
    await open("m:2");
    await (await done).finished();
    await inPage("m:2", "photo-page-photo").waitFor({ state: "detached", timeout: 8000 });
    h.expect(await inPage("m:2", "photo-page-drawing").isVisible(), `${what}: the drawing is there`);
    await count(++n);
    if (n === 2) await h.shot("white");
    await shut("m:2");
  }
};
