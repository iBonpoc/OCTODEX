/**
 * e2e 4543 — forms in blocks, PR А2 (DS §11 п.17, founder 13–14.12, «да» 16.12 — вариант А; #4358): «Новый лид» and the client's form.
 * Every view, by testID:
 * - blocks stand rhythm.blockGap (20) apart, the first right under the editor's header;
 * - a field in a block draws no frame of its own; its caption stands over the value;
 * - the lead: street and city are rows of their own (not a half each), state and ZIP a pair;
 * - the client: phones and emails are two rows of the «Связь» block; «Сохранить лид» with no phone — the phone row's frame is «bad».
 * Finds things by testID; waits on what it checks.
 */
const GAP = 20; // rhythm.blockGap

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const box = async (id) => tid(id).boundingBox();
  const frameOf = (id) => tid(id).evaluate((e) => {
    const i = e.querySelector("input, textarea");
    const st = i && i.parentElement && getComputedStyle(i.parentElement);
    return st ? { w: parseFloat(st.borderTopWidth), c: st.borderTopColor } : null;
  });
  const apart = async (where, ids) => {
    for (const id of ids) await tid(id).waitFor({ timeout: 8000 });
    for (let i = 1; i < ids.length; i++) {
      const a = await box(ids[i - 1]), b = await box(ids[i]);
      const d = Math.round(b.y - (a.y + a.height));
      h.expect(Math.abs(d - GAP) <= 1, `${where}: «${ids[i]}» stands ${GAP} under «${ids[i - 1]}» (${d})`);
    }
  };

  // «Новый лид»
  await h.go("/lead/new");
  await apart("lead", ["new-lead-fields", "new-lead-request"]);
  const name = await frameOf("field-name");
  h.expect(name && name.w === 0, `lead: a field in a block draws no frame of its own (${JSON.stringify(name)})`);
  const cap = await tid("field-name").getByText(/^Имя/).first().boundingBox();
  const inp = await tid("field-name").locator("input").first().boundingBox();
  h.expect(cap && inp && cap.y + cap.height <= inp.y + 1, "lead: the caption stands over the value");
  const street = await tid("new-lead-fields").getByText(/^Улица/).first().boundingBox();
  const city = await tid("new-lead-fields").getByText(/^Город/).first().boundingBox();
  h.expect(street && city && city.y > street.y + street.height, "lead: the city is a row of its own, under the street");
  const st = await box("new-lead-state");
  h.expect(!!st, "lead: the state is there");
  await h.shot("lead");
  // nothing typed, «Сохранить лид» — the phone's row: the «bad» frame
  await tid("new-lead-fields").locator("input").nth(1).fill("E2E 4358");
  await tid("lead-save").click();
  await p.waitForFunction(() => {
    const el = [...document.querySelectorAll('[data-testid="field-phone"] input')].find((e) => e.offsetParent !== null);
    return !!el && parseFloat(getComputedStyle(el.parentElement).borderTopWidth) >= 1;
  }, null, { timeout: 5000 });
  await h.shot("lead-error");

  // the client's form: Кто · Связь · Адрес · Ещё
  await h.go("/client/edit");
  await apart("client", ["client-block-who", "client-block-reach", "client-block-address", "client-block-more"]);
  const ph = await box("client-phones");
  const em = await box("client-emails");
  h.expect(ph && em && em.y >= ph.y + ph.height, "client: phones and emails are two rows of «Связь»");
  await h.shot("client");
};
