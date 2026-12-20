/**
 * e2e 4684 — the estimate's contact and «Маршрут» lead to the estimate's own property (#4684, «Мост №4»: a drawing's estimate sent
 * the crew to the client's billing address, not to the house that was measured).
 * С1. ДАНО смета e6 на ВТОРОМ доме клиента (свой адрес). КОГДА телефон (390). ТОГДА «Маршрут» панели (`est-contact-map`) ведёт на
 *     адрес второго дома, не на адрес клиента.
 * С2. ДАНО то же. КОГДА 820 / 1280. ТОГДА маршрут в строке клиента (`est-contact-map`) ведёт на адрес второго дома.
 * Finds things by testID; waits on what it checks.
 */
const KEY = "octo.db.v5";
const STREET = "1420 Oak Grove Ave";

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/estimate/e6");
  await tid("est-act-related").waitFor({ timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const e = st.db.estimates.find((x) => x.id === "e6");
  const prop = { ...st.db.properties.find((x) => x.customerId === e.customerId), id: "p4684", customerId: e.customerId, address: STREET, city: "Pasadena" };
  st.db.properties = [...st.db.properties.filter((x) => x.id !== prop.id), prop];
  e.propertyId = prop.id;
  await h.seed(KEY, st);
  await h.go("/estimate/e6");
  await tid("est-act-related").waitFor({ timeout: 8000 });

  if (w < 820) {
    // the bar's own button (the head may hold a contact row with the same testID)
    const map = p.getByTestId("est-bar").locator("visible=true").first().getByTestId("est-contact-map");
    await map.waitFor({ timeout: 5000 });
    const label = (await map.getAttribute("aria-label")) || "";
    h.expect(label.includes(STREET), `С1: «Маршрут» leads to the estimate's house (${label})`);
  } else {
    await tid("est-contact").waitFor({ timeout: 5000 });
    const route = tid("est-contact-map");
    await route.waitFor({ timeout: 5000 });
    const label = (await route.getAttribute("aria-label")) || "";
    h.expect(label.includes(STREET), `С2: the route of the client's row leads to the estimate's house (${label})`);
  }
  await h.shot("route");
};
