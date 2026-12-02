/**
 * e2e 3247 — the one client picker (#3247, founder 01.12 in #3247; DS А3 «Выбор клиента»), the new estimate's. Every view; testID.
 * С1 ДАНО новая смета без клиента; КОГДА открывается выбор; ТОГДА поиск закреплён под шапкой, сверху «Новый клиент», ниже
 *    «Недавние» и «Все», у недавнего строка «недавний».
 * С2 ДАНО выбор открыт; КОГДА набрать имя, которого нет; ТОГДА та же строка говорит «Новый клиент «Smith»», клиентов нет.
 * С3 ДАНО выбор открыт; КОГДА набрать «310» (часть телефона); ТОГДА находится Linda Alvarez — по телефону, которого в строке нет.
 */
const { settle } = require("../settle.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const rows = () => p.locator('[data-testid^="est-client-pick-p"]').locator("visible=true");
  const field = () => tid("est-client-pick-search").locator("input").first();
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 1000 }); v = await ok(); }
    h.expect(!!v, what);
  };

  await h.go("/estimate/new");
  await tid("est-client-pick").waitFor({ timeout: 8000 });
  // С1: the search pinned (outside the sheet's scroll), the action on top, the groups
  h.expect((await p.locator('[data-testid="sheet-sticky"] [data-testid="est-client-pick-search"]').locator("visible=true").count()) === 1, "the search is pinned under the header");
  await tid("est-client-new").waitFor({ timeout: 5000 });
  h.expect(/^Новый клиент$/.test((await tid("est-client-new").innerText()).trim()), "«Новый клиент» on top");
  await waitFor(async () => (await rows().count()) > 0, "the clients are listed");
  const body = await tid("est-client-pick").innerText();
  h.expect(/Недавние/.test(body) && /Все/.test(body), `«Недавние» and «Все» (${body.slice(0, 120)})`);
  h.expect(/Клиент · недавний/.test(body), "a recent row says «недавний» beside «Клиент»");
  await h.shot("open");

  // С2: a name that is nobody — the same row says «Новый клиент «Smith»»
  await field().fill("Smith");
  await waitFor(async () => /Новый клиент «Smith»/.test(await tid("est-client-new").innerText()), "«Новый клиент «Smith»»");
  h.expect((await rows().count()) === 0, "nobody is found");
  await h.shot("new-from-search");

  // С3: part of a phone — found by the phone that the row does not show
  await field().fill("310");
  await waitFor(async () => /Linda Alvarez/.test(await tid("est-client-pick").innerText()), "«310» finds Linda Alvarez by her phone");
  await h.shot("by-phone");
};
