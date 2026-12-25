/**
 * unit:paySheetUndo — #5386: «Отменить оплату» on the receipt of «Принять оплату» reads the store's answer. The sheet itself with its
 * effects (test/support/miniReact.ts); the store, the kit and the sign-in are stand-ins.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("react-native", () => ({ View: "View" }));
const pushed: string[] = [];
vi.mock("expo-router", () => ({ router: { push: (x: string) => pushed.push(x) } }));
type Pay = { id: string; invoiceId: string; amountCents: number; method: string; at: string };
const inv = { id: "i1", jobId: "j1", customerId: "c1", number: "INV-1", totalCents: 100000, paidCents: 0, status: "sent" };
const store = {
  db: { payments: [] as Pay[], invoices: [inv], jobs: [{ id: "j1", estimateId: "e1" }], company: {} },
  mode: "cloud", role: "director", online: true, rejectedOps: [] as { id: string; kind: string; href: string; amountCents: number }[],
  recordPayment: (invoiceId: string, amountCents: number, method: string) => {
    calls.push(amountCents);
    store.db = { ...store.db, payments: [{ id: `p${calls.length}`, invoiceId, amountCents, method, at: `2026-12-25T10:00:0${calls.length}Z` }, ...store.db.payments] };
    return () => {
      if (answer === true) store.db = { ...store.db, payments: store.db.payments.slice(1) };
      return answer;
    };
  },
};
const calls: number[] = [];
let answer: boolean | undefined = true;
let serverRole = "owner";
vi.mock("@/data/store", () => ({ useStore: () => store }));
vi.mock("@/cloud/auth", () => ({ useAuth: () => ({ company: { role: serverRole } }) }));
vi.mock("@/i18n", () => ({ useI18n: () => ({ t: (k: string) => k, money: (c: number) => `$${c / 100}`, day: () => "today" }) }));
vi.mock("@/i18n/translate", () => ({ DOC_LANG_LABEL: { en: "English" } }));
vi.mock("@/data/people", () => ({ docLanguageFor: () => "en" }));
vi.mock("@/features/docPdf", () => ({ receiptMessage: () => undefined }));
vi.mock("@/features/sendEstimate", () => ({ openEmail: () => {}, openSms: () => {} }));
vi.mock("@/features/fields", () => ({ MoneyField: "MoneyField" }));
vi.mock("@/ui/controls", () => ({ Button: "Button", Segmented: "Segmented", TextField: "TextField" }));
vi.mock("@/features/payments/PayMethodField", () => ({ PayMethodField: "PayMethodField", usePayWay: () => ({ pick: { ready: true, method: "cash" }, problems: [], field: {}, reset: () => {} }) }));
vi.mock("@/features/payments/payWays", () => ({ paymentWayName: () => "Cash" }));
vi.mock("@/ui/groupedList", () => ({ GroupRow: "GroupRow", ListGroup: "ListGroup" }));
vi.mock("@/ui/pairs", () => ({ ButtonPair: "ButtonPair" }));
vi.mock("@/ui/primitives", () => ({ Icon: "Icon", T: "T" }));
vi.mock("@/ui/overlays", () => ({ Sheet: "Sheet", useToast: () => ({ show: () => {} }) }));
vi.mock("@/ui/surfaces", () => ({ Card: "Card", RowView: "RowView" }));
vi.mock("@/ui/statusNote", () => ({ StatusNote: "StatusNote" }));
vi.mock("@/ui/requiredForm", () => ({ useRequiredForm: () => ({ clearAll: () => {}, field: () => ({}), submit: (_: unknown, f: () => void) => f() }) }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: { status: { ok: { text: "" } } } }) }));
vi.mock("@/features/requiredFields", () => ({ SHEET_REQUIRED: { pay: {} } }));

import { render, settle } from "./support/miniReact";
import { PaySheet } from "../src/features/payments/PaySheet";
import { paymentRefused } from "../src/features/payments/payRefused";
import { rejectedOf } from "../src/data/outboxRejected";

type El = { type: unknown; props: Record<string, unknown> };
/** every element of the sheet, those handed over in props (footer) too */
const all = (x: unknown): El[] =>
  Array.isArray(x) ? x.flatMap(all) : x && typeof x === "object" && "props" in x ? [x as El, ...Object.entries((x as El).props).filter(([k]) => k === "children" || k === "footer").flatMap(([, v]) => all(v))] : [];

const open = async (onClose: () => void = () => {}) => {
  const props = { inv, visible: true, onClose, startCents: 5000, balanceCents: 100000, who: "Client", company: {} };
  const r = render(PaySheet as unknown as (p: typeof props) => unknown, props);
  await settle();
  const again = async (over: Partial<typeof props> = {}) => {
    r.rerender({ ...props, ...over });
    await settle();
  };
  const by = (id: string) => all(r.out).find((e) => e.props.testID === id);
  const press = async (id: string) => {
    (all(by(id)).find((e) => e.type === "Button")!.props.onPress as () => void)();
    await again();
  };
  return { r, by, press, again };
};

beforeEach(() => {
  calls.length = 0;
  pushed.length = 0;
  answer = true;
  serverRole = "owner";
  store.rejectedOps = [];
  store.db = { ...store.db, payments: [] };
});

describe("unit:paySheetUndo — #5386", () => {
  it("С1: taken back (true) — the sheet is at the sum, and a new payment can be recorded", async () => {
    const s = await open();
    await s.press("pay-record");
    expect(s.by("pay-receipt")).toBeTruthy();
    await s.press("pay-receipt-undo");
    expect(s.by("pay-sheet")).toBeTruthy();
    await s.press("pay-record");
    expect(calls).toEqual([5000, 5000]);
    expect(store.db.payments.length).toBe(1);
  });
  it("С2/С3: too late (false) — the receipt stays, no sum to record again; the way out is the receipt's screen", async () => {
    answer = false;
    const s = await open();
    await s.press("pay-record");
    await s.press("pay-receipt-undo");
    expect(s.by("pay-receipt")).toBeTruthy();
    expect(s.by("pay-record")).toBeUndefined();
    expect(s.by("pay-receipt-undo")).toBeUndefined();
    const late = s.by("pay-receipt-late")!;
    expect(late.props.children).toBe("w2m.rcpt.undoLate");
    (late.props.action as { onPress: () => void }).onPress();
    expect(pushed).toEqual(["/receipt/p1"]);
    expect(calls).toEqual([5000]);
  });
  it.each(["dispatcher", "tech", "sales"])("С4: %s cannot refund — whom to ask, no button", async (role) => {
    answer = false;
    serverRole = role;
    const s = await open();
    await s.press("pay-record");
    await s.press("pay-receipt-undo");
    expect(s.by("pay-receipt-late")!.props.children).toBe("w2m.rcpt.undoLateAsk");
    expect(s.by("pay-receipt-late")!.props.action).toBeUndefined();
  });
  it("nothing to take back (undefined) — back at the sum, as before", async () => {
    answer = undefined;
    const s = await open();
    await s.press("pay-record");
    await s.press("pay-receipt-undo");
    expect(s.by("pay-receipt-late")).toBeUndefined();
    expect(s.by("pay-sheet")).toBeTruthy();
  });
  it("another person's payment of the invoice comes while the receipt stands — the receipt is still of mine", async () => {
    const s = await open();
    await s.press("pay-record");
    store.db = { ...store.db, payments: [{ id: "theirs", invoiceId: "i1", amountCents: 2000, method: "cash", at: "2026-12-25T11:00:00Z" }, ...store.db.payments] };
    await s.again();
    expect(all(s.by("pay-receipt-amount")).at(-1)!.props.children).toBe("$50");
    // mine is refused and gone: the receipt never turns into theirs
    store.db = { ...store.db, payments: store.db.payments.filter((p) => p.id === "theirs") };
    await s.again();
    await s.again();
    expect(s.by("pay-receipt")).toBeUndefined();
  });
  it("the server refused it for good and it left the data — said at the sum; the next record clears it; gone with no refusal — not said", async () => {
    answer = false;
    const s = await open();
    await s.press("pay-record");
    await s.press("pay-receipt-undo");
    store.rejectedOps = [{ id: "op1", kind: "payment.record", href: "/invoice/i1", amountCents: 5000 }];
    store.db = { ...store.db, payments: [] };
    await s.again();
    await s.again();
    expect(s.by("pay-refused")).toBeTruthy();
    expect(s.by("pay-receipt-late")).toBeUndefined();
    await s.press("pay-record");
    expect(s.by("pay-refused")).toBeUndefined();
    // the old card is still there, this one was given back in full on another phone: never «запишите заново»
    store.db = { ...store.db, payments: [] };
    await s.again();
    await s.again();
    expect(s.by("pay-sheet")).toBeTruthy();
    expect(s.by("pay-refused")).toBeUndefined();
  });
  it("refused because another phone paid meanwhile: the balance is less than the sum in the field — both are said, «проверьте счёт» leads to the invoice", async () => {
    let closed = 0;
    answer = false;
    const s = await open(() => closed++);
    await s.press("pay-record");
    store.rejectedOps = [{ id: "op1", kind: "payment.record", href: "/invoice/i1", amountCents: 5000 }];
    store.db = { ...store.db, payments: [] };
    await s.again({ balanceCents: 4000 });
    await s.again({ balanceCents: 4000 });
    const notes = all(s.r.out).filter((e) => e.type === "StatusNote").map((e) => e.props.children);
    expect(notes).toEqual(["w2m.pay.refused", "inv.capped"]);
    (s.by("pay-refused")!.props.action as { onPress: () => void }).onPress();
    expect(closed).toBe(1);
  });
  it("the card the store really makes of the refused op is found (rejectedOf): a payment and the sales' deposit", () => {
    const card = (op: object) => rejectedOf({ id: "q1", op, at: "", tries: 5 } as never, "refused", 0, null)!;
    const p = { before: new Set<string>(), invoiceId: "i1", estimateId: "e1", amountCents: 5000 };
    expect(paymentRefused([card({ k: "payment.record", id: "p1", invoiceId: "i1", customerId: "c1", amountCents: 5000, method: "cash" })], p)).toBe(true);
    // a part of the deposit was paid before: the card holds the whole deposit, not what was recorded
    expect(paymentRefused([card({ k: "estimate.deposit", id: "e1", paymentId: "p1", invoiceId: "i1", depositCents: 9000, method: "cash" })], p)).toBe(true);
  });
  it("paymentRefused: new, of this invoice or its estimate's deposit, of the same sum", () => {
    const p = { before: new Set(["old"]), invoiceId: "i1", estimateId: "e1", amountCents: 100 };
    const op = { id: "n", kind: "payment.record" as const, href: "/invoice/i1", amountCents: 100 };
    expect(paymentRefused([op], p)).toBe(true);
    expect(paymentRefused([{ ...op, kind: "estimate.deposit", href: "/estimate/e1" }], p)).toBe(true);
    for (const other of [{ ...op, id: "old" }, { ...op, href: "/invoice/i2" }, { ...op, amountCents: 99 }, { ...op, kind: "expense.add" as const }, { ...op, kind: "estimate.deposit" as const, href: "/estimate/e2" }])
      expect(paymentRefused([other], p)).toBe(false);
  });
});
