/** unit:jobChangeOrders — «Доп. работы» on the job's «Обзор» (#3849, decision #3848; spec 82 §14.4, С22). */
import { describe, expect, it } from "vitest";
import { jobChangeOrdersView } from "../src/features/changeOrder/jobChangeOrders";
import type { ChangeOrder } from "../src/data/types";

const co = (id: string, status: ChangeOrder["status"], amountCents: number): ChangeOrder => ({ id, jobId: "j", status, amountCents, lines: [] }) as unknown as ChangeOrder;
const office = { canWrite: true, showMoney: true };

describe("jobChangeOrdersView (С22)", () => {
  it("none: the button «＋ Доп. работы» only for who may write; else no section", () => {
    expect(jobChangeOrdersView([], office)).toEqual({ kind: "add" });
    expect(jobChangeOrdersView([], { canWrite: false, showMoney: true })).toEqual({ kind: "none" });
  });
  it("one approved: its row says the sum — no sum by the title (never one figure twice)", () => {
    const v = jobChangeOrdersView([co("a", "approved", 45000)], office);
    expect(v).toMatchObject({ kind: "list", sum: null, notSent: 0, waiting: 0 });
  });
  it("two approved and a sent one: the sum of the approved only, with its sign; the sent one waits", () => {
    const v = jobChangeOrdersView([co("a", "approved", 45000), co("b", "approved", -10000), co("c", "sent", 9000)], office);
    expect(v).toMatchObject({ kind: "list", sum: 35000, waiting: 1, notSent: 0 });
  });
  it("a draft is «не отправлены» (our step), a sent one «ждут ответа» (the client's) — apart", () => {
    const v = jobChangeOrdersView([co("a", "draft", 100), co("b", "sent", 100), co("c", "sent", 100)], office);
    expect(v).toMatchObject({ notSent: 1, waiting: 2, sum: null });
  });
  it("#5522: the link made on this phone and not sent yet — not «ждёт ответа» of the client; another's is", () => {
    const v = jobChangeOrdersView([co("a", "sent", 100), co("b", "sent", 100), co("c", "approved", 100)], { ...office, idle: ["a", "c"] });
    expect(v).toMatchObject({ idle: 1, waiting: 1 });
  });
  it("the declined ones go last, the rest keep their order", () => {
    const v = jobChangeOrdersView([co("a", "declined", 1), co("b", "approved", 2), co("c", "sent", 3)], office);
    expect(v.kind === "list" && v.rows.map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
  it("the tech: never a sum, the rows and the marks still there", () => {
    const v = jobChangeOrdersView([co("a", "approved", 45000), co("b", "approved", 100), co("c", "draft", 1)], { canWrite: true, showMoney: false });
    expect(v).toMatchObject({ kind: "list", sum: null, notSent: 1 });
  });
});
