/**
 * e2e 786 — #786 Ф-1б: a photo whose file still waits in the queue on this phone is told. Without the network the strip says
 * «Ждут отправки: N — уйдут сами…» (info, icon and words — rule 2), the thumbnail says it to a screen reader, the viewer says
 * the photo is on this phone; a refused photo is not counted again (its own note). The network back — the queue goes, the
 * line goes. The demo's queue is written only without the network (e2e rules): the spec seeds it, then switches «без сети»
 * on /settings and moves inside the app (history) — a page load resets the switch. Every view; ids by testID.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const AT = "2026-12-02T12:00:00Z";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const inApp = async (path) => {
    await p.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
    await p.waitForFunction((to) => location.pathname === to, path, { timeout: 5000 });
  };
  const offline = async (on) => {
    await inApp("/settings");
    const sw = p.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first();
    await sw.waitFor({ timeout: 5000 });
    if (((await sw.getAttribute("aria-checked")) === "true") !== on) await sw.click();
    await p.waitForFunction(
      (want) => [...document.querySelectorAll('[role="switch"]')].some((e) => /режим без сети/.test(e.getAttribute("aria-label") || e.textContent || "") && e.getAttribute("aria-checked") === String(want)),
      on,
      { timeout: 5000 },
    );
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/triage");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const v = raw.db.visits.find((x) => x.jobId && x.step === "scheduled");
  h.expect(!!v, "a scheduled job visit in the demo");
  Object.assign(v, {
    step: "on_site",
    photos: [
      { id: "e786-a", kind: "before", uri: PNG },
      { id: "e786-b", kind: "before", uri: PNG },
      { id: "e786-sent", kind: "before", uri: PNG },
      { id: "e786-refused", kind: "before", uri: PNG, upload: { failed: "refused", at: AT } },
    ],
  });
  await h.seed("octo.db.v5", raw);
  // two photos and a refused one wait in the queue (the refused one has its own note); «sent» is not in it
  await h.seed("octo.queue.v1", [
    { id: "q1", label: "photo.add", at: AT, photoId: "e786-a" },
    { id: "q2", label: "photo.add", at: AT, photoId: "e786-b" },
    { id: "q3", label: "photo.retry", at: AT, photoId: "e786-refused" },
    { id: "q4", label: "visit.step", at: AT },
  ]);
  await h.go("/today");
  await offline(true);

  // ---- without the network: the line, the screen reader, the viewer
  await inApp(`/visit/${v.id}`);
  await vis("photo-queue-strip").waitFor({ timeout: 10000 });
  const note = await vis("photo-queue-strip").innerText();
  h.expect(note.includes("Ждут отправки: 2") && note.includes("уйдут сами"), `the strip: how many wait, and that they go on their own (${note})`);
  h.expect((await vis("photo-queue-strip-icon").count()) === 1, "the status is an icon and words (rule 2)");
  h.expect(/ждёт отправки/.test((await vis("photo-thumb-e786-a").getAttribute("aria-label")) ?? ""), "a waiting thumbnail says it to a screen reader");
  h.expect(!/ждёт отправки/.test((await vis("photo-thumb-e786-sent").getAttribute("aria-label")) ?? ""), "a sent photo does not say it");
  h.expect(!/ждёт отправки/.test((await vis("photo-thumb-e786-refused").getAttribute("aria-label")) ?? ""), "a refused photo has its own words, not these");
  await vis("photo-upload-failed").waitFor({ timeout: 5000 });
  await vis("photo-queue-strip").scrollIntoViewIfNeeded();
  await h.shot("strip-offline");

  await vis("photo-thumb-e786-a").click();
  const why = h.sheet().getByTestId("photo-queue-reason");
  await why.waitFor({ timeout: 5000 });
  h.expect((await why.innerText()).includes("Фото на этом телефоне"), "the viewer says the photo is on this phone");
  await h.shot("viewer-offline");
  await pressEscUntilClosed(p);

  // ---- the network back: the queue goes, the line goes
  await offline(false);
  await inApp(`/visit/${v.id}`);
  await vis("photo-upload-failed").waitFor({ timeout: 10000 });
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="photo-queue-strip"]')].some((e) => e.getBoundingClientRect().width > 0), null, { timeout: 8000 });
  h.expect(!/ждёт отправки/.test((await vis("photo-thumb-e786-a").getAttribute("aria-label")) ?? ""), "with the network the thumbnail no longer says it");
};
