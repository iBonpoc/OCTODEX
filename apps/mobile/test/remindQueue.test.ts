import { describe, expect, it } from "vitest";
import { answer, opened, settle, skip, startRun } from "../src/features/invoice/remindQueue";

const all = () => true;

describe("«Напомнить всем» one by one (#5374)", () => {
  it("nothing is recorded by the press or by an opened window — only by «Да»", () => {
    const run = opened(startRun(["a", "b"]), "a", "sms");
    expect(run).toMatchObject({ i: 0, sent: 0, asked: "sms" });
    const yes = answer(run, true);
    expect(yes.mark).toEqual({ id: "a", channel: "sms" });
    expect(yes.run).toMatchObject({ i: 1, sent: 1, asked: null });
  });
  it("«Нет» records nothing and returns to the same invoice", () => {
    const no = answer(opened(startRun(["a", "b"]), "a", "email"), false);
    expect(no.mark).toBeUndefined();
    expect(no.run).toMatchObject({ i: 0, sent: 0, asked: null });
  });
  it("«Пропустить» goes on without a record; the end is i = N", () => {
    const run = skip(skip(startRun(["a", "b"])));
    expect(run).toMatchObject({ i: 2, sent: 0 });
    expect(skip(run)).toBe(run);
  });
  it("«✕»: what was confirmed is all that was recorded; a second «Да» records nothing more", () => {
    const first = answer(opened(startRun(["a", "b"]), "a", "sms"), true);
    expect(answer(first.run, true).mark).toBeUndefined();
  });
  it("paid or voided on the way is passed over; «k из N» keeps the list of the start", () => {
    const run = settle(skip(startRun(["a", "b", "c"])), (id) => id !== "b");
    expect(run).toMatchObject({ i: 2, ids: ["a", "b", "c"] });
    expect(settle(startRun(["a"]), () => false).i).toBe(1);
  });
  it("paid while the question stands: the question stays (the message was opened)", () => {
    const run = opened(startRun(["a"]), "a", "sms");
    expect(settle(run, () => false)).toBe(run);
    expect(settle(run, all)).toBe(run);
  });
  it("a late window of another invoice asks nothing", () => {
    const run = skip(startRun(["a", "b"]));
    expect(opened(run, "a", "sms")).toBe(run);
  });
  it("voided while the question stands: the run goes on to the next, nothing to record it on", () => {
    const run = opened(startRun(["a", "b"]), "a", "sms");
    const on = settle(run, (id) => id === "b", (id) => id === "b");
    expect(on).toMatchObject({ i: 1, asked: null, sent: 0 });
    expect(answer(on, true).mark).toBeUndefined();
  });
  it("a call: asked after the dialer, «Да» marks it as a call, «Нет» stays", () => {
    const run = opened(startRun(["a", "b"]), "a", "call");
    expect(answer(run, false)).toEqual({ run: { ...run, asked: null } });
    expect(answer(run, true).mark).toEqual({ id: "a", channel: "call" });
  });
});
