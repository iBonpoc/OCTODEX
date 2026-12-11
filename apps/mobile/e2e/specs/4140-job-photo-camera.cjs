/**
 * e2e 4140 — a photo from the job in 2 taps (#4140; was 4 and another screen: «＋» → «Добавить фото» → the visit → «Фото после» →
 * the tile). Every view.
 * - my visit at work: «＋» says «Фото во время» (#4185; was «Фото после») — the camera at once (the file chooser on the web), the shot
 *   lands in the visit as «во время» (`photoStageOf`), the job stays on the screen, the toast names what and where with «Вернуть»;
 * - another's visit (the office looking at a technician's): «＋ → Добавить фото» opens the visit, as before — the office never
 *   fills the technician's «после» by one tap (crm-review).
 * Finds things by testID; waits on what it checks.
 */
const { objCreate } = require("../objectScreen.cjs");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const v = raw.db.visits.find((x) => x.step === "working");
  h.expect(!!v, "the demo has a visit at work");
  const me = raw.db.me;
  const other = v.techId && v.techId !== me ? v.techId : raw.db.members.find((m) => m.id !== me && m.kind === "employee").id;

  // another's visit: the visit opens, as before
  v.techId = other;
  v.assigneeIds = [other];
  await h.seed("octo.db.v5", raw);
  await h.go(`/job/${v.jobId}`);
  await tid("job-screen").waitFor({ timeout: 8000 });
  await objCreate(p, "job-screen", "job-photo");
  await p.waitForURL(new RegExp(`/visit/${v.id}`), { timeout: 8000 });

  // my visit at work: «Фото во время» (#4185: a shot at work is «во время», not the «после» minimum) — the camera at once, the shot into the visit, the job stays
  v.techId = me;
  v.assigneeIds = [me];
  const before = (v.photos ?? []).filter((x) => x.kind === "during").length;
  await h.seed("octo.db.v5", raw);
  await h.go(`/job/${v.jobId}`);
  await tid("job-screen").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect(/Фото во время/.test(await tid("job-photo").innerText()), "«＋» says what the camera takes: «Фото во время»");
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), tid("job-photo").click()]);
  await chooser.setFiles({ name: "after.png", mimeType: "image/png", buffer: PNG });
  await tid("toast").waitFor({ timeout: 8000 });
  h.expect(/Фото во время: снимок добавлен · выезд/.test(await tid("toast-text").innerText()), "the toast names what and where");
  h.expect((await p.getByTestId("toast-undo").locator("visible=true").count()) === 1, "«Вернуть» on the toast");
  h.expect(new RegExp(`/job/${v.jobId}`).test(p.url()), "the job stays on the screen");
  await p.waitForFunction(([vid, n]) => {
    const d = JSON.parse(localStorage.getItem("octo.db.v5")).db;
    return d.visits.find((x) => x.id === vid).photos.filter((x) => x.kind === "during").length === n + 1;
  }, [v.id, before], { timeout: 5000 });
  await h.shot("toast");
};
