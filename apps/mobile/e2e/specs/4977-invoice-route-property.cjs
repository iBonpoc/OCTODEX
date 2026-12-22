/**
 * e2e 4977 — the invoice's «Маршрут» leads to the invoice's own object, not to the client's billing address (as #4684 for the
 * estimate: a client with two houses sent the crew to the wrong one).
 * С1. ДАНО счёт i1, его работа на ВТОРОМ доме клиента. КОГДА телефон (390). ТОГДА «Маршрут» панели (`invoice-contact-map`)
 *     ведёт на адрес второго дома.
 * С2. ДАНО то же. КОГДА 820 / 1280. ТОГДА маршрут в строке клиента ведёт на адрес второго дома.
 * Finds things by testID; waits on what it checks.
 */
const KEY = "octo.db.v5";
const STREET = "1420 Oak Grove Ave";

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/invoice/i1");
  await tid("invoice-balance").waitFor({ timeout: 8000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const job = st.db.jobs.find((x) => x.id === st.db.invoices.find((i) => i.id === "i1").jobId);
  const home = st.db.properties.find((x) => x.id === job.propertyId);
  const prop = { ...home, id: "p4977", address: STREET, city: "Pasadena" };
  st.db.properties = [...st.db.properties, prop];
  job.propertyId = prop.id;
  await h.seed(KEY, st);
  await h.go("/invoice/i1");
  await tid("invoice-balance").waitFor({ timeout: 8000 });

  const map = w < 820 ? tid("invoice-bar").getByTestId("invoice-contact-map") : tid("invoice-contact-map");
  await map.waitFor({ timeout: 5000 });
  const label = (await map.getAttribute("aria-label")) || "";
  h.expect(label.includes(STREET), `${w < 820 ? "С1" : "С2"}: «Маршрут» leads to the invoice's object (${label})`);
  await h.shot("route");
};
