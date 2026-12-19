/**
 * #4838 part 2 (the «view gate»): the fixed list of the main screens of the demo that `npm run view:gate` photographs and measures.
 * Ids are the demo's own (the same the e2e specs open): lead l1, client c1, property p1, estimate e6, invoice i1, job j1, visit v1,
 * the client's page /p/<demo token>. One list, a test (test/viewGate.test.ts) keeps it unique and every path absolute.
 */
const SCREENS = [
  { id: "today", name: "Сегодня", path: "/" },
  { id: "leads", name: "Лиды", path: "/leads" },
  { id: "lead", name: "Лид", path: "/lead/l1" },
  { id: "clients", name: "Клиенты", path: "/clients" },
  { id: "client", name: "Клиент", path: "/client/c1" },
  { id: "property", name: "Адрес", path: "/property/p1" },
  { id: "estimate", name: "Смета", path: "/estimate/e6" },
  { id: "estimate-new", name: "Редактор сметы", path: "/estimate/new?customerId=c2&propertyId=p2" },
  { id: "invoice", name: "Счёт", path: "/invoice/i1" },
  { id: "job", name: "Работа", path: "/job/j1" },
  { id: "visit", name: "Выезд", path: "/visit/v1" },
  { id: "gutters-canvas", name: "Холст Gutters", path: "/module/gutters/draw" },
  { id: "more", name: "Ещё", path: "/more" },
  { id: "settings", name: "Настройки", path: "/settings" },
  { id: "client-page", name: "Страница клиента /p/", path: "/p/demo0handyman0estimate0000000001" },
];

/** iPhone 14 (390×844, scale 3), a tablet and a desktop; the scale only changes the sharpness, the layout is the width's */
const VIEWS = [
  { id: "390", width: 390, height: 844, scale: 3 },
  { id: "820", width: 820, height: 1180, scale: 1 },
  { id: "1280", width: 1280, height: 900, scale: 1 },
];
const THEMES = ["dark", "light"];

module.exports = { SCREENS, VIEWS, THEMES };
