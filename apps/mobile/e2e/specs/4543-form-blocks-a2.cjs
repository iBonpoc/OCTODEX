/**
 * e2e 4543 — forms in blocks, PR А2 (DS §11 п.17, founder 13–14.12, «да» 16.12 — вариант А; #4358): «Новый лид» and the client's form.
 * Every view, by testID:
 * - blocks stand rhythm.blockGap apart, the first right under the editor's header;
 * - a field in a block keeps its own frame of the field's height, the label inside (#4728, founder 19.12 #4729; was #4358: no frame);
 * - the lead (#5091): one block; the city and the ZIP — a row of two under the street, the state under «Ещё»;
 * - the client: phones and emails are two rows of the «Связь» block; «Сохранить лид» with no phone — the phone row's frame is «bad».
 * Finds things by testID; waits on what it checks.
 */
const GAP = 21; // rhythm.blockGap + the room of a field's raised label (#5113)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const box = async (id) => tid(id).boundingBox();
  // #4728 (founder 19.12, #4729 «всё в единой дизайн-системе… как новый поставщик»): a field in a form block keeps its own frame
  // (the floating label's, drawn as `<id>-frame`) of the field's height — 44 on a phone, `component.field.h` 40 from 820 — the label inside
  // (the frame box counts its 1-pt border: 44–46, as every framed field of the app)
  const FIELD_H = h.layout.width >= 820 ? 40 : 44;
  const ownFrame = (id) => tid(id).evaluate((e) => {
    const svg = [...e.querySelectorAll("svg")].find((s) => (s.getAttribute("data-testid") || "").endsWith("-frame"));
    const box = svg && svg.getBoundingClientRect();
    const lab = e.querySelector('[data-testid$="-label"]');
    const lb = lab && lab.getBoundingClientRect();
    return { frame: !!svg, stroke: svg ? svg.querySelector("path").getAttribute("stroke") : null, h: box ? Math.round(box.height) : 0, labelInside: !!(lb && box && lb.top >= box.top - lb.height && lb.bottom <= box.bottom + 1) };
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
  const name = await ownFrame("field-name");
  h.expect(name.frame && name.h >= FIELD_H && FIELD_H + 2 >= name.h && name.labelInside, `lead: a field in a block — its own frame ${FIELD_H}, the label inside (${JSON.stringify(name)})`);
  // #5091: one block; the city and the ZIP come beside each other under the street, the state is under «Ещё»
  await tid("new-lead-street").locator("input").fill("1 Elm St");
  const [street, city, zip] = [await box("new-lead-street"), await box("new-lead-city"), await box("field-zip")];
  h.expect(street && city && zip && city.y > street.y + street.height && Math.abs(city.y - zip.y) <= 1 && zip.x > city.x, "lead: the city and the ZIP — one row under the street");
  await tid("new-lead-more").click();
  h.expect(!!(await box("new-lead-state")), "lead: the state is there");
  await h.shot("lead");
  // nothing typed, «Сохранить лид» — the phone's row: the «bad» frame
  await tid("new-lead-fields").locator("input").nth(1).fill("E2E 4358");
  await tid("lead-save").click();
  // the phone's own frame turns `status.bad.text` (#4694 tones; a framed field has its border box always — the stroke tells)
  const BAD = h.layout.theme === "dark" ? "#FF817A" : "#B10011";
  await p.waitForFunction((bad) => {
    const root = [...document.querySelectorAll('[data-testid="field-phone"]')].find((e) => e.offsetParent !== null);
    const path = root && root.querySelector('svg[data-testid$="-frame"] path');
    const i = root && root.querySelector("input");
    const st = i && getComputedStyle(i.parentElement);
    return (!!path && (path.getAttribute("stroke") || "").toUpperCase() === bad) || (!!st && st.borderTopColor !== "rgba(0, 0, 0, 0)" && parseFloat(st.borderTopWidth) >= 1 && !path);
  }, BAD, { timeout: 5000 });
  await h.shot("lead-error");

  // the client's form: Кто · Связь · Адрес · Ещё
  await h.go("/client/edit");
  await apart("client", ["client-block-who", "client-block-reach", "client-block-address", "client-block-more"]);
  const cn = await ownFrame("field-clientName");
  h.expect(cn.frame && cn.h >= FIELD_H && FIELD_H + 2 >= cn.h && cn.labelInside, `client: «Имя» — its own frame ${FIELD_H}, the label inside (${JSON.stringify(cn)})`);
  const ph = await box("client-phones");
  const em = await box("client-emails");
  h.expect(ph && em && em.y >= ph.y + ph.height, "client: phones and emails are two rows of «Связь»");
  await h.shot("client");
};
