/**
 * #5362 (review of PR #5415): the sync sheet and line in node (test/support/miniReact.ts). The 30 s of «it does not go» count from the
 * network's return and from the start, not from the change's own time; what waits for the plan is not «waiting to be sent».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
const store = { queue: [] as { id: string; label: string; at: string; afterPay?: true }[], online: true, link: "ok", stuckOps: [], rejectedOps: [], notSavedOnDevice: false, role: "director" };
vi.mock("@/data/store", () => ({ useStore: () => store }));
vi.mock("react-native", () => ({ View: "View" }));
vi.mock("expo-router", () => ({ router: { push: () => {} }, usePathname: () => "/today" }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k, day: () => "", time: () => "", moneyWhole: String }) }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: { mut: "", status: { warn: { text: "" }, info: { text: "" }, bad: { text: "" } } } }) }));
vi.mock("@/features/StuckOps", () => ({ StuckOps: "StuckOps" }));
vi.mock("@/features/attention", () => ({ rejectedOpens: () => false }));
vi.mock("@/ui/groupedList", () => ({ GroupRow: "GroupRow", ListGroup: "ListGroup" }));
vi.mock("@/ui/surfaces", () => ({ SectionTitle: "SectionTitle" }));
vi.mock("@/ui/overlays", () => ({ Sheet: "Sheet" }));
vi.mock("@/ui/primitives", () => ({ Icon: "Icon", Press: "Press", T: "T" }));
const stalled: boolean[] = [];
vi.mock("@/ui/syncState", () => ({ setSyncStalled: (v: boolean) => stalled.push(v), useSyncStalled: () => stalled.at(-1) ?? false, useSyncSheetOpen: () => true, closeSyncSheet: () => {}, openSyncSheet: () => {} }));

import { render, type Root } from "./support/miniReact";
import { SyncSheet } from "../src/features/SyncSheet";
import { useQueueLine } from "../src/ui/queueLine";

type El = { type: unknown; props: Record<string, unknown> };
const walk = (n: unknown, out: El[] = []): El[] => {
  if (Array.isArray(n)) n.forEach((x) => walk(x, out));
  else if (n && typeof n === "object" && "props" in n) {
    out.push(n as El);
    walk((n as El).props.children, out);
  }
  return out;
};
const root = <P,>(c: (p: P) => unknown, p: P) => render(c, p);
let roots: Root<unknown>[] = [];
const sheet = () => {
  const r = root(SyncSheet as (p: object) => unknown, {});
  roots.push(r as Root<unknown>);
  return r;
};
const stall = () => stalled.at(-1) ?? false;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-25T20:00:00Z") });
  Object.assign(store, { queue: [], online: true, link: "ok" });
  stalled.length = 0;
});
afterEach(() => {
  roots.forEach((r) => r.unmount());
  roots = [];
  vi.useRealTimers();
});

const item = (id: string, over: object = {}) => ({ id, label: "lead.add", at: new Date().toISOString(), ...over });

describe("#5362 review: «долго не уходит» counts from the network's return", () => {
  it("5 minutes without network → network → silence for 30 s → the line", () => {
    Object.assign(store, { online: false, link: "offline", queue: [item("a")] });
    const r = sheet();
    vi.advanceTimersByTime(300_000);
    expect(stall()).toBe(false);
    Object.assign(store, { online: true, link: "ok" });
    r.render();
    expect(stall()).toBe(false);
    vi.advanceTimersByTime(29_000);
    expect(stall()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(stall()).toBe(true);
  });
  it("the app just opened with an old change: 30 s from the start", () => {
    store.queue = [item("a", { at: "2026-12-25T10:00:00Z" })];
    sheet();
    expect(stall()).toBe(false);
    vi.advanceTimersByTime(30_000);
    expect(stall()).toBe(true);
  });
});

describe("#5362 review: what waits for the plan is not «waiting to be sent»", () => {
  it("the line stays silent about it and it never stalls", () => {
    store.queue = [item("a", { afterPay: true })];
    sheet();
    vi.advanceTimersByTime(60_000);
    expect(stall()).toBe(false);
    stalled.push(true);
    const line = root(() => useQueueLine(), {});
    expect(line.out).toBeNull();
    Object.assign(store, { online: false, link: "offline" });
    line.render();
    expect(line.out).toMatchObject({ state: "offline", n: 0 });
  });
  it("the sheet lists it apart, «Уйдёт после оплаты», without «когда будет сеть»", () => {
    store.queue = [item("a", { afterPay: true })];
    const s = sheet();
    const top = s.out as El;
    expect(top.props.title).toBe("ql.afterPayTitle");
    const body = walk(top).find((e) => typeof e.type === "function")!;
    const b = root(body.type as (p: object) => unknown, {});
    const els = walk(b.out);
    const lists = els.filter((e) => e.type === "ListGroup");
    const ids = (l: El) => walk(l.props.children).map((e) => e.props.testID);
    expect(ids(lists.find((l) => l.props.testID === "sync-after-pay")!)).toContain("queue-item-a");
    expect(ids(lists.find((l) => l.props.testID === "sync-waiting")!)).not.toContain("queue-item-a");
    expect(JSON.stringify(els.map((e) => e.props.children))).not.toContain("ql.hint");
  });
});
