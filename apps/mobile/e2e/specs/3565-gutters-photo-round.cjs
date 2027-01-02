/**
 * e2e 3565 — a photo under the drawing is not squeezed (#3557, founder 26.12: «логотип вместо кружочка овальчик»; DS §19а «Обвести по фото»). Every view.
 * A disc of the picture is measured on the screen itself (its spread across and down): as wide as it is tall, ±1 % — a phone's screenshot, a camera's photo
 * lying down, one turned by its EXIF, and after the crop. A plan kept before (the whole picture stretched to a Tabloid sheet) is an oval — so the
 * measure sees one —, and «Другое фото» over it is round again: nothing of the old sheet is taken over.
 */
const { enableGutters, photoPlate } = require("../gutters.cjs");
const { photoKit, KEY } = require("../photoKit.cjs");

exports.askNew = true;

/** a JPEG with «turn it 90° clockwise» written in its EXIF, as a phone held upright keeps it */
function turned(jpeg) {
  const exif = Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

exports.run = async (h) => {
  const { p, tid, g, waitFor, newCanvas, choose, crop, stands, menu } = photoKit(h);
  /** a grey picture W × H with a disc in its middle, half as wide as its short side */
  const draw = async (W, H, exif = false) => {
    const b64 = await p.evaluate(([w, hh]) => {
      const cv = Object.assign(document.createElement("canvas"), { width: w, height: hh }), c = cv.getContext("2d");
      c.fillStyle = "#707070"; c.fillRect(0, 0, w, hh);
      c.fillStyle = "#ff00ff"; c.beginPath(); c.arc(w / 2, hh / 2, Math.min(w, hh) / 4, 0, Math.PI * 2); c.fill();
      return cv.toDataURL("image/jpeg", 0.9).split(",")[1];
    }, [W, H]);
    const jpeg = Buffer.from(b64, "base64");
    return { name: "round.jpg", mimeType: "image/jpeg", buffer: exif ? turned(jpeg) : jpeg };
  };
  /** the disc as the person sees it: across and down, px */
  const disc = async () => {
    await stands();
    const shot = (await p.screenshot({ style: `[data-testid="draw-ruler-aim"] { visibility: hidden }` })).toString("base64"); // (the aim stands over the disc)
    return p.evaluate(async (s) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (x) => x.charCodeAt(0))], { type: "image/png" }));
      const cv = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height }), c = cv.getContext("2d");
      c.drawImage(bmp, 0, 0);
      const d = c.getImageData(0, 0, cv.width, cv.height).data;
      let n = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (Math.min(d[i], d[i + 2]) - d[i + 1] < 40) continue;
        n++; x1 += x; y1 += y; x2 += x * x; y2 += y * y;
      }
      return n ? [4 * Math.sqrt(x2 / n - (x1 / n) ** 2), 4 * Math.sqrt(y2 / n - (y1 / n) ** 2)] : [0, 0];
    }, shot);
  };
  const round = async (what) => {
    await waitFor(async () => (await disc())[0] > 60, `${what}: in sight`);
    const [w, t] = await disc();
    h.expect(Math.abs(w / t - 1) <= 0.01, `${what}: the circle is a circle, ${w.toFixed(1)} × ${t.toFixed(1)}`);
  };
  const onCanvas = () => waitFor(async () => (await p.getByTestId("draw-plan").count()) === 1, "the photo is on the canvas");
  const row = async () => (await g()).measurements.find((m) => m.id === new URL(p.url()).searchParams.get("m"));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  for (const [what, W, H, exif, pull] of [
    ["a phone's screenshot 1290 × 2796", 1290, 2796, false],
    ["1179 × 2556, cut from the right and from below", 1179, 2556, false, { r: [-40, 0], b: [0, -90] }],
    ["a camera's photo lying down 4032 × 3024", 4032, 3024, false],
    ["3024 × 4032 by its EXIF", 4032, 3024, true],
  ]) {
    await h.go("/module/gutters/draw");
    await newCanvas();
    const pic = await draw(W, H, exif);
    await choose(() => tid("draw-plan-start").getByRole("button").click(), pic);
    await crop(pull);
    await onCanvas();
    await round(what);
  }

  // [a plan kept before: the whole picture on a Tabloid sheet]
  const mid = (await row()).id, old = await draw(1290, 2796);
  await h.go("/settings"); // the canvas writes as it is left: read what is kept after that
  const kept = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mm = kept.db.moduleData.gutters.measurements.find((x) => x.id === mid), photoId = mm.underlay.photoId;
  kept.db.files.find((x) => x.id === photoId).uri = `data:image/jpeg;base64,${old.buffer.toString("base64")}`;
  // (an old sheet is pale by default: the measure needs its colour)
  mm.underlay = { photoId, corners: [[0, 0], [1, 0], [1, 1], [0, 1]], paper: "tabloid", landscape: false, scale: { a: [1, 1], b: [10, 1], lengthIn: 480 }, opacity: 1 };
  await h.seed(KEY, kept);
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await onCanvas();
  await waitFor(async () => (await disc())[0] > 40, "the old plan is in sight");
  const [ow, ot] = await disc();
  h.expect(ow / ot > 1.2, `the old sheet squeezes: ${ow.toFixed(1)} × ${ot.toFixed(1)}`);
  await h.shot("1-old-oval");
  const was = (await row()).underlay.photoId, next = await draw(1290, 2796);
  await choose(() => photoPlate(p, "Заменить"), next);
  await crop();
  await waitFor(async () => (await row())?.underlay?.photoId !== was, "the other photo");
  const u = (await row()).underlay;
  h.expect(u.paper === "archC" && u.scale === null, "its own sheet, no scale of the old one: " + JSON.stringify(u));
  await round("«Другое фото» over the old plan");
  await h.shot("2-round");
};
