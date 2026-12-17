/**
 * e2e 1080 (cloud, #1080, docs/specs/86 С7) — a photo another phone took is SEEN here, against a real Supabase: the files row
 * of a client's photo and its object in the private bucket «files» (the other phone's upload: the name uploadPhoto writes,
 * `<company>/<file>.jpg`, storage_key, upload_status 'uploaded'); this browser has no copy of it. The office opens the
 * client's «Фото и файлы»: the tile and the viewer load the picture by a signed address (naturalWidth > 0), not the
 * picture sign. A second photo whose row came but whose file did not yet (the other phone has not sent it) is the picture
 * sign — no broken image, no console error.
 * Red before #1080: no tile had an <img> (the app never asked the cloud for the picture).
 * The data is this run's own (rule 19): a client and two files rows of company A made through psql (DB_URL, as 489).
 */
const { execFileSync } = require("node:child_process");
const { signIn } = require("../signIn.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
// a 16×16 JPEG: what the other phone sent
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCCiiiu45T/2Q==", "base64");

exports.run = async (h, { seed }) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("1080: set DB_URL (supabase status -o env)");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
  if (!key) throw new Error("1080: set SUPABASE_SERVICE_ROLE_KEY");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const C = uuid(); const F1 = uuid(); const F2 = uuid();
  // the other phone: the rows, then the file of the first one (its second photo has not left that phone yet)
  psql(`
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', 'Nightly 1080 ${run}');
    insert into public.files (id, company_id, kind, customer_id, storage_key, mime, size, upload_status) values
      ('${F1}', '${A}', 'photo', '${C}', '${A}/${F1}.jpg', 'image/jpeg', ${JPEG.length}, 'uploaded'),
      ('${F2}', '${A}', 'photo', '${C}', null, null, null, 'local');`);
  const up = await fetch(`${seed.url.replace(/\/$/, "")}/storage/v1/object/files/${A}/${F1}.jpg`, {
    method: "POST", headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "image/jpeg" }, body: JPEG,
  });
  h.expect(up.ok, `the other phone's file is in the bucket (${up.status} ${up.ok ? "" : await up.text()})`);

  await signIn(h, a1);
  await h.go(`/client/files/${C}`);
  await tid(`photo-thumb-${F1}`).waitFor({ timeout: 20000 });
  // С7: the picture itself, loaded (CHECKS §9 №3: wait for what is checked)
  const loaded = (id) => p.waitForFunction((id) => {
    const imgs = [...document.querySelectorAll(`[data-testid="${id}"] img`)];
    return imgs.some((i) => i.complete && i.naturalWidth > 0);
  }, id, { timeout: 20000 });
  await loaded(`photo-thumb-${F1}`);
  const src = await p.locator(`[data-testid="photo-thumb-${F1}"] img`).first().getAttribute("src");
  h.expect(/\/storage\/v1\/object\/sign\/files\//.test(src || ""), `the tile loads a signed address of the bucket (${src})`);
  // the photo not sent yet: the picture sign, no image
  const noImg = await p.locator(`[data-testid="photo-thumb-${F2}"] img`).count();
  h.expect(noImg === 0, `a photo whose file has not come is the picture sign (${noImg} images)`);
  await h.shot("tiles");
  // the viewer shows it big as well
  await tid(`photo-thumb-${F1}`).click();
  await tid(`photo-page-${F1}`).waitFor({ timeout: 10000 });
  await loaded(`photo-page-${F1}`);
  await h.shot("viewer");
};
