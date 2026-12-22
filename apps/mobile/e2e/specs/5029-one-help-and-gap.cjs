/**
 * e2e 5029 — view debts of the object's card (#5029).
 * С1. ДАНО карточка клиента. КОГДА любой вид. ТОГДА «?» на экране один и он у заголовка (не в адресной строке).
 * С2. ДАНО то же. ТОГДА рамка метки «?» видна на фоне страницы: контраст не меньше 3:1.
 * С3. ДАНО то же, клиент с тегом. КОГДА телефон (390). ТОГДА между строкой тега и первой карточкой один промежуток, не два.
 * Finds things by testID and the «?»'s name; waits on what it checks.
 */
const parts = (rgb) => rgb.match(/[\d.]+/g).map(Number);
/** a translucent colour as it is seen over an opaque ground */
const over = (top, ground) => {
  const [r, g, b, a = 1] = parts(top);
  const base = parts(ground);
  return [r, g, b].map((v, i) => v * a + base[i] * (1 - a));
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const help = p.getByRole("button", { name: "Справка: Sarah Mitchell", exact: true }).locator("visible=true");

  await h.go("/client/c1");
  await tid("client-now").waitFor({ timeout: 8000 });
  await help.first().waitFor({ timeout: 5000 });
  h.expect((await help.count()) === 1, `С1: one «?» (${await help.count()})`);
  const q = await help.first().boundingBox();
  const title = await tid("screen-title").boundingBox();
  h.expect(q.y + q.height / 2 > title.y && q.y + q.height / 2 < title.y + title.height, "С1: it stands on the title's line");

  const colors = await help.first().evaluate((el) => {
    const mark = [...el.querySelectorAll("div")].find((x) => getComputedStyle(x).borderTopWidth === "1px");
    let ground = el;
    while (ground && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
    return { frame: getComputedStyle(mark).borderTopColor, ground: getComputedStyle(ground || document.body).backgroundColor };
  });
  const [a, b] = [lum(over(colors.frame, colors.ground)), lum(parts(colors.ground).slice(0, 3))].sort((x, y) => y - x);
  const ratio = (a + 0.05) / (b + 0.05);
  h.expect(ratio >= 3, `С2: the frame of «?» against the page ${ratio.toFixed(2)}:1 (${colors.frame} on ${colors.ground})`);

  if (h.layout.width < 820) {
    const tag = await tid("client-screen-subtitle").boundingBox();
    const card = await tid("client-now").boundingBox();
    const gap = card.y - (tag.y + tag.height);
    h.expect(gap <= 17, `С3: one gap between the tag's line and the first card (${Math.round(gap)})`);
  }
  await h.shot("card");
};
