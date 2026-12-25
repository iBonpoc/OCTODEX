/**
 * #5362 (review of PR #5415): «Профиль и настройки» and «Ещё» in node (test/support/miniReact.ts) — a read from the server that failed is
 * said there when nothing waits, never «всё сохранено»; «Обновить данные» asks the store and says why not.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
const toasts: string[] = [];
let refreshed = 0;
let answer: unknown;
const store = {
  db: { me: "u", members: [] as unknown[], company: null }, role: "director", mode: "cloud", companyName: "Co", availableRoles: ["director"], queue: [] as unknown[], syncError: null as string | null,
  loading: false, online: true, refresh: async () => (refreshed++, answer),
};
vi.mock("@/data/store", () => ({ useStore: () => store }));
vi.mock("@/cloud/auth", () => ({ useAuth: () => ({ email: "a@b.c", session: {}, memberships: [] }) }));
vi.mock("react-native", () => ({ View: "View" }));
vi.mock("expo-router", () => ({ router: { push: () => {} } }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k }) }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: {} }), useDevice: () => ({ wide: false }) }));
vi.mock("@/features/team", () => ({ roleLabelKey: () => "role" }));
vi.mock("@/nav/roles", () => ({ roleHome: {} }));
vi.mock("@/nav/go", () => ({ goTo: () => {}, openSection: () => {} }));
vi.mock("@/nav/NavMenu", () => ({ GROUP_TITLE: {} }));
vi.mock("@/nav/sections", () => ({ meIsSub: () => false, menuGroups: () => [], moreHref: () => "", sectionHref: () => "" }));
vi.mock("@/features/moreCounts", () => ({ moreCounts: () => ({}) }));
vi.mock("@/features/help/useHelp", () => ({ useHelp: () => undefined }));
vi.mock("@/features/sheets", () => ({ useTick: () => {} }));
vi.mock("@/features/ClosedCompanyView", () => ({ ClosedCompanies: "ClosedCompanies" }));
vi.mock("@/features/SignOutAskView", () => ({ useSignOutAsk: () => ({ ask: () => {}, sheet: null }) }));
vi.mock("@/features/version", () => ({ VersionLine: "VersionLine" }));
vi.mock("@/modules/registry", () => ({ moduleTabs: () => [] }));
vi.mock("../src/app/settings/index", () => ({ AppSettingsSections: "AppSettingsSections" }));
vi.mock("@/ui/controls", () => ({ Avatar: "Avatar", Button: "Button", StatusChip: "StatusChip", TextField: "TextField" }));
vi.mock("@/ui/selectField", () => ({ SelectField: "SelectField" }));
vi.mock("@/ui/overlays", () => ({ useToast: () => ({ show: (s: string) => toasts.push(s) }) }));
vi.mock("@/ui/queueLine", () => ({ useQueueLine: () => null }));
vi.mock("@/ui/primitives", () => ({ Icon: "Icon", Press: "Press", T: "T" }));
vi.mock("@/ui/surfaces", () => ({ Card: "Card", Divider: "Divider", FieldGroup: "FieldGroup", ListRow: "ListRow", Screen: "Screen", SectionTitle: "SectionTitle" }));

import { render, settle } from "./support/miniReact";
import Profile from "../src/app/settings/profile";
import More from "../src/app/(tabs)/more";

type El = { type: unknown; props: Record<string, unknown> };
const walk = (n: unknown, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((x) => walk(x, out));
  else if (n && typeof n === "object" && "props" in n) {
    out.push(n as El);
    walk((n as El).props.children, out);
  }
  return out;
};
const chips = (c: () => unknown) => walk(render(c, {}).out).filter((e) => e.type === "StatusChip").map((e) => e.props.label);
const words = (c: () => unknown) => walk(render(c, {}).out).map((e) => e.props.accessibilityLabel);
const pull = async () => {
  const screen = render(Profile as () => unknown, {}).out as El;
  (screen.props.onMore as () => void)();
  await settle(2);
};

beforeEach(() => {
  toasts.length = 0;
  refreshed = 0;
  answer = undefined;
  Object.assign(store, { queue: [], syncError: null, online: true });
});

describe("#5362: a failed read is said, not «всё сохранено»", () => {
  it("«Профиль»", () => {
    expect(chips(Profile as () => unknown)).toEqual(["account.synced"]);
    store.syncError = "Failed to fetch";
    expect(chips(Profile as () => unknown)).toEqual(["account.syncErr.network"]);
  });
  it("«Ещё»", () => {
    expect(words(More as () => unknown)).toContain("nav.more.online");
    store.syncError = "Failed to fetch";
    expect(words(More as () => unknown)).not.toContain("nav.more.online");
    expect(chips(More as () => unknown)).toContain("account.syncErr.network");
  });
});

describe("#5362: «Обновить данные» asks the store and says why not", () => {
  it("a stuck or parked change does not stop it — the store decides", async () => {
    store.queue = [{ id: "stuck" }];
    await pull();
    expect(refreshed).toBe(1);
    expect(toasts).toEqual([]);
  });
  it("the reasons", async () => {
    for (const a of [{ why: "offline" }, { why: "waits", n: 2 }, { why: "failed", error: "Failed to fetch" }, { why: "failed", error: "boom" }]) {
      answer = a;
      await pull();
    }
    expect(toasts).toEqual(["account.refreshOffline", "account.refreshWaits", "account.refreshFailed.network", "account.refreshFailed.server"]);
  });
});
