/** Окна: клиент и лид, вход, прочее (съёмка — ../shoot.cjs) */
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const { enableGutters } = require(path.join(E2E, "gutters.cjs"));
const DB = "octo.db.v5";

const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = async (h, id) => {
  await vis(h, id).waitFor({ timeout: 8000 });
  const inner = vis(h, id).getByRole("button");
  if ((await vis(h, id).getAttribute("role")) !== "button" && (await inner.count())) await inner.first().click();
  else await vis(h, id).click();
  await h.page.waitForTimeout(500);
};
const wait = (h, ms = 500) => h.page.waitForTimeout(ms);
const inApp = async (h, to) => {
  await h.page.evaluate((x) => { history.pushState({}, "", x); dispatchEvent(new PopStateEvent("popstate")); }, to);
  await h.page.waitForTimeout(900);
};
const patchDb = async (h, fn, arg) => {
  await h.go("/");
  await h.page.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, DB, { timeout: 8000 });
  const raw = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  fn(raw.db, arg);
  await h.seed(DB, raw);
};
const sheet = (h) => h.sheet();

const CSV = ["First Name,Last Name,Mobile Phone,Email,Street Address,City", "Ann,Lee,(310) 555-7001,ann@lee.test,7 Palm Ave,Pasadena", "Bob,Ray,(310) 555-7002,bob@ray.test,5 Oak St,Glendale"].join("\r\n");
const pickCsv = async (h) => {
  const p = h.page;
  await h.go("/client/import");
  const chooser = p.waitForEvent("filechooser");
  await p.getByRole("button", { name: "Выбрать файл CSV" }).click();
  await (await chooser).setFiles({ name: "clients.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await wait(h, 900);
};

/* ---------- a mocked cloud (as e2e 5521) ---------- */
const UID = "a5521000-0000-4000-8000-000000000001";
const CO = "c5521000-0000-4000-8000-000000000001";
const CU = "d5521000-0000-4000-8000-000000000001";
const cloud = async (h, { fullName = "Sam Carter" } = {}) => {
  const p = h.page;
  const state = { off: false };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24 * 400;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user };
  const rows = {
    memberships: () => [{ user_id: UID, role: "owner", status: "active", users: { full_name: fullName, email: "sam@e2e.test", locale: "ru" } }],
    customers: () => [{ id: CU, company_id: CO, display_name: "Maria Lopez", first_name: "Maria", last_name: "Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }],
  };
  await p.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (state.off) return route.abort("internetdisconnected");
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: fullName, locale: "ru" });
    if (u.pathname === "/rest/v1/memberships" && /user_id=eq\./.test(u.search) && !/company_id=eq\./.test(u.search))
      return json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    return json(rows[u.pathname.split("/").pop()]?.() ?? []);
  });
  await p.context().addInitScript(([k, v]) => {
    if (localStorage.getItem("e2e-cloud")) return;
    localStorage.setItem("e2e-cloud", "1");
    localStorage.setItem(k, v);
  }, ["sb-kgiaxygsjkyiquhjbxdg-auth-token", JSON.stringify(session)]);
  return state;
};
const offlineChange = async (h) => {
  const p = h.page;
  const state = await cloud(h);
  await h.go("/clients");
  await h.expectText(/Maria Lopez/, "company open");
  state.off = true;
  await h.go(`/client/edit?id=${CU}`).catch(() => {});
  const field = p.getByPlaceholder("Фамилия", { exact: true }).last();
  await field.waitFor({ timeout: 20000 });
  await field.fill("Lopez-Lee");
  await p.getByRole("button", { name: "Сохранить", exact: true }).last().click();
  await wait(h, 1000);
};

const withTwo = (db) => {
  const C = "c5105r";
  db.customers.push({ id: C, number: "CLT-5105", name: "Olivia Bennett", phone: "(626) 555-0142", sourceId: "src-referral", status: "active", balanceCents: 0 });
  db.properties.push(
    { id: "p5105r-a", customerId: C, address: "742 Fairview Ave", city: "Arcadia, CA 91007", label: "Home" },
    { id: "p5105r-b", customerId: C, address: "1815 S Myrtle Ave", city: "Monrovia, CA 91016", label: "Rental" },
  );
};

const lead = async (h, id = "l1") => {
  await h.go(`/lead/${id}`);
  await vis(h, "lead-screen").waitFor({ timeout: 8000 });
};
const head = async (h) => {
  await press(h, "lead-header-toggle");
};
const S = (name, title, kind, key, run, extra = {}) => ({ name: `people-${name}`, title, kind, keys: Array.isArray(key) ? key : [key], run, ...extra });

module.exports = [
  S("import-column", "Импорт CSV · выбор колонки", "selector", "app/client/import.tsx:370", async (h) => {
    await pickCsv(h);
    await h.page.getByRole("button", { name: "Город", exact: true }).click();
    await wait(h);
  }, { expect: '[aria-modal="true"]' }),
  S("import-undo", "Прошлые импорты · отмена импорта", "confirm", "app/client/imports.tsx:120", async (h) => {
    await pickCsv(h);
    await h.page.getByRole("button", { name: /^Импортировать \(/ }).click();
    await vis(h, "import-result").waitFor({ timeout: 6000 });
    await inApp(h, "/client/imports");
    await h.page.getByRole("button", { name: /^Отменить/ }).locator("visible=true").first().click();
    await wait(h);
  }),
  S("lead-default-assignee", "Настройки лидов · кому достаются новые", "selector", "app/company/leads.tsx:98", async (h) => {
    await h.go("/company/leads");
    await press(h, "lead-default-change");
  }, { expect: '[aria-modal="true"]' }),
  S("photo-failed", "Файлы клиента · фото не добавились", "sheet", "features/PhotoSourceSheet.tsx:32", async (h) => {
    const p = h.page;
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmW2wAAAABJRU5ErkJggg==", "base64");
    await h.go("/client/files/c1");
    const [ch] = await Promise.all([p.waitForEvent("filechooser"), vis(h, "client-files-add").click()]);
    await ch.setFiles([{ name: "ok.png", mimeType: "image/png", buffer: PNG }, { name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
    await vis(h, "photo-failed").waitFor({ timeout: 6000 });
  }),
  S("triage-pick-day", "Разбор дел · отложить до даты", "sheet", "features/PickDaySheet.tsx:22", async (h) => {
    await h.go("/triage");
    await press(h, "triage-later");
    await press(h, "triage-later-pick");
    await vis(h, "triage-pick-date-row-button").waitFor({ timeout: 5000 });
  }, { init: { role: "dispatcher" } }),
  S("lead-direction", "Лид · направление работы", "selector", "features/ServiceCategoryPicker.tsx:87", async (h) => {
    await patchDb(h, (db) => { db.serviceCategories = [{ id: "sc-a", name: "Handyman" }, { id: "sc-b", name: "Plumbing" }, { id: "sc-c", name: "Painting" }]; });
    await lead(h);
    await head(h);
    await h.page.getByText("Направление", { exact: true }).locator("visible=true").last().click();
    await vis(h, "dir-options").waitFor({ timeout: 5000 });
  }),
  S("client-route-pick", "Клиент · маршрут: какой адрес", "sheet", "features/client/ClientCard.tsx:458", async (h) => {
    await patchDb(h, withTwo);
    await h.go("/client/c5105r");
    await wait(h);
    const map = h.page.getByTestId("client-contact-map").locator("visible=true");
    await press(h, (await map.count()) ? "client-contact-map" : "client-contact-route");
    await vis(h, "client-route-pick").waitFor({ timeout: 5000 });
  }),
  S("client-merge", "Клиент · дубль, слияние", "sheet", "features/client/ClientDuplicates.tsx:80", async (h) => {
    await patchDb(h, (db) => {
      db.customers.push({ id: "c-twin", number: "CLT-0189", name: "Sarah M.", phone: "+1 626 555 0142", sourceId: "src-yelp", balanceCents: 0 });
      db.properties.push({ id: "p-twin", customerId: "c-twin", address: "77 Twin Ln", city: "Pasadena, CA 91101", stories: 1 });
    });
    await h.go("/client/c1");
    await press(h, "client-dup-c-twin");
    await vis(h, "client-dup-keep").waitFor({ timeout: 5000 });
  }),
  S("client-contacts", "Клиент · контакты (люди)", "sheet", "features/client/ClientSheets.tsx:189", async (h) => {
    await h.go("/client/c1");
    await press(h, "client-header-toggle");
    await press(h, "client-add-contact");
    const items = h.page.getByRole("menuitem").locator("visible=true");
    if (await items.count()) await items.first().click();
    await vis(h, "people-sheet").waitFor({ timeout: 5000 });
  }),
  S("client-tags", "Клиент · метки", "sheet", "features/client/ClientSheets.tsx:271", async (h) => {
    await h.go("/client/c1");
    await press(h, "client-tags");
    await vis(h, "tags-rows").waitFor({ timeout: 5000 });
  }),
  S("client-status", "Клиент · не обслуживаем (причина)", "sheet", "features/client/ClientSheets.tsx:326", async (h) => {
    await h.go("/client/c2");
    await press(h, "client-header-status");
    await h.page.getByText("Не обслуживать", { exact: false }).locator("visible=true").last().click();
    await wait(h, 800);
    await h.page.getByRole("button", { name: "Сохранить", exact: true }).locator("visible=true").last().waitFor({ timeout: 5000 });
  }),
  S("property-edit", "Объект · изменить", "sheet", "features/client/PropertySheets.tsx:78", async (h) => {
    await h.go("/property/p1");
    await press(h, "prop-edit");
    await h.page.getByText("Изменить объект").or(h.page.getByPlaceholder("Улица и дом")).first().waitFor({ timeout: 5000 }).catch(() => {});
  }),
  S("property-access", "Объект · доступ", "sheet", "features/client/PropertySheets.tsx:136", async (h) => {
    await h.go("/property/p2");
    await press(h, "prop-add-access");
  }),
  S("property-people", "Объект · люди объекта", "sheet", "features/client/PropertySheets.tsx:167", async (h) => {
    await h.go("/property/p1");
    await h.go("/property/p1?s=people");
    await h.page.getByRole("button", { name: "Люди объекта" }).locator("visible=true").first().click();
    await vis(h, "prop-people-rows").waitFor({ timeout: 5000 });
  }),
  S("call-log", "Клиент · записать звонок", "sheet", "features/comms/CallSheet.tsx:72", async (h) => {
    await h.go("/client/c2");
    await press(h, "client-contact-call");
    await h.page.getByRole("button", { name: "Сохранить звонок" }).waitFor({ timeout: 6000 });
  }),
  S("lead-close", "Лид · закрыть", "sheet", "features/lead/CloseSheet.tsx:32", async (h) => {
    await lead(h);
    await press(h, "lead-header-status");
    await h.page.getByText("Закрыть", { exact: false }).locator("visible=true").last().click();
    await vis(h, "lead-close-confirm").waitFor({ timeout: 5000 });
  }),
  S("lead-won", "Лид · сделать клиентом", "sheet", "features/lead/LeadCard.tsx:541", async (h) => {
    await patchDb(h, (db) => { db.leads.find((l) => l.id === "l1").phone = "(626) 555-0142"; });
    await lead(h);
    await press(h, "lead-header-status");
    await h.page.getByText("Сделать клиентом", { exact: false }).locator("visible=true").last().click();
    await h.page.getByText("Тот же клиент", { exact: true }).last().click();
    await wait(h, 800);
    await vis(h, "lead-make-client").waitFor({ timeout: 6000 });
  }),
  S("lead-contact", "Лид · контакт", "sheet", "features/lead/LeadParts.tsx:243", async (h) => {
    await lead(h);
    await head(h);
    await press(h, "lead-prefers-row");
  }),
  S("lead-address", "Лид · адрес", "sheet", "features/lead/LeadParts.tsx:273", async (h) => {
    await patchDb(h, (db) => { const l = db.leads.find((x) => x.id === "l1"); delete l.address; l.city = ""; delete l.propertyId; });
    await lead(h);
    await press(h, "lead-map");
    await vis(h, "lead-address-zip").waitFor({ timeout: 5000 });
  }),
  S("lead-request", "Лид · запрос", "sheet", "features/lead/LeadParts.tsx:326", async (h) => {
    await lead(h, "l3");
    await press(h, "lead-edit");
    await vis(h, "lead-request-save").waitFor({ timeout: 5000 });
  }),
  S("lead-cost", "Лид · стоимость лида", "sheet", "features/lead/LeadParts.tsx:395", async (h) => {
    await lead(h, "l3");
    await head(h);
    await h.page.getByText("Цена лида", { exact: true }).locator("visible=true").first().click();
    await vis(h, "lead-cost-field").waitFor({ timeout: 5000 });
  }),
  S("lead-assignee", "Лид · ответственный", "selector", "features/lead/LeadParts.tsx:409", async (h) => {
    await lead(h);
    await head(h);
    await press(h, "lead-assignee-row");
  }, { expect: '[aria-modal="true"]' }),
  S("lead-source", "Лид · источник", "selector", "features/lead/SourcePicker.tsx:82", async (h) => {
    await lead(h);
    await head(h);
    await press(h, "lead-source-row");
  }, { expect: '[aria-modal="true"]' }),
  S("lead-call-result", "Лид · дозвонились?", "sheet", "features/lead/LeadSheets.tsx:59", async (h) => {
    await lead(h);
    await press(h, "lead-call");
    await h.page.getByText("Дозвонились", { exact: false }).locator("visible=true").first().waitFor({ timeout: 6000 });
  }),
  S("lead-next", "Лид · что дальше", "sheet", "features/lead/LeadSheets.tsx:86", async (h) => {
    await lead(h);
    await press(h, "lead-call");
    await sheet(h).getByRole("button", { name: /^(Да|Поговорили|Ответил)/ }).first().click();
    await vis(h, "lead-next-remind").waitFor({ timeout: 6000 });
  }),
  S("lead-snooze", "Лид · отложить", "sheet", "features/lead/LeadSheets.tsx:166", async (h) => {
    await lead(h);
    await press(h, "lead-header-status");
    await h.page.getByText("Отложить", { exact: false }).locator("visible=true").last().click();
    await wait(h, 900);
  }),
  S("lead-low-or-wait", "Лид · потерян или подождать", "sheet", "features/lead/LeadSheets.tsx:185", async (h) => {
    await patchDb(h, (db) => {
      const l = db.leads.find((x) => x.id === "l5");
      const old = new Date(Date.now() - 60 * 86400000).toISOString();
      l.receivedAt = old; l.lastActivityAt = old; l.lastContactAt = old; l.callAttempts = 5;
      for (const e of db.estimates.filter((x) => x.leadId === "l5" || x.customerId === "c3")) { e.sentAt = old; }
      db.visits = db.visits.filter((v) => v.id !== "v3");
    });
    await lead(h, "l5");
    const main = h.page.getByTestId("lead-next-lowOrWait").locator("visible=true");
    if (await main.count()) await main.first().click();
    else { await press(h, "lead-screen-more"); await press(h, "lead-next-lost"); }
    await wait(h, 900);
  }),
  S("lead-reply", "Лид · ответить клиенту", "sheet", "features/sheets.tsx:107", async (h) => {
    await lead(h);
    await press(h, "lead-sms");
    await vis(h, "lead-reply").waitFor({ timeout: 5000 });
  }),
  S("gutters-measure-pick", "Клиент/объект · какой замер открыть", "sheet", "modules/ModulePlaces.tsx:53", async (h) => {
    const p = h.page;
    await h.go("/company/modules/gutters");
    await enableGutters(p);
    await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, DB, { timeout: 8000 });
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    const today = new Date().toISOString();
    const g = raw.db.moduleData?.gutters || { measurements: [], elements: [] };
    const mk = (id, label) => ({ id, label, status: "ready", propertyId: "p1", leadId: null, accuracy: "tape", updatedAt: today });
    g.measurements = [mk("m-a", "Front"), mk("m-b", "Back yard")];
    g.elements = ["m-a", "m-b"].map((m) => ({ id: `${m}-r1`, measurementId: m, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" }));
    raw.db.moduleData = { ...(raw.db.moduleData || {}), gutters: g };
    await h.seed(DB, raw);
    await h.go("/property/p1");
    await p.locator('[data-testid^="module-gutters-drawing"], [data-testid$="module-gutters-drawing"], [data-testid*="gutters-measure"]').locator("visible=true").first().click();
    await p.locator('[data-testid*="-pick-m-"]').first().waitFor({ timeout: 6000 });
  }),
  S("queue-list", "Без сети · ждёт отправки", "sheet", "ui/queueLine.tsx:68", async (h) => {
    await offlineChange(h);
    await inApp(h, "/clients");
    const line = vis(h, "queue-line");
    await line.waitFor({ timeout: 20000 });
    await line.click();
    await h.page.locator('[data-testid^="queue-item-"]:visible').first().waitFor({ timeout: 5000 });
  }),
  S("client-details", "Клиент · «⌄» контакты и адреса", "sheet", "ui/templates/ObjectScreen.tsx:220", async (h) => {
    await h.go("/client/c1");
    await press(h, "client-header-toggle");
    await vis(h, "client-header-details").waitFor({ timeout: 5000 });
  }),
  S("why-not-delete", "Лид · почему нельзя удалить", "sheet", "ui/whyNotSheet.tsx:22", async (h) => {
    await lead(h, "l5");
    await press(h, "lead-screen-more");
    await press(h, "lead-act-delete");
    await vis(h, "why-not-go").waitFor({ timeout: 5000 });
  }),
  S("photo-view", "Выезд · просмотр фото", "sheet", "features/PhotoStrip.tsx:127", async (h) => {
    await h.go("/visit/v4");
    await press(h, "photo-thumb-ph1");
  }),
  S("quick-price", "Gutters · цена детали", "sheet", "features/QuickPriceSheet.tsx:88", async (h) => {
    const p = h.page;
    await h.go("/company/modules/gutters");
    await enableGutters(p);
    await h.go("/module/gutters/prices");
    await vis(h, "gpr-missing-n-action").waitFor({ timeout: 6000 }).catch(() => {});
    const n = vis(h, "gpr-missing-n-action");
    if (await n.count()) { await n.getByRole("button").click(); await wait(h); }
    if (!(await p.locator('[aria-modal="true"]').count())) await p.locator('[data-testid^="gpr-test-"], [data-testid^="gpr-found-"]').locator("visible=true").first().click();
    await vis(h, "qp-save").waitFor({ timeout: 5000 });
  }, { moduleDemo: "example-off" }),
  S("install-howto", "Главная · установить на телефон", "sheet", "features/SetupCards.tsx:71", async (h) => {
    await h.go("/today");
    await press(h, "setup-install");
  }),
  S("signout-ask", "Профиль · перед выходом", "confirm", "features/SignOutAskView.tsx:46", async (h) => {
    await offlineChange(h);
    await inApp(h, "/settings/profile");
    await press(h, "account-sign-out");
    await vis(h, "signout-ask").waitFor({ timeout: 6000 });
  }),
  S("message-new", "Клиент · новое сообщение", "sheet", "features/comms/MessageSheet.tsx:95", async (h) => {
    await h.go("/client/c3");
    await press(h, "client-contact-sms");
    await vis(h, "msg-sheet").waitFor({ timeout: 5000 });
  }),
  S("assign", "Выезд · назначить", "selector", "features/sheets.tsx:45", async (h) => {
    await h.go("/visit/v6");
    const a = h.page.getByRole("button", { name: /^Назначить/ }).locator("visible=true");
    await a.first().waitFor({ timeout: 6000 });
    await a.first().click();
    await vis(h, "assign-options").waitFor({ timeout: 5000 });
  }),
  S("task-new", "Лид · новая задача", "sheet", "features/tasks/TaskSheet.tsx:126", async (h) => {
    await lead(h);
    await press(h, "lead-screen-sections-log").catch(() => {});
    const n = h.page.getByTestId("lead-task-new").locator("visible=true");
    if (await n.count()) await n.first().click();
    else { await press(h, "tpl-create"); await press(h, "lead-create-task"); }
    await vis(h, "task-subject").waitFor({ timeout: 5000 });
  }),
  S("quick-actions", "Главная · быстрые действия", "plus", "nav/Fab.tsx:79", async (h) => {
    await h.go("/calls");
    await h.page.locator('[data-testid="fab-header"]:visible, [data-testid="fab"]:visible').first().click();
    await wait(h, 700);
  }),
  S("name-ask", "Первый вход · как вас зовут", "sheet", "nav/NameAsk.tsx:50", async (h) => {
    await cloud(h, { fullName: "" });
    await h.go("/clients");
    await vis(h, "name-ask").waitFor({ timeout: 20000 });
  }),
  S("filters", "Работы · фильтры", "sheet", "ui/filterBar.tsx:229", async (h) => {
    await h.go("/jobs");
    await press(h, "jobs-filters");
    await vis(h, "filter-done").waitFor({ timeout: 5000 });
  }),
  { name: "people-status-picker", title: "Общий StatusPicker (карточки списков)", kind: "selector", keys: ["ui/listCard.tsx:647"], skip: "окно StatusPicker нигде в приложении не вызывается (useStatusPicker без потребителей; в витрине только имя в реестре)" },
  { name: "people-visits-section", title: "Клиент · раздел «Выезды»", kind: "screen", keys: ["features/client/ClientSections.tsx:447"], skip: "по этой строке окна нет: конец компонента ClientVisits, в файле нет ни одного <Sheet>" },
  { name: "people-header-icons", title: "Шаблоны · значки шапки", kind: "screen", keys: ["ui/templates/parts.tsx:46"], skip: "по этой строке окна нет: HeaderIcons — круглые значки шапки, не открывают окно; Menu того же файла — в списке меню" },
  S("no-mail", "Вход · не пришло письмо", "sheet", "app/auth/sign-in.tsx:433", async (h) => {
    const p = h.page;
    await p.route("**/auth/v1/otp*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await h.go("/auth/sign-in");
    await p.getByTestId("auth-email").locator("input").last().fill("new.person@gmail.com");
    await press(h, "legal-agree");
    await press(h, "auth-send-code");
    await press(h, "auth-no-mail");
    await vis(h, "auth-no-mail-sheet").waitFor({ timeout: 5000 });
  }),
];
