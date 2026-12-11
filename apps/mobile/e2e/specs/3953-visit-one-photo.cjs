/**
 * e2e 3953 — пачка 4 «Выезд» (#3780 п.4, DS §9 А4, А8 З19). Every view. Found by testID.
 * 1. The row's photo button says WHICH photos — «Фото до» on site, «Во время» at work (#4185; was «Фото после»): not a second bare «Фото» beside the
 *    checklist's photo tile.
 * 2. «Сделано» is one kind of mark: a photo item done by its photo shows the same circle as a done tick item (the same fill),
 *    not a green ✓; an open photo item — the same open ring as an open tick item.
 * 1а. #4185: at work the row's button says «Фото во время»; a shot «во время» shows in its own block and does not close the «после»
 *     minimum; «Перенести в „После“» in the viewer moves it on purpose and closes it.
 * 3. «Начало» of the visit form is ONE field: no «− time +» buttons under it; its list is one, in time order, every start says what it
 *    is (свободно / занято / нерабочее время); a time that is not free can be picked and stands in the field.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const v = raw.db.visits.find((x) => x.jobId && x.step === "scheduled");
  const id = v.id;
  const photo = { id: "e3780-ph", kind: "before", uri: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" };
  Object.assign(v, {
    step: "on_site", photos: [photo], techId: raw.db.me, assigneeIds: [raw.db.me],
    checklist: [
      { id: "e3780-a", label: "Confirm scope", done: true, kind: "check", required: true },
      { id: "e3780-b", label: "Walk through", done: false, kind: "check", required: true },
      { id: "e3780-c", label: "Photo of the area", done: false, kind: "photo", required: true, photoIds: ["e3780-ph"] },
      { id: "e3780-d", label: "Photo of the gate", done: false, kind: "photo", required: true },
    ],
  });
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/visit/${id}`);
  await vis("visit-camera").waitFor({ timeout: 8000 });
  const camText = (await vis("visit-camera").innerText()).trim();
  const pairRow = await p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="visit-step-pair"]')].find((x) => x.getClientRects().length); return e && getComputedStyle(e).flexDirection; });
  h.expect(/Фото до/.test(camText), `1 on site the row's button says «Фото до» (${camText})`);

  const look = (cid) => p.evaluate((cid) => {
    const e = [...document.querySelectorAll(`[data-testid="${cid}"]`)].find((x) => x.getClientRects().length);
    if (!e) return null;
    const st = getComputedStyle(e);
    return { bg: st.backgroundColor, bw: st.borderTopWidth, w: Math.round(e.getBoundingClientRect().width), check: !!e.querySelector("svg") };
  }, cid);
  const doneTick = await look("chk-item-e3780-a-circle");
  const donePhoto = await look("chk-item-e3780-c-circle");
  const openTick = await look("chk-item-e3780-b-circle");
  const openPhoto = await look("chk-item-e3780-d-circle");
  h.expect(donePhoto && doneTick && donePhoto.bg === doneTick.bg && donePhoto.w === doneTick.w && donePhoto.check, `2 a done photo item — the circle of a done tick item (${JSON.stringify({ donePhoto, doneTick })})`);
  h.expect(openPhoto && openTick && openPhoto.bw === openTick.bw && openPhoto.w === openTick.w && !openPhoto.check, `2 an open photo item — the ring of an open tick item (${JSON.stringify({ openPhoto, openTick })})`);
  await h.shot("visit");

  // at work: «Фото во время» (#4185)
  {
    const now = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    const w = now.db.visits.find((x) => x.id === id);
    w.step = "working";
    // #4185: a shot «во время» (a server row with stage 'during') — its own block, and it does not close the «после» minimum
    w.photos.push({ ...photo, id: "e4185-during", kind: "during" });
    await h.seed("octo.db.v5", now);
  }
  await h.go(`/visit/${id}`);
  await vis("visit-camera").waitFor({ timeout: 8000 });
  const camAfter = (await vis("visit-camera").innerText()).trim();
  await vis("visit-photos-during").waitFor({ timeout: 5000 });
  const duringText = await vis("visit-photos-during").innerText();
  const afterText = await vis("visit-photos-after").innerText();
  h.expect(/Фото во время/.test(duringText), `#4185 the «во время» shot has its own block «Фото во время» (${duringText.slice(0, 60)})`);
  h.expect(/ещё 1/.test(afterText), `#4185 a «во время» shot does not close the «после» minimum (${afterText.slice(0, 80)})`);
  const pairAfter = await p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="visit-step-pair"]')].find((x) => x.getClientRects().length); return e && getComputedStyle(e).flexDirection; });
  if (h.layout.width === 390) h.expect(pairRow === "row" && pairAfter === "row", `1 «Фото до | Начать | ✎» and «Во время | Завершить | ✎» keep one row on 390 (${pairRow}, ${pairAfter})`);
  h.expect(/^Во время$/.test(camAfter), `1 at work the row's button says «Во время» (#4185, design-review: «Фото во время» does not fit one row on 390; ${camAfter})`);
  // #4185 (а): a «во время» shot that is the finished work goes to «После» on purpose — the viewer's row; the minimum is closed
  await vis("visit-photos-during").getByTestId("photo-thumb-e4185-during").click();
  await p.getByTestId("photo-move-after").locator("visible=true").first().click();
  await p.waitForFunction((vid) => JSON.parse(localStorage.getItem("octo.db.v5")).db.visits.find((x) => x.id === vid).photos.some((x) => x.id === "e4185-during" && x.kind === "after"), id, { timeout: 5000 });
  await p.getByTestId("toast").locator("visible=true").first().waitFor({ timeout: 5000 });
  const afterMoved = await vis("visit-photos-after").innerText();
  h.expect(!/ещё \d/.test(afterMoved), `#4185 (а) moved to «После» — the minimum is closed (${afterMoved.slice(0, 80)})`);

  // 3. the visit form: «Начало» one field — the company works every day (the spec checks the field, not the hours)
  {
    const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    const open = [480, 1080];
    raw.db.company.businessHours = { sun: open, mon: open, tue: open, wed: open, thu: open, fri: open, sat: open };
    await h.seed("octo.db.v5", raw);
    await h.seed("octo.role.v1", "director");
  }
  await h.go("/job/schedule?jobId=j1");
  await vis("vf-start-button").waitFor({ timeout: 8000 });
  const pm = await p.evaluate(() => [...document.querySelectorAll('[aria-label^="Другое время"]')].filter((e) => e.getClientRects().length).length);  // i18n-old: ok (the removed ± must stay gone)
  h.expect(pm === 0, `3 no «− time +» buttons under «Начало» (${pm})`);
  await vis("vf-start-button").click();
  await vis("vf-start-picker").waitFor({ timeout: 4000 });
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-testid="vf-start-picker"] [data-testid^="vf-start-picker-"]')]
    .filter((e) => /^vf-start-picker-\d+$/.test(e.getAttribute("data-testid")) && e.getClientRects().length)
    .map((e) => ({ m: Number(e.getAttribute("data-testid").replace("vf-start-picker-", "")), say: (e.textContent || "").match(/свободно|занято|нерабочее время/)?.[0] || null })));
  h.expect(rows.length > 12 && rows.every((r, i) => i === 0 || r.m > rows[i - 1].m), `3 one list, in time order (${rows.map((r) => r.m).join(",")})`);
  h.expect(rows.every((r) => r.say), `3 every start says what it is — free / busy / outside hours (${JSON.stringify(rows.filter((r) => !r.say))})`);
  h.expect(rows.some((r) => r.say === "свободно") && rows.some((r) => r.say === "нерабочее время"), "3 free windows and other times are both there");
  // a time outside the company's hours: 6:00 AM (it opens at 8:00) — it can be picked and is saved in the field
  const other = rows.find((r) => r.m === 360) || rows.find((r) => r.say !== "свободно");
  await vis(`vf-start-picker-${other.m}`).click();
  await vis("vf-start-picker").waitFor({ state: "hidden", timeout: 4000 });
  const h0 = String(Math.floor(other.m / 60) % 12 || 12), mm = String(other.m % 60).padStart(2, "0");
  const shown = await vis("vf-start-button").innerText();
  h.expect(shown.replace(/\s+/g, " ").includes(`${h0}:${mm}`), `3 the chosen other time is in the field (${shown} / ${h0}:${mm})`);
};
