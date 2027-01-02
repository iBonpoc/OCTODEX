/**
 * #5555: the demo's measurement with a house traced over a photo, and the estimate made of it — the specs about the client's page with the drawing share it.
 * `picture` — { uri, w, h } of the photo; `ft` — how many feet across it is; `at` — the walls, in the photo's own px; `ds` — the downspouts: [the wall's number, a share of it].
 */
const KEY = "octo.db.v5", MID = "gm-demo-1", PHOTO = "0b9a2c1e-5576-4000-8000-00000000abcd";
/** where a picture of this shape lies on its sheet (canvas/planCorners.ts `shotSheet`; the sheet of `archC` is 18 × 24, its small side to 24) */
const sheetOf = (r) => {
  const land = r >= 1, size = land ? [24, 18] : [18, 24], s = size[0] / size[1];
  const [mx, my] = r > s ? [(1 - s / r) / 2, 0] : [0, (1 - r / s) / 2];
  return { corners: [[mx, my], [1 - mx, my], [1 - mx, 1 - my], [mx, 1 - my]], paper: "archC", landscape: land, size };
};
exports.KEY = KEY;
exports.MID = MID;
exports.PHOTO = PHOTO;
/** a photo of a roof made by the browser, as a camera's JPEG with a place in it (EXIF): what leaves must not have it */
exports.roof = (p, w, h, house) => p.evaluate(([w, h, house]) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.fillStyle = "#5d6b4c"; g.fillRect(0, 0, w, h); g.fillStyle = "#7a5a48"; g.beginPath(); house.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill();
  const bytes = atob(c.toDataURL("image/jpeg", 0.85).split(",")[1]), note = "Exif\0\0GPS 34.1478N 118.1445W";
  const seg = String.fromCharCode(0xff, 0xe1, 0, note.length + 2) + note;
  return { uri: "data:image/jpeg;base64," + btoa(bytes.slice(0, 2) + seg + bytes.slice(2)), w, h };
}, [w, h, house]);
exports.seedHouse = async (h, { picture, ft, at, ds = [], story = 1 }) => {
  const p = h.page, s = sheetOf(picture.w / picture.h), k = (ft * 12) / picture.w, H = picture.h * k;
  const st = await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY), g = st.db.moduleData.gutters, run = g.elements.find((e) => e.kind === "run"), pipe = g.elements.find((e) => e.kind === "downspout");
  const pts = at.map(([x, y]) => [Math.round(x * k), -Math.round(y * k)]);
  g.elements = [
    ...pts.map((a, i) => ({ ...run, id: `e2e-r${i}`, geom: { a, b: pts[(i + 1) % pts.length], byPhoto: true }, attrs: { ...run.attrs, story } })),
    ...ds.map(([i, share], n) => ({ ...pipe, id: `e2e-d${n}`, geom: { ...pipe.geom, runId: `e2e-r${i}`, atIn: Math.round(Math.hypot(pts[i][0] - pts[(i + 1) % pts.length][0], pts[i][1] - pts[(i + 1) % pts.length][1]) * share) } })),
  ];
  const [x0, y0] = s.corners[0], x1 = s.corners[2][0], W = ft * 12;
  g.measurements = g.measurements.map((m) => (m.id !== MID ? m : { ...m, status: "ready", accuracy: "approx", underlay: { photoId: PHOTO, corners: s.corners, paper: s.paper, landscape: s.landscape, trace: true, shot: true, scale: { a: [0, 0], b: [s.size[0], 0], lengthIn: W * (x1 - x0) }, at: [x0 * W, -y0 * H], opacity: 0.6 } }));
  st.db.files = [...(st.db.files || []), { id: PHOTO, kind: "photo", measurementId: MID, uri: picture.uri, at: "2026-12-30T18:00:00Z" }];
  await h.seed(KEY, st);
};
exports.makeEstimate = async (h) => {
  const p = h.page;
  await h.go(`/module/gutters/view?m=${MID}`);
  await p.getByTestId("view-action-make").locator("visible=true").first().click();
  // #5571: a draft moves on to its own address at once — either of the two is it
  await p.waitForURL(/\/estimate\/(new\?id=|(?!new)[^/?]+)/, { timeout: 8000 });
  const at = new URL(p.url());
  const id = at.searchParams.get("id") ?? at.pathname.split("/").pop();
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.id === i), [KEY, id], { timeout: 8000 });
  return id;
};
