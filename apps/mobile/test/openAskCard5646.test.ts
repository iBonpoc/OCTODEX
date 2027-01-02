/** #5646 (docs/specs/98): who gets which buttons on the Home's card with a question. */
import { describe, expect, it, vi } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { DB, Lead, LeadOpen } from "../src/data/types";
import type { AttentionItem } from "../src/features/attention";
import { useHomeQueue } from "../src/features/HomeQueue";

const NOW = Date.parse("2026-11-04T20:00:00Z");
const at = (m: number) => new Date(NOW - m * 60_000).toISOString();
const world = vi.hoisted(() => ({ role: "director", db: undefined as unknown, done: [] as string[] }));
vi.mock("react-native", () => ({ NativeModules: {}, View: "View", Platform: { OS: "web" }, Linking: {}, AppState: { addEventListener: () => ({ remove: () => {} }) } }));
vi.mock("expo-router", () => ({ router: { push: () => {} } }));
vi.mock("../src/features/attention", () => ({ attentionHref: () => "/lead/L" }));
vi.mock("../src/features/attentionRemind", () => ({ remindHref: () => undefined }));
vi.mock("../src/features/invoiceRemind", () => ({ remindedToday: () => false }));
vi.mock("@/ui/queueCard", () => ({ QueueCard: "QueueCard" }));
vi.mock("../src/features/later", () => ({ useLater: () => ({ openLater: (id: string) => world.done.push(`later ${id}`), later: null }) }));
vi.mock("@/data/store", () => ({ useStore: () => ({ db: world.db, role: world.role }) }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k, time: () => "2:14 PM", day: () => "3 нояб.", monthDay: () => "", moneyWhole: () => "" }) }));
vi.mock("../src/features/AttentionCards", () => ({
  useAttentionVerbs: () => ({
    verb: () => ({ label: "main", onPress: () => {} }),
    sheets: null,
    askedOf: (it: { refId: string }) => (world.db as DB).leadOpens!.find((o) => o.leadId === it.refId),
    confirm: (o: LeadOpen, outcome?: string) => world.done.push(`confirm ${o.channel} ${outcome}`),
    reply: (id: string) => world.done.push(`reply ${id}`),
  }),
  useEnRoute: () => ({ go: () => {}, sheet: null }),
}));

const me = makeSeed().me;
const lead: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: at(95), message: "", status: "new" };
const open = (o: Partial<LeadOpen> = {}): LeadOpen => ({ id: "o1", leadId: "L", memberId: me, channel: "sms", openedAt: at(30), ...o });
const db = (p: Partial<DB> = {}): DB => ({ ...makeSeed(), leads: [lead], estimates: [], activities: [], leadOpens: [open()], ...p });

describe("the card's answers", () => {
  const card = (d: DB, role = "director") => {
    world.db = d;
    world.role = role;
    world.done = [];
    const items: AttentionItem[] = [{ id: "lead-L", kind: "leadAsk", refId: "L", name: "Test Lead", label: "c5646.ask.sms", params: {}, chip: "inbox.waiting", status: "bad", score: 1 }];
    return useHomeQueue(items).queue[0]!;
  };
  const press = (q: ReturnType<typeof card>) => q.second!.onPress({ x: 0, y: 0, w: 0, h: 0 });

  it("С4/С7: my SMS — the question, «Позже» for the office", () => {
    const q = card(db());
    expect([q.ask, q.line, q.second!.label]).toEqual(["c5646.ask.sms", "c5646.opened.sms", "triage.later"]);
    press(q);
    expect(world.done).toEqual(["later lead-L"]);
  });
  it("С9: a tech is not offered «Позже» — «Ответить»", () => {
    const q = card(db({ leads: [{ ...lead, assigneeId: me }] }), "tech");
    expect(q.second!.label).toBe("inbox.reply");
    press(q);
    expect(world.done).toEqual(["reply L"]);
  });
  it("С2/С6: a call — «Не ответил» records the outcome", () => {
    const q = card(db({ leadOpens: [open({ channel: "call" })] }));
    expect(q.second!.label).toBe("lead.call.no");
    press(q);
    expect(world.done).toEqual(["confirm call no_answer"]);
  });
  it("С14: a colleague's opening — their name, no second button", () => {
    const q = card(db({ leadOpens: [open({ memberId: "other" })] }));
    expect([q.ask, q.line, q.second]).toEqual([undefined, "c5646.other.sms", undefined]);
  });
});

