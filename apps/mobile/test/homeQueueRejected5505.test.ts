/**
 * unit:homeQueueRejected5505 — #5505 п.3 (founder 26.12: «Я нажимаю разобрать… открывается требует действия. А когда я нажимаю на
 * надпись… открывается смета»). С5. ДАНО отказанная правка на «Главной» КОГДА жмут слова карточки или «Разобрать» ТОГДА в обоих
 * случаях открыто «Разобрать». In the demo there is no refused change (nobody is signed in), so the Home's cards are built here.
 */
import { describe, expect, it, vi } from "vitest";
import type { AttentionItem } from "../src/features/attention";
import { useHomeQueue } from "../src/features/HomeQueue";

const { pushed } = vi.hoisted(() => ({ pushed: [] as string[] }));
vi.mock("react-native", () => ({ View: "View", Platform: { OS: "web" }, Linking: {}, AppState: { addEventListener: () => ({ remove: () => {} }) } }));
vi.mock("expo-router", () => ({ router: { push: (h: string) => pushed.push(h) } }));
vi.mock("@/ui/queueCard", () => ({ QueueCard: "QueueCard" }));
vi.mock("../src/features/attention", () => ({ attentionHref: () => "/estimate/e4" }));
vi.mock("../src/features/attentionRemind", () => ({ remindHref: () => undefined }));
vi.mock("../src/features/later", () => ({ useLater: () => ({ openLater: () => {}, later: null }) }));
vi.mock("../src/features/invoiceRemind", () => ({ remindedToday: () => false }));
vi.mock("@/data/store", async () => {
  const { makeSeed } = await import("../src/data/seed");
  const db = makeSeed();
  return { useStore: () => ({ db, role: "director" }) };
});
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k, moneyWhole: (c: number) => `$${c / 100}` }) }));
vi.mock("../src/features/AttentionCards", () => ({ useAttentionVerbs: () => ({ verb: () => undefined, sheets: null }), useEnRoute: () => ({ go: () => {}, sheet: null }) }));

describe("unit:homeQueueRejected5505", () => {
  const item = (n: number): AttentionItem => ({ id: `rej-${n}`, kind: "rejected", refId: `${n}`, name: "", label: "att.rejected.estimate", params: {}, chip: "att.rejectedChip", status: "bad", score: 1, href: "/estimate/e4" });

  it("#5505 С5: the words of a refused change and «Разобрать» lead to the same place — to that very change", () => {
    const card = useHomeQueue([item(1), item(2)]).queue[1]!;
    card.onPress!();
    card.main!.onPress();
    expect(pushed).toEqual(["/triage?id=rej-2", "/triage?id=rej-2"]);
  });

  it("#5505 С9: of two refused changes the asked one is on top; one that is gone changes nothing", async () => {
    const { pinFirst } = await vi.importActual<typeof import("../src/features/attention")>("../src/features/attention");
    const two = [item(1), item(2)];
    expect(pinFirst(two, "rej-2").map((x) => x.id)).toEqual(["rej-2", "rej-1"]);
    expect(pinFirst(two, "rej-9")).toBe(two);
    expect(pinFirst(two, undefined)).toBe(two);
  });
});
